import crypto from 'node:crypto';
import http from 'node:http';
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
  skipSecurity?: boolean;
  deepSoak?: boolean;
  timeoutMs?: number;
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
    skipSecurity: job.skipSecurity ?? false,
    deepSoak: job.deepSoak ?? false,
    ...(job.timeoutMs ? { timeoutMs: Math.min(1_800_000, Math.max(30_000, job.timeoutMs)) } : {}),
    maxActions: Math.max(1, Math.min(500, Math.round(job.maxActions ?? 18))),
    maxPages: Math.max(1, Math.min(60, Math.round(job.maxPages ?? 3))),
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
          siteArchetype: evidence.siteIntelligence
            ? `${evidence.siteIntelligence.label} — ${evidence.siteIntelligence.purpose}`
            : undefined,
          visualSummary: evidence.visualDepth
            ? `logo=${evidence.visualDepth.logo.found ? `${evidence.visualDepth.logo.width}x${evidence.visualDepth.logo.height} (${evidence.visualDepth.logo.issues.length} issues)` : 'none'}, H1=${evidence.visualDepth.typography.h1SizePx ?? 'n/a'}px, body=${evidence.visualDepth.typography.bodySizePx ?? 'n/a'}px, lowContrast=${evidence.visualDepth.typography.lowContrastCount}, iosZoomInputs=${evidence.visualDepth.typography.mobileSmallInputs}`
            : undefined,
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
  if (process.argv.includes('--serve') || process.env.PROBE_WORKER_SERVER === '1') {
    const port = Number(process.env.PORT ?? 8080);
    const { close } = startWorkerHttpServer({ port, concurrency: maxConcurrency });
    process.once('SIGINT', () => void close());
    process.once('SIGTERM', () => void close());
  } else {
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
}

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface WorkerServerHandle {
  server: http.Server;
  pool: BoundedWorkerPool<ProbeWorkerJob, ProbeWorkerResult>;
  port: number;
  close: () => Promise<void>;
}

/**
 * Starts the standalone isolated Playwright HTTP/NDJSON streaming worker microservice
 * for Docker / Google Cloud Run deployment behind Next.js Vercel/web dispatch.
 */
export function startWorkerHttpServer(options?: {
  port?: number;
  workerSecret?: string;
  concurrency?: number;
}): WorkerServerHandle {
  const rawConc = options?.concurrency ?? Number(process.env.PROBE_WORKER_CONCURRENCY ?? 3);
  const concurrency = Number.isFinite(rawConc) && rawConc > 0 ? Math.min(8, Math.floor(rawConc)) : 3;
  const expectedSecret = (options?.workerSecret ?? process.env.PROBE_WORKER_SECRET ?? '').trim();

  const pool = createWorkerPool<ProbeWorkerJob, ProbeWorkerResult>({
    concurrency,
    handler: async (job, poolSignal) => {
      if (!job.signal) return executeProbeJob({ ...job, signal: poolSignal });
      const merged = new AbortController();
      const onJob = () => merged.abort(job.signal?.reason);
      const onPool = () => merged.abort(poolSignal.reason);
      if (job.signal.aborted) merged.abort(job.signal.reason);
      if (poolSignal.aborted) merged.abort(poolSignal.reason);
      job.signal.addEventListener('abort', onJob, { once: true });
      poolSignal.addEventListener('abort', onPool, { once: true });
      try {
        return await executeProbeJob({ ...job, signal: merged.signal });
      } finally {
        job.signal.removeEventListener('abort', onJob);
        poolSignal.removeEventListener('abort', onPool);
      }
    },
  });

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          service: 'probe-worker',
          activeJobs: pool.activeCount(),
          queuedJobs: pool.queuedCount(),
          maxConcurrency: concurrency,
          nvidiaConfigured: Boolean(process.env.NVIDIA_API_KEY),
          openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY),
        })
      );
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/execute') {
      if (expectedSecret) {
        const auth = req.headers.authorization ?? '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        if (!token || !safeTokenEqual(token, expectedSecret)) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'UNAUTHORIZED', message: 'Invalid worker secret.' }));
          return;
        }
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      for await (const chunk of req) {
        totalBytes += (chunk as Buffer).length;
        if (totalBytes > 262_144) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'PAYLOAD_TOO_LARGE' }));
          return;
        }
        chunks.push(chunk as Buffer);
      }

      let payload: Omit<ProbeWorkerJob, 'signal' | 'onProgress'>;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Omit<
          ProbeWorkerJob,
          'signal' | 'onProgress'
        >;
        if (!payload?.runId || !payload?.targetUrl) {
          throw new Error('Missing runId or targetUrl');
        }
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'INVALID_PAYLOAD', message: 'Invalid worker job JSON.' }));
        return;
      }

      const reqCtrl = new AbortController();
      req.on('close', () => {
        if (!res.writableEnded) reqCtrl.abort(new Error('CLIENT_DISCONNECTED'));
      });

      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache',
      });

      try {
        const result = await pool.enqueue({
          ...payload,
          signal: reqCtrl.signal,
          onProgress: (event) => {
            if (!res.writableEnded) {
              res.write(`${JSON.stringify({ type: 'progress', event })}\n`);
            }
          },
        });
        if (!res.writableEnded) {
          res.write(`${JSON.stringify({ type: 'result', result })}\n`);
          res.end();
        }
      } catch (err) {
        if (!res.writableEnded) {
          res.write(
            `${JSON.stringify({ type: 'error', message: err instanceof Error ? err.message : String(err) })}\n`
          );
          res.end();
        }
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'NOT_FOUND' }));
  });

  const requestedPort = options?.port ?? 8080;
  server.listen(requestedPort, '0.0.0.0');
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : requestedPort;

  if (process.argv.includes('--serve') || process.env.PROBE_WORKER_SERVER === '1') {
    console.log(JSON.stringify({ service: 'probe-worker', status: 'listening', port, concurrency }));
  }

  return {
    server,
    pool,
    port,
    close: async () => {
      await pool.shutdown('WORKER_SHUTDOWN');
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
