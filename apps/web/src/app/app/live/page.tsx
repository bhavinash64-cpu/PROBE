'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  Expand,
  FileText,
  Gauge,
  Globe,
  LayoutGrid,
  Loader2,
  Maximize2,
  MousePointerClick,
  Network,
  Plug,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  X,
} from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatDuration, stripScheme } from '@/lib/probe/format';
import { validateScanUrl } from '@/lib/probe/url';
import { cn } from '@/lib/utils';

type StageKey =
  | 'connecting'
  | 'console_network'
  | 'security'
  | 'performance_seo'
  | 'screenshots'
  | 'exploring'
  | 'ai_critic'
  | 'complete';

const STAGE_ORDER: Array<{ key: StageKey; label: string; icon: typeof Plug }> = [
  { key: 'connecting', label: 'Booting Isolated Context', icon: Plug },
  { key: 'console_network', label: 'Console & HTTP Listeners', icon: Network },
  { key: 'security', label: 'SSRF, Headers & Secrets', icon: ShieldCheck },
  { key: 'performance_seo', label: 'CWV (LCP / CLS / INP) & SEO', icon: Gauge },
  { key: 'screenshots', label: 'Viewport Screenshots', icon: Camera },
  { key: 'exploring', label: 'Interactive Bot Exploration', icon: MousePointerClick },
  { key: 'ai_critic', label: 'NVIDIA / OpenRouter Critic', icon: Sparkles },
  { key: 'complete', label: 'Saving Report to Neon PG', icon: FileText },
];

interface SpecialistAgentSpec {
  id: string;
  title: string;
  responsibility: string;
  viewports: Array<'desktop' | 'tablet' | 'mobile'>;
  maxPages: number;
  maxActions: number;
  skipAi: boolean;
}

const SPECIALIST_AGENTS: SpecialistAgentSpec[] = [
  {
    id: 'nav',
    title: 'Navigation & Links',
    responsibility: 'Internal route discovery & dead-link transitions',
    viewports: ['desktop'],
    maxPages: 5,
    maxActions: 10,
    skipAi: true,
  },
  {
    id: 'interactions',
    title: 'Buttons & Interactions',
    responsibility: 'Live mouse clicks, modals, tabs & dead buttons',
    viewports: ['desktop'],
    maxPages: 2,
    maxActions: 24,
    skipAi: true,
  },
  {
    id: 'forms',
    title: 'Forms & Validation',
    responsibility: 'Safe search/filter inputs & focus feedback',
    viewports: ['desktop'],
    maxPages: 2,
    maxActions: 14,
    skipAi: true,
  },
  {
    id: 'responsive',
    title: 'Responsive UI',
    responsibility: '1440px / 768px / 390px overflow & clipped text',
    viewports: ['desktop', 'tablet', 'mobile'],
    maxPages: 1,
    maxActions: 6,
    skipAi: true,
  },
  {
    id: 'network',
    title: 'Console & Network',
    responsibility: 'Exceptions, hydration, 4xx/5xx, CORS & headers',
    viewports: ['desktop'],
    maxPages: 3,
    maxActions: 12,
    skipAi: true,
  },
  {
    id: 'a11y',
    title: 'Accessibility',
    responsibility: '44px touch targets, h1 landmark & missing alt',
    viewports: ['mobile'],
    maxPages: 2,
    maxActions: 8,
    skipAi: true,
  },
  {
    id: 'visual',
    title: 'Visual Consistency',
    responsibility: 'Grounded OpenRouter / NVIDIA visual review',
    viewports: ['desktop', 'mobile'],
    maxPages: 1,
    maxActions: 6,
    skipAi: false,
  },
];

interface LiveCounts {
  pagesVisited: number;
  actionsRun: number;
  consoleErrors: number;
  networkFailures: number;
  deadControls: number;
}

type SessionStatus = 'queued' | 'running' | 'completed' | 'blocked' | 'failed' | 'cancelled';

interface AgentSessionState {
  spec: SpecialistAgentSpec;
  runId: string | null;
  status: SessionStatus;
  sseConnected: boolean;
  percent: number;
  activeStage: StageKey;
  message: string;
  currentUrl: string;
  viewport: 'desktop' | 'tablet' | 'mobile';
  cursor: { x: number; y: number } | null;
  frameBase64: string | null;
  recentActions: string[];
  counts: LiveCounts;
  errorText: string | null;
}

const VP_DIMS: Record<'desktop' | 'tablet' | 'mobile', { w: number; h: number }> = {
  desktop: { w: 1440, h: 900 },
  tablet: { w: 768, h: 1024 },
  mobile: { w: 390, h: 844 },
};

function makeInitialSession(spec: SpecialistAgentSpec, targetUrl: string): AgentSessionState {
  return {
    spec,
    runId: null,
    status: 'queued',
    sseConnected: false,
    percent: 4,
    activeStage: 'connecting',
    message: `Waiting to dispatch ${spec.title}...`,
    currentUrl: targetUrl,
    viewport: spec.viewports[0] ?? 'desktop',
    cursor: null,
    frameBase64: null,
    recentActions: [],
    counts: { pagesVisited: 0, actionsRun: 0, consoleErrors: 0, networkFailures: 0, deadControls: 0 },
    errorText: null,
  };
}

function LiveScanInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawUrl = searchParams?.get('url') ?? '';
  const attachRunId = searchParams?.get('runId') ?? '';

  const paramViewports = useMemo(() => {
    const raw = searchParams?.get('viewports') ?? '';
    const parsed = raw
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is 'desktop' | 'tablet' | 'mobile' =>
        s === 'desktop' || s === 'tablet' || s === 'mobile'
      );
    return parsed.length > 0 ? parsed : (['desktop', 'tablet', 'mobile'] as const);
  }, [searchParams]);

  const paramMaxPages = Number(searchParams?.get('maxPages') ?? '3') || 3;
  const paramMaxActions = Number(searchParams?.get('maxActions') ?? '18') || 18;
  const paramSkipAi = searchParams?.get('skipAi') === '1';
  const paramAiProvider =
    (searchParams?.get('aiProvider') as 'auto' | 'openrouter' | 'nvidia' | null) ?? 'auto';

  const validated = useMemo(() => validateScanUrl(rawUrl), [rawUrl]);

  const [sessions, setSessions] = useState<AgentSessionState[]>([]);
  const [selectedId, setSelectedId] = useState<string>('primary');
  const [viewMode, setViewMode] = useState<'single' | 'grid'>('single');
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const streamsRef = useRef<Map<string, { es: EventSource; poll: number }>>(new Map());
  const launchedRef = useRef(false);

  function closeStream(sessionId: string) {
    const entry = streamsRef.current.get(sessionId);
    if (!entry) return;
    entry.es.close();
    window.clearInterval(entry.poll);
    streamsRef.current.delete(sessionId);
  }

  function updateSession(sessionId: string, updater: (prev: AgentSessionState) => AgentSessionState) {
    setSessions((cur) => cur.map((s) => (s.spec.id === sessionId ? updater(s) : s)));
  }

  function connectSessionStream(sessionId: string, runId: string) {
    closeStream(sessionId);
    const es = new EventSource(`/api/runs/${encodeURIComponent(runId)}/events`);

    es.addEventListener('status', (ev) => {
      try {
        const d = JSON.parse(ev.data) as { status?: string };
        updateSession(sessionId, (s) => ({
          ...s,
          sseConnected: true,
          status: d.status === 'running' ? 'running' : s.status,
        }));
      } catch {
        updateSession(sessionId, (s) => ({ ...s, sseConnected: true }));
      }
    });

    es.addEventListener('progress', (ev) => {
      try {
        const d = JSON.parse(ev.data) as {
          stage?: StageKey;
          message?: string;
          progress?: number;
          currentUrl?: string;
          viewport?: 'desktop' | 'tablet' | 'mobile';
          cursor?: { x: number; y: number };
          screenshotBase64?: string;
          counts?: LiveCounts;
          recentActions?: string[];
        };
        updateSession(sessionId, (s) => ({
          ...s,
          sseConnected: true,
          status: 'running',
          activeStage: d.stage && STAGE_ORDER.some((st) => st.key === d.stage) ? d.stage : s.activeStage,
          message: d.message ?? s.message,
          percent: typeof d.progress === 'number' ? Math.max(4, Math.min(99, d.progress)) : s.percent,
          currentUrl: d.currentUrl ?? s.currentUrl,
          viewport: d.viewport ?? s.viewport,
          cursor: d.cursor ?? s.cursor,
          frameBase64: d.screenshotBase64 ?? s.frameBase64,
          counts: d.counts ?? s.counts,
          recentActions: d.recentActions ?? s.recentActions,
        }));
      } catch { /* ignore */ }
    });

    es.addEventListener('complete', () => {
      updateSession(sessionId, (s) => ({
        ...s,
        status: 'completed',
        percent: 100,
        activeStage: 'complete',
        message: 'Inspection complete. Report persisted to Neon PostgreSQL.',
      }));
      closeStream(sessionId);
    });

    es.addEventListener('blocked', (ev) => {
      let reason = 'Stopped cleanly at anti-bot / CAPTCHA gate.';
      try {
        reason = (JSON.parse(ev.data) as { reason?: string }).reason ?? reason;
      } catch { /* ignore */ }
      updateSession(sessionId, (s) => ({ ...s, status: 'blocked', errorText: reason, message: reason }));
      closeStream(sessionId);
    });

    es.addEventListener('failed', (ev) => {
      let reason = 'Playwright session encountered a runtime failure.';
      try {
        reason = (JSON.parse(ev.data) as { message?: string }).message ?? reason;
      } catch { /* ignore */ }
      updateSession(sessionId, (s) => ({ ...s, status: 'failed', errorText: reason, message: reason }));
      closeStream(sessionId);
    });

    es.addEventListener('cancelled', () => {
      updateSession(sessionId, (s) => ({
        ...s,
        status: 'cancelled',
        message: 'Session aborted by user.',
      }));
      closeStream(sessionId);
    });

    es.onerror = () => {
      updateSession(sessionId, (s) => ({ ...s, sseConnected: false }));
    };

    const poll = window.setInterval(async () => {
      const r = await fetch(`/api/runs/${encodeURIComponent(runId)}`).catch(() => null);
      if (!r?.ok) return;
      const payload = (await r.json()) as { run?: { status?: string; targetUrl?: string } };
      const st = payload.run?.status;
      if (st === 'completed') {
        updateSession(sessionId, (s) => ({
          ...s,
          status: 'completed',
          percent: 100,
          activeStage: 'complete',
          message: 'Inspection complete. Report saved to Neon PG.',
        }));
        closeStream(sessionId);
      } else if (st === 'failed' || st === 'cancelled' || st === 'blocked_bot_protection') {
        updateSession(sessionId, (s) => ({
          ...s,
          status: st === 'blocked_bot_protection' ? 'blocked' : st,
        }));
        closeStream(sessionId);
      } else if (st === 'running') {
        updateSession(sessionId, (s) => (s.status === 'queued' ? { ...s, status: 'running' } : s));
      }
    }, 3_000);

    streamsRef.current.set(sessionId, { es, poll });
  }

  async function dispatchAgentSession(spec: SpecialistAgentSpec, targetUrl: string) {
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: targetUrl,
          executionMode: 'safe_cloud',
          maxPages: spec.maxPages,
          maxActions: spec.maxActions,
          viewports: spec.viewports,
          skipAi: spec.skipAi,
          aiProvider: paramAiProvider,
          agentRole: spec.title,
        }),
      });
      const data = (await res.json()) as { run?: { id: string }; message?: string };
      if (!res.ok || !data.run) {
        updateSession(spec.id, (s) => ({
          ...s,
          status: 'failed',
          errorText: data.message ?? 'Unable to queue session.',
          message: data.message ?? 'Queue dispatch rejected.',
        }));
        return;
      }
      const createdId = data.run.id;
      updateSession(spec.id, (s) => ({
        ...s,
        runId: createdId,
        status: 'queued',
        message: 'Queued in bounded Playwright worker pool...',
      }));
      connectSessionStream(spec.id, createdId);
    } catch {
      updateSession(spec.id, (s) => ({
        ...s,
        status: 'failed',
        errorText: 'Network failure dispatching scan job.',
      }));
    }
  }

  // Initial mount: either attach existing runId or start configured primary run
  useEffect(() => {
    if (launchedRef.current) return;

    if (attachRunId) {
      launchedRef.current = true;
      fetch(`/api/runs/${encodeURIComponent(attachRunId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { run?: { id: string; targetUrl: string; status: SessionStatus } } | null) => {
          if (!d?.run) return;
          const spec: SpecialistAgentSpec = {
            id: 'primary',
            title: 'Active Inspection Session',
            responsibility: 'Full deterministic + visual QA pipeline',
            viewports: [...paramViewports],
            maxPages: paramMaxPages,
            maxActions: paramMaxActions,
            skipAi: paramSkipAi,
          };
          setSessions([{
            ...makeInitialSession(spec, d.run.targetUrl),
            runId: d.run.id,
            status: d.run.status,
          }]);
          setSelectedId('primary');
          connectSessionStream('primary', d.run.id);
        })
        .catch(() => {});
      return;
    }

    if (validated.ok) {
      launchedRef.current = true;
      const spec: SpecialistAgentSpec = {
        id: 'primary',
        title: 'Primary Inspection Session',
        responsibility: 'Full end-to-end Safe Mode audit',
        viewports: [...paramViewports],
        maxPages: paramMaxPages,
        maxActions: paramMaxActions,
        skipAi: paramSkipAi,
      };
      setSessions([makeInitialSession(spec, validated.url)]);
      setSelectedId('primary');
      void dispatchAgentSession(spec, validated.url);
    }

    return () => {
      for (const id of Array.from(streamsRef.current.keys())) {
        closeStream(id);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachRunId, validated.ok ? validated.url : '']);

  const anyActive = sessions.some((s) => s.status === 'running' || s.status === 'queued');
  useEffect(() => {
    if (!anyActive) return;
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [anyActive]);

  function launchParallelSwarm(targetUrl: string) {
    // Cancel existing streams first cleanly
    for (const s of sessions) {
      if (s.runId && (s.status === 'running' || s.status === 'queued')) {
        void fetch(`/api/runs/${encodeURIComponent(s.runId)}/cancel`, { method: 'POST' });
      }
      closeStream(s.spec.id);
    }

    const swarm = SPECIALIST_AGENTS.map((spec) => makeInitialSession(spec, targetUrl));
    setSessions(swarm);
    setSelectedId(swarm[0]!.spec.id);
    setViewMode('grid');
    setElapsed(0);
    swarm.forEach((s) => {
      void dispatchAgentSession(s.spec, targetUrl);
    });
  }

  const activeSession = sessions.find((s) => s.spec.id === selectedId) ?? sessions[0] ?? null;

  // Empty state if user visits /app/live with no ?url or ?runId
  if (!attachRunId && !validated.ok) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <div className="rounded-xl border border-border bg-card p-8 text-center shadow-soft space-y-4">
          <div className="mx-auto flex size-11 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
            <Activity className="size-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              {rawUrl ? 'Target Requires Correction or CLI' : 'Browser Inspection Workstation'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {rawUrl
                ? validated.error
                : 'Select a target URL from New Scan or Overview to inspect real headless Chromium execution and multi-agent browser grid sessions.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Button asChild variant="outline">
              <Link href="/app/cli">Open Localhost CLI</Link>
            </Button>
            <Button asChild className="bg-primary text-primary-foreground">
              <Link href="/app/new-scan">
                Configure Inspection <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const targetDisplayUrl = activeSession?.currentUrl || (validated.ok ? validated.url : '');
  const activeStageIndex = activeSession
    ? STAGE_ORDER.findIndex((st) => st.key === activeSession.activeStage)
    : 0;
  const dims = VP_DIMS[activeSession?.viewport ?? 'desktop'];

  return (
    <div className="space-y-5">
      {/* Workstation Header Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[22px] font-semibold tracking-tight text-foreground">
              {sessions.length > 1 ? `Parallel Inspection Grid (${sessions.length} Sessions)` : 'Browser Inspection Workstation'}
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 font-mono text-[11px] font-medium">
              <span
                className={cn(
                  'size-2 rounded-full',
                  anyActive ? 'bg-lime ring-2 ring-primary/40 animate-pulse' : 'bg-success'
                )}
              />
              {anyActive ? `${formatDuration(elapsed)} elapsed` : 'Sessions settled'}
            </span>
          </div>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {stripScheme(targetDisplayUrl)} · Pool concurrency cap: 3 simultaneous browsers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Single / Grid View Toggle */}
          <div className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('single')}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 font-medium transition-colors',
                viewMode === 'single' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Maximize2 className="size-3.5" /> Single
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 font-medium transition-colors',
                viewMode === 'grid' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <LayoutGrid className="size-3.5" /> Grid ({sessions.length})
            </button>
          </div>

          {validated.ok && sessions.length === 1 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => launchParallelSwarm(validated.url)}
              className="h-9 text-xs"
            >
              <LayoutGrid className="size-3.5 text-primary" /> Launch 7-Agent Parallel Swarm
            </Button>
          )}

          {activeSession?.status === 'completed' && activeSession.runId && (
            <Button asChild className="h-9 bg-primary text-xs text-primary-foreground">
              <Link href={`/app/reports/${encodeURIComponent(activeSession.runId)}`}>
                Open Report <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Optional Multi-Session Agent Bar */}
      {sessions.length > 1 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {sessions.map((s) => {
            const selected = s.spec.id === activeSession?.spec.id;
            return (
              <button
                key={s.spec.id}
                type="button"
                onClick={() => {
                  setSelectedId(s.spec.id);
                  setViewMode('single');
                }}
                className={cn(
                  'cursor-pointer rounded-lg border p-2.5 text-left transition-colors',
                  selected ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary/50'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-semibold text-foreground">{s.spec.title}</span>
                  <span
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      s.status === 'running'
                        ? 'bg-lime ring-2 ring-primary/40 animate-pulse'
                        : s.status === 'completed'
                          ? 'bg-success'
                          : s.status === 'failed' || s.status === 'blocked'
                            ? 'bg-destructive'
                            : 'bg-muted-foreground/40'
                    )}
                  />
                </div>
                <p className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground capitalize">
                  {s.status} · {s.percent}%
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* MAIN WORKSTATION GRID vs SINGLE INSPECTOR */}
      {viewMode === 'grid' && sessions.length > 1 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sessions.map((s) => (
            <div
              key={s.spec.id}
              onClick={() => {
                setSelectedId(s.spec.id);
                setViewMode('single');
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedId(s.spec.id);
                  setViewMode('single');
                }
              }}
              className="group cursor-pointer overflow-hidden rounded-xl border border-border bg-card shadow-soft hover:border-primary/50 transition-colors"
            >
              <div className="flex items-center justify-between border-b border-border bg-secondary/50 px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">{s.spec.title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{s.spec.responsibility}</p>
                </div>
                <span className="shrink-0 rounded border border-border bg-background px-2 py-0.5 font-mono text-[10.5px] capitalize">
                  {s.status} ({s.percent}%)
                </span>
              </div>
              <div className="relative flex h-52 items-center justify-center bg-secondary/30 p-2">
                {s.frameBase64 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`data:image/jpeg;base64,${s.frameBase64}`}
                    alt={`${s.spec.title} live browser view`}
                    className="max-h-full w-full rounded border border-border object-contain"
                  />
                ) : (
                  <div className="text-center text-xs text-muted-foreground px-4 space-y-1.5">
                    {s.status === 'running' ? (
                      <Loader2 className="mx-auto size-5 animate-spin text-primary" />
                    ) : s.status === 'failed' || s.status === 'blocked' ? (
                      <AlertCircle className="mx-auto size-5 text-destructive" />
                    ) : null}
                    <p className="line-clamp-2">{s.message}</p>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-border px-3.5 py-2 font-mono text-[11px] text-muted-foreground">
                <span>Pages: {s.counts.pagesVisited} · Clicks: {s.counts.actionsRun}</span>
                <span className="text-primary group-hover:underline">Inspect →</span>
              </div>
            </div>
          ))}
        </div>
      ) : activeSession ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_380px]">
          {/* LEFT: Live Browser Canvas + Controls */}
          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/50 px-4 py-2.5 text-xs">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5">
                <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate font-mono text-[12px] text-foreground">
                  {activeSession.currentUrl || targetDisplayUrl}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <span className="rounded border border-border bg-background px-2 py-1 font-mono text-[11px] uppercase text-foreground">
                  {activeSession.viewport} · {dims.w}×{dims.h}
                </span>
                {activeSession.runId && (
                  <button
                    type="button"
                    title="Reconnect live stream"
                    onClick={() => connectSessionStream(activeSession.spec.id, activeSession.runId!)}
                    className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-foreground"
                  >
                    <RefreshCw className="size-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title="Expand browser frame"
                  onClick={() => setExpandedOpen(true)}
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-foreground"
                >
                  <Expand className="size-3.5" />
                </button>
              </div>
            </div>

            <div className="relative flex min-h-[420px] flex-1 items-center justify-center bg-secondary/25 p-4">
              {activeSession.frameBase64 ? (
                <div className="relative inline-block max-w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`data:image/jpeg;base64,${activeSession.frameBase64}`}
                    alt="Real headless Playwright viewport stream"
                    className="max-h-[520px] w-auto rounded-lg border border-border object-contain shadow-soft"
                  />
                  {/* Real Coordinates Agent Reticle Overlay */}
                  {activeSession.cursor && (
                    <div
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5"
                      style={{
                        left: `${Math.min(96, Math.max(4, (activeSession.cursor.x / dims.w) * 100))}%`,
                        top: `${Math.min(96, Math.max(4, (activeSession.cursor.y / dims.h) * 100))}%`,
                      }}
                    >
                      <span className="size-5 rounded-full border-2 border-primary bg-lime/55 shadow-sm" />
                      <span className="rounded border border-primary bg-foreground px-1.5 py-0.5 font-mono text-[10px] font-semibold text-background whitespace-nowrap">
                        ({activeSession.cursor.x}, {activeSession.cursor.y})
                      </span>
                    </div>
                  )}
                </div>
              ) : activeSession.status === 'failed' || activeSession.status === 'blocked' ? (
                <div className="max-w-sm text-center space-y-2">
                  <AlertCircle className="mx-auto size-7 text-destructive" />
                  <p className="text-sm font-semibold text-foreground">{activeSession.spec.title}</p>
                  <p className="text-xs text-muted-foreground">{activeSession.errorText ?? activeSession.message}</p>
                </div>
              ) : (
                <div className="text-center space-y-2.5 text-xs text-muted-foreground">
                  <Loader2 className="mx-auto size-6 animate-spin text-primary" />
                  <p className="font-medium text-foreground">{activeSession.message}</p>
                  <p>Real screenshots appear here as Playwright loads and explores the DOM.</p>
                </div>
              )}
            </div>

            {/* Bottom Progress & Controls Strip */}
            <div className="border-t border-border bg-card px-4 py-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium text-foreground">{activeSession.message}</span>
                <span className="tabular font-mono font-semibold text-primary">{activeSession.percent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-300',
                    activeSession.status === 'completed'
                      ? 'bg-success'
                      : activeSession.status === 'failed' || activeSession.status === 'blocked'
                        ? 'bg-destructive'
                        : 'bg-primary'
                  )}
                  style={{ width: `${activeSession.percent}%` }}
                />
              </div>
            </div>
          </section>

          {/* RIGHT PANEL: Telemetry, Pipeline, Individual Logs, Abort */}
          <aside className="space-y-4">
            <div className="rounded-xl border border-border bg-card p-4 shadow-soft space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">{activeSession.spec.title}</h3>
                  <p className="text-[11px] text-muted-foreground">{activeSession.spec.responsibility}</p>
                </div>
                <span
                  className={cn(
                    'rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase',
                    activeSession.status === 'completed'
                      ? 'border-success/30 bg-success/10 text-success'
                      : activeSession.status === 'running'
                        ? 'border-primary/30 bg-primary/10 text-primary'
                        : activeSession.status === 'failed' || activeSession.status === 'blocked'
                          ? 'border-destructive/30 bg-destructive/10 text-destructive'
                          : 'border-border bg-secondary text-muted-foreground'
                  )}
                >
                  {activeSession.status}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5 pt-1 text-center font-mono">
                <div className="rounded-md border border-border bg-secondary/50 p-2">
                  <p className="tabular text-sm font-semibold text-foreground">{activeSession.counts.pagesVisited}</p>
                  <p className="text-[10px] text-muted-foreground">Pages</p>
                </div>
                <div className="rounded-md border border-border bg-secondary/50 p-2">
                  <p className="tabular text-sm font-semibold text-foreground">{activeSession.counts.actionsRun}</p>
                  <p className="text-[10px] text-muted-foreground">Clicks</p>
                </div>
                <div className="rounded-md border border-border bg-secondary/50 p-2">
                  <p className="tabular text-sm font-semibold text-destructive">{activeSession.counts.consoleErrors}</p>
                  <p className="text-[10px] text-muted-foreground">Console</p>
                </div>
                <div className="rounded-md border border-border bg-secondary/50 p-2">
                  <p className="tabular text-sm font-semibold text-warning">{activeSession.counts.networkFailures}</p>
                  <p className="text-[10px] text-muted-foreground">HTTP</p>
                </div>
                <div className="rounded-md border border-border bg-secondary/50 p-2">
                  <p className="tabular text-sm font-semibold text-foreground">{activeSession.counts.deadControls}</p>
                  <p className="text-[10px] text-muted-foreground">Dead</p>
                </div>
              </div>

              {(activeSession.status === 'running' || activeSession.status === 'queued') && activeSession.runId && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" className="w-full h-8 text-xs text-destructive border-destructive/30 hover:bg-destructive/10">
                      <X className="size-3.5" /> Abort Active Session
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Abort {activeSession.spec.title}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Cancels the Chromium worker immediately for run {activeSession.runId}.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep running</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => {
                          if (activeSession.runId) {
                            void fetch(`/api/runs/${encodeURIComponent(activeSession.runId)}/cancel`, { method: 'POST' });
                            updateSession(activeSession.spec.id, (s) => ({
                              ...s,
                              status: 'cancelled',
                              message: 'Aborted by operator.',
                            }));
                            closeStream(activeSession.spec.id);
                          }
                        }}
                      >
                        Abort session
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>

            {/* Execution Pipeline */}
            <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Execution Pipeline
              </p>
              <ol className="space-y-2.5">
                {STAGE_ORDER.map((stage, idx) => {
                  const state =
                    activeSession.status === 'completed' || idx < activeStageIndex
                      ? 'done'
                      : idx === activeStageIndex && activeSession.status === 'running'
                        ? 'running'
                        : 'queued';
                  return (
                    <li key={stage.key} className="flex items-center gap-2.5 text-xs">
                      <span
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full border',
                          state === 'done' && 'border-success/30 bg-success/10 text-success',
                          state === 'running' && 'border-primary/40 bg-primary/10 text-primary',
                          state === 'queued' && 'border-border bg-secondary text-muted-foreground'
                        )}
                      >
                        {state === 'done' ? (
                          <Check className="size-3" />
                        ) : state === 'running' ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <stage.icon className="size-3" />
                        )}
                      </span>
                      <span className={cn('flex-1', state === 'queued' ? 'text-muted-foreground' : 'font-medium text-foreground')}>
                        {stage.label}
                      </span>
                      <span className="font-mono text-[10.5px] text-muted-foreground">{state}</span>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Individual Activity Log */}
            <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
              <div className="mb-2.5 flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <TerminalSquare className="size-3.5" /> Activity Log
                </p>
                <span className="font-mono text-[10.5px] text-muted-foreground">
                  {activeSession.recentActions.length} events
                </span>
              </div>
              {activeSession.recentActions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Waiting for DOM navigation &amp; interactive probe trace...
                </p>
              ) : (
                <ul className="max-h-48 space-y-1.5 overflow-y-auto font-mono text-[11px]">
                  {activeSession.recentActions.map((act, i) => (
                    <li key={`${i}-${act}`} className="truncate text-foreground/90">
                      • {act}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      ) : null}

      {/* Fullscreen Expanded Viewport Dialog */}
      <Dialog open={expandedOpen} onOpenChange={setExpandedOpen}>
        <DialogContent className="max-w-5xl bg-card p-4">
          <DialogHeader>
            <DialogTitle className="font-mono text-xs text-muted-foreground truncate">
              {activeSession?.currentUrl || targetDisplayUrl}
            </DialogTitle>
          </DialogHeader>
          {activeSession?.frameBase64 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`data:image/jpeg;base64,${activeSession.frameBase64}`}
              alt="Expanded browser inspection view"
              className="max-h-[80vh] w-full rounded-lg border border-border object-contain"
            />
          ) : (
            <div className="py-16 text-center text-xs text-muted-foreground">
              No rendered frame received yet.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function LiveScanPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading Live Workstation...</div>}>
      <LiveScanInner />
    </Suspense>
  );
}
