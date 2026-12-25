import type { AgentFindingEvent, ScanProgressEvent, SwarmAgentId, SwarmCursorPoint } from '@probe/runner';
import { createWorkerPool, executeProbeJob, type ProbeWorkerJob, type ProbeWorkerResult } from '@probe/worker';
import {
  saveArtifacts,
  saveCompletedReport,
  saveUsageRecord,
  updateRunStatus,
  type StoredRun,
} from './store';

export interface LiveStreamMessage {
  event: 'status' | 'progress' | 'complete' | 'blocked' | 'cancelled' | 'failed';
  data: Record<string, unknown>;
}

interface ActiveRunState {
  runId: string;
  controller: AbortController;
  listeners: Set<(msg: LiveStreamMessage) => void>;
  recentActions: string[];
  agentLogs: Partial<Record<SwarmAgentId, string[]>>;
  agentFindings: Partial<Record<SwarmAgentId, AgentFindingEvent[]>>;
  cursors: SwarmCursorPoint[];
  lastProgress: ScanProgressEvent | null;
  lastFrameBase64: string | null;
  terminal: LiveStreamMessage | null;
}

const g = globalThis as unknown as {
  __probeLiveHub?: Map<string, ActiveRunState>;
  __probeWorkerPool?: ReturnType<typeof createWorkerPool<ProbeWorkerJob, ProbeWorkerResult>>;
};

function getRunPool() {
  if (!g.__probeWorkerPool) {
    const raw = Number(process.env.PROBE_WORKER_CONCURRENCY ?? '3');
    const concurrency = Number.isFinite(raw) && raw > 0 ? Math.min(8, Math.floor(raw)) : 3;
    g.__probeWorkerPool = createWorkerPool<ProbeWorkerJob, ProbeWorkerResult>({
      concurrency,
      handler: async (job, poolSignal) => {
        if (!job.signal) {
          return executeProbeJob({ ...job, signal: poolSignal });
        }
        const merged = new AbortController();
        const abortFromJob = () => merged.abort(job.signal?.reason);
        const abortFromPool = () => merged.abort(poolSignal.reason);
        if (job.signal.aborted) merged.abort(job.signal.reason);
        if (poolSignal.aborted) merged.abort(poolSignal.reason);
        job.signal.addEventListener('abort', abortFromJob, { once: true });
        poolSignal.addEventListener('abort', abortFromPool, { once: true });
        try {
          return await executeProbeJob({ ...job, signal: merged.signal });
        } finally {
          job.signal.removeEventListener('abort', abortFromJob);
          poolSignal.removeEventListener('abort', abortFromPool);
        }
      },
    });
  }
  return g.__probeWorkerPool;
}

function getHub(): Map<string, ActiveRunState> {
  if (!g.__probeLiveHub) {
    g.__probeLiveHub = new Map();
  }
  return g.__probeLiveHub;
}

function broadcast(state: ActiveRunState, msg: LiveStreamMessage): void {
  if (msg.event === 'complete' || msg.event === 'blocked' || msg.event === 'cancelled' || msg.event === 'failed') {
    state.terminal = msg;
  }
  for (const fn of state.listeners) {
    try {
      fn(msg);
    } catch {
      // Ignore closed stream subscriber
    }
  }
}

export function subscribeToLiveRun(
  runId: string,
  listener: (msg: LiveStreamMessage) => void
): () => void {
  const hub = getHub();
  const state = hub.get(runId);
  if (state) {
    state.listeners.add(listener);
    if (state.lastProgress) {
      listener({
        event: 'progress',
        data: {
          ...state.lastProgress,
          ...(state.lastFrameBase64 ? { screenshotBase64: state.lastFrameBase64 } : {}),
          cursors: state.cursors,
          agentLogs: state.agentLogs,
          agentFindings: state.agentFindings,
          recentActions: state.recentActions.slice(-20),
        },
      });
    }
    if (state.terminal) {
      listener(state.terminal);
    }
  }
  return () => {
    hub.get(runId)?.listeners.delete(listener);
  };
}

export function cancelCloudRun(runId: string): boolean {
  const state = getHub().get(runId);
  if (!state) return false;
  state.controller.abort();
  broadcast(state, {
    event: 'cancelled',
    data: { runId, message: 'Scan cancelled by user.' },
  });
  return true;
}

async function executeRemoteWorkerJob(
  workerBaseUrl: string,
  job: Omit<ProbeWorkerJob, 'signal' | 'onProgress'>,
  signal: AbortSignal,
  onProgress: (ev: ScanProgressEvent) => void
): Promise<ProbeWorkerResult> {
  const endpoint = `${workerBaseUrl.replace(/\/$/, '')}/execute`;
  const secret = process.env.PROBE_WORKER_SECRET?.trim();
  const res = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
    },
    body: JSON.stringify(job),
  });
  if (!res.ok || !res.body) {
    throw new Error(`REMOTE_WORKER_HTTP_${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let finalResult: ProbeWorkerResult | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nlIdx = buf.indexOf('\n');
    while (nlIdx >= 0) {
      const line = buf.slice(0, nlIdx).trim();
      buf = buf.slice(nlIdx + 1);
      if (line) {
        let msg:
          | { type: 'progress'; event: ScanProgressEvent }
          | { type: 'result'; result: ProbeWorkerResult }
          | { type: 'error'; message: string };
        try {
          msg = JSON.parse(line) as typeof msg;
        } catch {
          // Ignore malformed/partial NDJSON frame from worker stream
          nlIdx = buf.indexOf('\n');
          continue;
        }
        if (msg.type === 'progress') onProgress(msg.event);
        else if (msg.type === 'error') throw new Error(msg.message);
        else if (msg.type === 'result') finalResult = msg.result;
      }
      nlIdx = buf.indexOf('\n');
    }
  }

  if (!finalResult) {
    throw new Error('REMOTE_WORKER_NO_RESULT');
  }
  return finalResult;
}

export function dispatchCloudRun(
  run: StoredRun,
  options?: {
    maxActions?: number;
    maxPages?: number;
    viewports?: Array<'desktop' | 'tablet' | 'mobile'>;
    skipAi?: boolean;
    skipSecurity?: boolean;
    deepSoak?: boolean;
    timeoutMs?: number;
    aiProvider?: 'auto' | 'openrouter' | 'nvidia' | 'groq';
    agentRole?: string;
  }
): void {
  const hub = getHub();
  if (hub.has(run.id)) return;

  const controller = new AbortController();
  const state: ActiveRunState = {
    runId: run.id,
    controller,
    listeners: new Set(),
    recentActions: [],
    agentLogs: {},
    agentFindings: {},
    cursors: [],
    lastProgress: null,
    lastFrameBase64: null,
    terminal: null,
  };
  hub.set(run.id, state);

  void (async () => {
    try {
      await updateRunStatus(run.id, 'running');
      broadcast(state, {
        event: 'status',
        data: {
          runId: run.id,
          status: 'running',
          targetUrl: run.targetUrl,
          timestamp: new Date().toISOString(),
        },
      });

      const jobPayload: Omit<ProbeWorkerJob, 'signal' | 'onProgress'> = {
        runId: run.id,
        projectId: run.projectId,
        targetUrl: run.targetUrl,
        executionMode: run.executionMode,
        maxActions: options?.maxActions ?? 18,
        maxPages: options?.maxPages ?? 3,
        viewports: options?.viewports,
        skipAi: options?.skipAi,
        skipSecurity: options?.skipSecurity ?? false,
        deepSoak: options?.deepSoak ?? false,
        timeoutMs: options?.timeoutMs,
        aiProvider: options?.aiProvider,
        agentRole: options?.agentRole,
        captureLiveFrames: true,
      };
      const handleProgress = (ev: ScanProgressEvent) => {
        state.lastProgress = ev;
        if (ev.screenshotBase64) {
          state.lastFrameBase64 = ev.screenshotBase64;
        }
        if (ev.cursors && ev.cursors.length > 0) {
          state.cursors = ev.cursors;
        }
        if (ev.action) {
          state.recentActions.push(ev.action);
          if (state.recentActions.length > 60) {
            state.recentActions = state.recentActions.slice(-60);
          }
        }
        if (ev.agentId) {
          const list = state.agentLogs[ev.agentId] ?? [];
          list.push(ev.action ?? ev.message);
          state.agentLogs[ev.agentId] = list.slice(-24);
        }
        if (ev.finding) {
          const flist = state.agentFindings[ev.finding.agentId] ?? [];
          flist.push(ev.finding);
          state.agentFindings[ev.finding.agentId] = flist.slice(-20);
        }
        broadcast(state, {
          event: 'progress',
          data: {
            ...ev,
            cursors: state.cursors,
            agentLogs: state.agentLogs,
            agentFindings: state.agentFindings,
            recentActions: state.recentActions.slice(-20),
          },
        });
      };

      const remoteWorkerUrl = process.env.PROBE_WORKER_URL?.trim();
      const result = remoteWorkerUrl
        ? await executeRemoteWorkerJob(remoteWorkerUrl, jobPayload, controller.signal, handleProgress)
        : await getRunPool().enqueue({
            ...jobPayload,
            signal: controller.signal,
            onProgress: handleProgress,
          });

      if (controller.signal.aborted) {
        await updateRunStatus(run.id, 'cancelled');
        broadcast(state, {
          event: 'cancelled',
          data: { runId: run.id, message: 'Scan cancelled.' },
        });
        return;
      }

      if (result.screenshots.length > 0) {
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        await saveArtifacts(
          run.id,
          result.screenshots.map((s, idx) => ({
            id: `art_${run.id}_${s.viewport}_${idx}`,
            runId: run.id,
            artifactType: 'screenshot_webp',
            storageKey: `/api/runs/${encodeURIComponent(run.id)}/artifacts/art_${run.id}_${s.viewport}_${idx}`,
            viewport: s.viewport,
            mimeType: s.mimeType,
            contentBase64: s.base64,
            expiresAt,
          }))
        );
      }

      await saveCompletedReport(result.report);
      await saveUsageRecord(run.id, {
        computeUsageMs: result.durationMs,
        modelInputTokens: result.inputTokens,
        modelOutputTokens: result.outputTokens,
      });

      if (result.report.status === 'blocked_bot_protection') {
        broadcast(state, {
          event: 'blocked',
          data: {
            runId: run.id,
            reason: result.report.summary,
            status: result.report.status,
          },
        });
        return;
      }

      broadcast(state, {
        event: 'complete',
        data: {
          runId: run.id,
          overallScore: result.report.overallScore,
          issueCount: result.report.issues.length,
          durationMs: result.durationMs,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (controller.signal.aborted || msg.includes('SCAN_CANCELLED')) {
        await updateRunStatus(run.id, 'cancelled').catch(() => {});
        broadcast(state, {
          event: 'cancelled',
          data: { runId: run.id, message: 'Scan cancelled.' },
        });
      } else {
        await updateRunStatus(run.id, 'failed').catch(() => {});
        broadcast(state, {
          event: 'failed',
          data: { runId: run.id, message: msg },
        });
      }
    } finally {
      // Release large JPEG frame buffer promptly after run finishes & artifacts are persisted
      state.lastFrameBase64 = null;
      setTimeout(() => {
        hub.delete(run.id);
      }, 10 * 60_000).unref?.();
    }
  })();
}
