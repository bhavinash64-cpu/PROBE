import type { AuditReport, ExecutionMode, Issue, Viewport } from '@probe/schemas';
import { runProbeScan, type ScanProgressEvent } from '@probe/runner';
import { buildCopyFixPrompt, normalizeAndScore } from '@probe/scoring';
import { analyzeScreenshotWithGemini } from '@probe/ai';

export interface ProbeWorkerJob {
  runId: string;
  projectId?: string;
  targetUrl: string;
  executionMode: ExecutionMode;
  maxActions?: number;
  maxPages?: number;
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
}

/**
 * Isolated end-to-end execution pipeline for a single Probe audit job.
 * Called directly in live single-node server mode and by BullMQ workers.
 */
export async function executeProbeJob(job: ProbeWorkerJob): Promise<ProbeWorkerResult> {
  const evidence = await runProbeScan({
    targetUrl: job.targetUrl,
    executionMode: job.executionMode,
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

  if (evidence.status === 'completed') {
    job.onProgress?.({
      stage: 'ai_critic',
      message: 'Running grounded Gemini visual critique on Desktop & Mobile captures',
      progress: 94,
      timestamp: new Date().toISOString(),
    });

    for (const vp of evidence.viewportMetrics) {
      if (job.signal?.aborted) throw new Error('SCAN_CANCELLED');
      if (!vp.screenshotBase64) continue;
      if (vp.viewport !== 'desktop' && vp.viewport !== 'mobile') continue;
      try {
        const ai = await analyzeScreenshotWithGemini({
          url: evidence.targetUrl,
          viewport: `${vp.viewport} (${vp.width}×${vp.height})`,
          domFacts: {
            overflowX: vp.overflowX,
            brokenImages: vp.brokenImages.length,
            smallTapTargets: vp.smallTapTargets,
          },
          screenshotBase64: vp.screenshotBase64,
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

  return {
    report,
    screenshots,
    inputTokens,
    outputTokens,
    durationMs: evidence.durationMs,
  };
}

if (process.argv[1]?.endsWith('index.js')) {
  console.log(
    JSON.stringify({
      service: 'probe-worker',
      status: 'ready',
      redisConfigured: Boolean(process.env.REDIS_URL),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    })
  );
}
