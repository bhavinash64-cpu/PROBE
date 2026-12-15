import type { AuditReport, ExecutionMode, Issue } from '@probe/schemas';
import { runProbeScan, type ScanProgressEvent } from '@probe/runner';
import { buildCopyFixPrompt, normalizeAndScore } from '@probe/scoring';
import { analyzeScreenshotWithGemini } from '@probe/ai';

export interface ProbeWorkerJob {
  runId: string;
  projectId?: string;
  targetUrl: string;
  executionMode: ExecutionMode;
  onProgress?: (event: ScanProgressEvent) => void;
}

export interface ProbeWorkerResult {
  report: AuditReport;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

/**
 * Isolated end-to-end execution pipeline for a single Probe audit job.
 * Called by the BullMQ consumer when REDIS_URL is configured.
 */
export async function executeProbeJob(job: ProbeWorkerJob): Promise<ProbeWorkerResult> {
  const evidence = await runProbeScan({
    targetUrl: job.targetUrl,
    executionMode: job.executionMode,
    captureScreenshots: true,
    onProgress: job.onProgress,
  });

  const aiIssues: Issue[] = [];
  let inputTokens = 0;
  let outputTokens = 0;

  if (evidence.status === 'completed') {
    for (const vp of evidence.viewportMetrics) {
      if (!vp.screenshotBase64) continue;
      if (vp.viewport !== 'desktop' && vp.viewport !== 'mobile') continue;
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
    }
  }

  const report = normalizeAndScore(job.runId, evidence, {
    ...(job.projectId ? { projectId: job.projectId } : {}),
    aiIssues,
  });

  return {
    report,
    inputTokens,
    outputTokens,
    durationMs: evidence.durationMs,
  };
}

// Standalone entry point health log (Redis/BullMQ consumer binds here in deployment)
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
