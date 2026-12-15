import { DEFAULT_VIEWPORTS, type AuditReport, type ExecutionMode, type Issue, type Viewport } from '@probe/schemas';
import { runProbeScan, type ScanProgressEvent } from '@probe/runner';
import { buildCopyFixPrompt, estimateAuditCostUsd, normalizeAndScore } from '@probe/scoring';
import { analyzeScreenshotWithVision, type AiProviderChoice } from '@probe/ai';

export { estimateAuditCostUsd };

export interface ProbeWorkerJob {
  runId: string;
  projectId?: string;
  targetUrl: string;
  executionMode: ExecutionMode;
  maxActions?: number;
  maxPages?: number;
  viewports?: Viewport['name'][];
  skipAi?: boolean;
  aiProvider?: AiProviderChoice;
  agentRole?: string;
  captureLiveFrames?: boolean;
  signal?: AbortSignal;
  onProgress?: (event: ScanProgressEvent) => void;
}

export interface CapturedScreenshotArtifact {
  viewport: Viewport['name'];
  mimeType: 'image/jpeg';
  base64: string;
}

export interface ProbeWorkerResult {
  report: AuditReport;
  screenshots: CapturedScreenshotArtifact[];
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  estimatedCostUsd: number;
}

/**
 * Isolated end-to-end execution pipeline for a single Probe audit job.
 * Called directly in live single-node server mode and by BullMQ workers.
 */
export async function executeProbeJob(job: ProbeWorkerJob): Promise<ProbeWorkerResult> {
  const selectedViewports =
    job.viewports && job.viewports.length > 0
      ? DEFAULT_VIEWPORTS.filter((vp) => job.viewports!.includes(vp.name))
      : DEFAULT_VIEWPORTS;
  const evidence = await runProbeScan({
    targetUrl: job.targetUrl,
    executionMode: job.executionMode,
    viewports: selectedViewports.length > 0 ? selectedViewports : DEFAULT_VIEWPORTS,
    captureScreenshots: true,
    captureLiveFrames: job.captureLiveFrames ?? false,
    maxActions: job.maxActions ?? 18,
    maxPages: job.maxPages ?? 3,
    signal: job.signal,
    onProgress: job.onProgress,
  });

  const screenshots: CapturedScreenshotArtifact[] = evidence.viewportMetrics
    .filter((vp): vp is typeof vp & { screenshotBase64: string } => Boolean(vp.screenshotBase64))
    .map((vp) => ({
      viewport: vp.viewport,
      mimeType: 'image/jpeg' as const,
      base64: vp.screenshotBase64,
    }));

  const aiIssues: Issue[] = [];
  let inputTokens = 0;
  let outputTokens = 0;

  if (evidence.status === 'completed' && !job.skipAi) {
    job.onProgress?.({
      stage: 'ai_critic',
      message: 'Running grounded OpenRouter / NVIDIA visual critique on captured viewports',
      progress: 94,
      timestamp: new Date().toISOString(),
    });

    for (const vp of evidence.viewportMetrics) {
      if (job.signal?.aborted) throw new Error('SCAN_CANCELLED');
      if (!vp.screenshotBase64) continue;
      if (vp.viewport !== 'desktop' && vp.viewport !== 'mobile') continue;
      try {
        const ai = await analyzeScreenshotWithVision({
          url: evidence.targetUrl,
          viewport: `${vp.viewport} (${vp.width}×${vp.height})`,
          domFacts: {
            overflowX: vp.overflowX,
            brokenImages: vp.brokenImages.length,
            smallTapTargets: vp.smallTapTargets,
          },
          screenshotBase64: vp.screenshotBase64,
          provider: job.aiProvider ?? 'auto',
        });
        inputTokens += ai.inputTokens;
        outputTokens += ai.outputTokens;
        if (ai.critique) {
          ai.critique.issues.forEach((item, idx) => {
            aiIssues.push({
              id: `ai_${vp.viewport}_${idx}`,
              category: 'ui_ux',
              severity: item.severity,
              title: item.title,
              description: item.description,
              url: evidence.targetUrl,
              viewport: vp.viewport,
              timestamp: evidence.completedAt,
              confidence: item.confidence,
              source: 'ai_grounded',
              evidence: [{ type: 'screenshot', summary: item.evidenceSummary }],
              suggestedFix: item.suggestedFix,
              copyFixPrompt: buildCopyFixPrompt({
                title: item.title,
                severity: item.severity,
                url: evidence.targetUrl,
                viewport: `${vp.width}×${vp.height}`,
                evidenceSummary: item.evidenceSummary,
                suggestedFix: item.suggestedFix,
              }),
            });
          });
        }
      } catch {
        // AI critic failure must never fail deterministic scan evidence
      }
    }
  }

  const report = normalizeAndScore(job.runId, evidence, {
    ...(job.projectId ? { projectId: job.projectId } : {}),
    aiIssues,
  });

  // Attach deterministic screenshot artifact descriptors (stored cleanly alongside report)
  report.artifacts = screenshots.map((s, idx) => ({
    id: `art_${job.runId}_${s.viewport}_${idx}`,
    type: 'screenshot_webp',
    storageKey: `/api/runs/${encodeURIComponent(job.runId)}/artifacts/art_${job.runId}_${s.viewport}_${idx}`,
    viewport: s.viewport,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  }));

  const estimatedCostUsd = estimateAuditCostUsd({
    durationMs: evidence.durationMs,
    inputTokens,
    outputTokens,
    screenshotsCount: screenshots.length,
  });

  return {
    report,
    screenshots,
    inputTokens,
    outputTokens,
    durationMs: evidence.durationMs,
    estimatedCostUsd,
  };
}

export interface WorkerPoolOptions<TJob, TResult> {
  concurrency?: number;
  handler: (job: TJob, signal: AbortSignal) => Promise<TResult>;
}

interface QueuedTask<TJob, TResult> {
  job: TJob;
  resolve: (value: TResult) => void;
  reject: (err: unknown) => void;
}

export class BoundedWorkerPool<TJob, TResult> {
  private readonly concurrency: number;
  private readonly handler: (job: TJob, signal: AbortSignal) => Promise<TResult>;
  private readonly queue: Array<QueuedTask<TJob, TResult>> = [];
  private readonly activeControllers = new Set<AbortController>();
  private readonly drainResolvers: Array<() => void> = [];
  private closed = false;

  constructor(options: WorkerPoolOptions<TJob, TResult>) {
    this.concurrency = Math.max(1, Math.floor(options.concurrency ?? 3));
    this.handler = options.handler;
  }

  enqueue(job: TJob): Promise<TResult> {
    if (this.closed) {
      return Promise.reject(new Error('WORKER_SHUTDOWN: Worker pool is shutting down.'));
    }
    return new Promise<TResult>((resolve, reject) => {
      this.queue.push({ job, resolve, reject });
      this.pump();
    });
  }

  activeCount(): number {
    return this.activeControllers.size;
  }

  queuedCount(): number {
    return this.queue.length;
  }

  async drain(): Promise<void> {
    if (this.activeControllers.size === 0 && this.queue.length === 0) return;
    await new Promise<void>((resolve) => {
      this.drainResolvers.push(resolve);
    });
  }

  async shutdown(reason = 'WORKER_SHUTDOWN: Process received shutdown signal.'): Promise<void> {
    this.closed = true;
    const shutdownErr = new Error(reason);
    while (this.queue.length > 0) {
      const pending = this.queue.shift();
      pending?.reject(shutdownErr);
    }
    for (const ctrl of this.activeControllers) {
      ctrl.abort(shutdownErr);
    }
    await this.drain();
  }

  private pump(): void {
    while (!this.closed && this.activeControllers.size < this.concurrency && this.queue.length > 0) {
      const item = this.queue.shift();
      if (!item) break;
      const controller = new AbortController();
      this.activeControllers.add(controller);

      void this.handler(item.job, controller.signal)
        .then(item.resolve, item.reject)
        .finally(() => {
          this.activeControllers.delete(controller);
          this.pump();
          if (this.activeControllers.size === 0 && this.queue.length === 0) {
            while (this.drainResolvers.length > 0) {
              this.drainResolvers.shift()?.();
            }
          }
        });
    }
  }
}

export function createWorkerPool<TJob, TResult>(
  options: WorkerPoolOptions<TJob, TResult>
): BoundedWorkerPool<TJob, TResult> {
  return new BoundedWorkerPool(options);
}

export function registerWorkerSignalHandlers<TJob, TResult>(
  pool: BoundedWorkerPool<TJob, TResult>
): () => void {
  const onSignal = (sig: NodeJS.Signals) => {
    void pool.shutdown(`WORKER_SHUTDOWN: Received ${sig}`);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  return () => {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  };
}

if (process.argv[1]?.endsWith('index.js')) {
  const maxConcurrency = Number(process.env.PROBE_WORKER_CONCURRENCY ?? 3);
  console.log(
    JSON.stringify({
      service: 'probe-worker',
      status: 'ready',
      maxConcurrency: Number.isFinite(maxConcurrency) && maxConcurrency > 0 ? maxConcurrency : 3,
      redisConfigured: Boolean(process.env.REDIS_URL || process.env.UPSTASH_REDIS_REST_URL),
      nvidiaConfigured: Boolean(process.env.NVIDIA_API_KEY),
      openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY),
    })
  );
}
