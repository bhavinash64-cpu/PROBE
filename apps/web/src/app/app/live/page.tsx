'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  FileText,
  Gauge,
  Globe,
  Loader2,
  MousePointerClick,
  Network,
  Plug,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  X,
} from 'lucide-react';

import { Panel, StatusBadge } from '@/components/probe/primitives';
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
  { key: 'connecting', label: 'Launching Chromium', icon: Plug },
  { key: 'console_network', label: 'Console & Network Listeners', icon: Network },
  { key: 'security', label: 'Headers, Cookies & Secrets', icon: ShieldCheck },
  { key: 'performance_seo', label: 'Core Web Vitals & SEO', icon: Gauge },
  { key: 'screenshots', label: 'Desktop / Tablet / Mobile Captures', icon: Camera },
  { key: 'exploring', label: 'Live Mouse-Clicking Bot Exploration', icon: MousePointerClick },
  { key: 'ai_critic', label: 'Grounded Gemini Visual Critic', icon: Sparkles },
  { key: 'complete', label: 'Persisting Report to Neon PG', icon: FileText },
];

interface LiveCounts {
  pagesVisited: number;
  actionsRun: number;
  consoleErrors: number;
  networkFailures: number;
  deadControls: number;
}

function LiveScanInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawUrl = searchParams?.get('url') ?? '';
  const target = validateScanUrl(rawUrl);

  const [runId, setRunId] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [percent, setPercent] = useState(4);
  const [activeStage, setActiveStage] = useState<StageKey>('connecting');
  const [statusMessage, setStatusMessage] = useState('Submitting audit job to Probe runner...');
  const [currentUrl, setCurrentUrl] = useState<string>(target.ok ? target.url : '');
  const [viewportName, setViewportName] = useState<string>('desktop');
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [liveFrame, setLiveFrame] = useState<string | null>(null);
  const [recentActions, setRecentActions] = useState<string[]>([]);
  const [counts, setCounts] = useState<LiveCounts>({
    pagesVisited: 0,
    actionsRun: 0,
    consoleErrors: 0,
    networkFailures: 0,
    deadControls: 0,
  });
  const [terminalState, setTerminalState] = useState<'none' | 'completed' | 'blocked' | 'failed' | 'cancelled'>('none');
  const [apiError, setApiError] = useState<string | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!target.ok || startedRef.current) return;
    startedRef.current = true;
    let es: EventSource | null = null;
    let pollTimer: number | null = null;

    fetch('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: target.url, executionMode: 'safe_cloud' }),
    })
      .then(async (res) => {
        const data = (await res.json()) as { run?: { id: string }; error?: string; message?: string };
        if (!res.ok || !data.run) {
          setApiError(data.message ?? 'Unable to start cloud audit.');
          return;
        }
        const createdId = data.run.id;
        setRunId(createdId);

        es = new EventSource(`/api/runs/${encodeURIComponent(createdId)}/events`);
        es.addEventListener('status', () => {
          setSseConnected(true);
        });
        es.addEventListener('progress', (ev) => {
          setSseConnected(true);
          try {
            const d = JSON.parse(ev.data) as {
              stage?: StageKey;
              message?: string;
              progress?: number;
              currentUrl?: string;
              viewport?: string;
              cursor?: { x: number; y: number };
              screenshotBase64?: string;
              counts?: LiveCounts;
              recentActions?: string[];
            };
            if (d.stage && STAGE_ORDER.some((s) => s.key === d.stage)) {
              setActiveStage(d.stage);
            }
            if (d.message) setStatusMessage(d.message);
            if (typeof d.progress === 'number') setPercent(Math.max(4, Math.min(99, d.progress)));
            if (d.currentUrl) setCurrentUrl(d.currentUrl);
            if (d.viewport) setViewportName(d.viewport);
            if (d.cursor) setCursor(d.cursor);
            if (d.screenshotBase64) setLiveFrame(d.screenshotBase64);
            if (d.counts) setCounts(d.counts);
            if (d.recentActions) setRecentActions(d.recentActions);
          } catch {
            // ignore malformed event chunk
          }
        });
        es.addEventListener('complete', () => {
          setPercent(100);
          setActiveStage('complete');
          setStatusMessage('Audit complete. Report saved to Neon PostgreSQL.');
          setTerminalState('completed');
          es?.close();
        });
        es.addEventListener('blocked', (ev) => {
          try {
            const d = JSON.parse(ev.data) as { reason?: string };
            setApiError(d.reason ?? 'Blocked by anti-bot challenge or CAPTCHA.');
          } catch {
            setApiError('Blocked by anti-bot protection.');
          }
          setTerminalState('blocked');
          es?.close();
        });
        es.addEventListener('failed', (ev) => {
          try {
            const d = JSON.parse(ev.data) as { message?: string };
            setApiError(d.message ?? 'Browser worker failed while scanning this target.');
          } catch {
            setApiError('Scan failed.');
          }
          setTerminalState('failed');
          es?.close();
        });
        es.addEventListener('cancelled', () => {
          setTerminalState('cancelled');
          es?.close();
        });
        es.onerror = () => {
          setSseConnected(false);
        };

        // Fallback safety check if SSE drops
        pollTimer = window.setInterval(async () => {
          const r = await fetch(`/api/runs/${encodeURIComponent(createdId)}`).catch(() => null);
          if (!r?.ok) return;
          const payload = (await r.json()) as { run?: { status?: string } };
          const st = payload.run?.status;
          if (st === 'completed') {
            setPercent(100);
            setActiveStage('complete');
            setStatusMessage('Audit complete. Report saved to Neon PostgreSQL.');
            setTerminalState('completed');
            if (pollTimer) window.clearInterval(pollTimer);
            es?.close();
          } else if (st === 'failed' || st === 'cancelled' || st === 'blocked_bot_protection') {
            setTerminalState(st === 'blocked_bot_protection' ? 'blocked' : st);
            if (pollTimer) window.clearInterval(pollTimer);
            es?.close();
          }
        }, 3_000);
      })
      .catch(() => setApiError('Network error while starting cloud audit job.'));

    return () => {
      es?.close();
      if (pollTimer) window.clearInterval(pollTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.ok, target.ok ? target.url : '']);

  useEffect(() => {
    if (!target.ok || apiError || terminalState !== 'none') return;
    const tick = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(tick);
  }, [target.ok, apiError, terminalState]);

  if (!target.ok || apiError || terminalState === 'blocked' || terminalState === 'failed') {
    return (
      <div className="mx-auto max-w-xl p-6 sm:p-8">
        <Panel className="p-8 text-center">
          <AlertCircle className="mx-auto size-8 text-destructive" />
          <h1 className="mt-4 text-lg font-semibold">
            {terminalState === 'blocked' ? 'Stopped cleanly at bot challenge' : "This scan can't complete"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {apiError ?? (rawUrl ? (target.ok ? 'Scan encountered a runtime blocker.' : target.error) : 'No website address was provided.')}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline">
              <Link href="/app/cli">Use Localhost CLI</Link>
            </Button>
            <Button asChild>
              <Link href={rawUrl ? `/app/new-scan?url=${encodeURIComponent(rawUrl)}` : '/app/new-scan'}>
                Back to new scan
              </Link>
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  const complete = terminalState === 'completed';
  const activeStageIndex = STAGE_ORDER.findIndex((s) => s.key === activeStage);

  const openReport = () => {
    if (runId) {
      router.push(`/app/reports/${encodeURIComponent(runId)}`);
      return;
    }
    router.push('/app/history');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6 sm:p-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {complete ? 'Bot Audit Complete' : 'Live Playwright Bot Running'}
            </h1>
            <StatusBadge status={complete ? 'completed' : 'running'} />
            {runId ? (
              <span className="rounded-md border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                {runId} {sseConnected ? '• SSE Live' : ''}
              </span>
            ) : null}
          </div>
          <p className="mt-1 truncate font-mono text-sm text-muted-foreground">
            {stripScheme(currentUrl || target.url)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {complete ? (
            <Button onClick={openReport}>
              Open Report <ArrowRight />
            </Button>
          ) : (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline">
                  <X /> Abort scan
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Abort this live scan?</AlertDialogTitle>
                  <AlertDialogDescription>
                    The headless Chromium worker stops immediately and no partial score is recorded.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep running</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => {
                      if (runId) void fetch(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' });
                      router.push(`/app/new-scan?url=${encodeURIComponent(target.url)}`);
                    }}
                  >
                    Abort scan
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      {/* Progress Strip */}
      <Panel className="p-4 sm:p-5">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0" aria-live="polite">
            <p className="text-sm font-medium truncate">{statusMessage}</p>
            <p className="mt-0.5 text-xs text-muted-foreground font-mono">
              Pages: {counts.pagesVisited} · Clicks: {counts.actionsRun} · Console Errs: {counts.consoleErrors} · Net Fails: {counts.networkFailures} · Dead Buttons: {counts.deadControls}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="tabular text-2xl font-semibold tracking-tight">{percent}%</p>
            <p className="tabular text-xs text-muted-foreground">{formatDuration(elapsed)} elapsed</p>
          </div>
        </div>
        <div
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Scan progress"
        >
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-300 ease-out',
              complete ? 'bg-success' : 'bg-primary'
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      </Panel>

      {/* Two-Column Split: Real Streamed Browser Viewport + Live Execution & Click Feed */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* LEFT: REAL LIVE HEADLESS CHROMIUM VIEWPORT */}
        <Panel className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-mono text-muted-foreground truncate">
              <Globe className="size-3.5 shrink-0" />
              <span className="truncate">{currentUrl || target.url}</span>
            </span>
            <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-muted-foreground">
              {cursor ? <span>({cursor.x}, {cursor.y})</span> : null}
              <span className="rounded border border-border bg-background px-2 py-0.5 uppercase">
                {viewportName}
              </span>
            </div>
          </div>

          <div className="relative flex min-h-[340px] items-center justify-center bg-surface/60 p-3">
            {liveFrame ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`data:image/jpeg;base64,${liveFrame}`}
                alt="Live headless Playwright browser view"
                className="max-h-[460px] w-full rounded-lg border border-border object-contain shadow-soft"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-center text-xs text-muted-foreground">
                <Loader2 className="size-6 animate-spin text-foreground" />
                <p>Booting headless Chromium &amp; waiting for first rendered frame...</p>
              </div>
            )}
          </div>
        </Panel>

        {/* RIGHT: REAL STAGE PIPELINE + MOUSE CLICK TRACE */}
        <div className="space-y-4">
          <Panel className="p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">
              Execution Pipeline
            </h2>
            <ol className="space-y-3">
              {STAGE_ORDER.map((s, idx) => {
                const state =
                  complete || idx < activeStageIndex
                    ? 'done'
                    : idx === activeStageIndex
                      ? 'running'
                      : 'queued';
                return (
                  <li key={s.key} className="flex items-center gap-3 text-xs">
                    <span
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-full border',
                        state === 'done' && 'border-success/30 bg-success/10 text-success',
                        state === 'running' && 'border-primary/40 bg-primary/10 text-primary',
                        state === 'queued' && 'border-border bg-background text-muted-foreground'
                      )}
                    >
                      {state === 'done' ? (
                        <Check className="size-3" />
                      ) : state === 'running' ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <s.icon className="size-3" />
                      )}
                    </span>
                    <span className={cn('flex-1 font-medium', state === 'queued' && 'text-muted-foreground')}>
                      {s.label}
                    </span>
                    <span className={cn('font-mono text-[10.5px]', state === 'done' ? 'text-success' : state === 'running' ? 'text-foreground' : 'text-muted-foreground')}>
                      {state}
                    </span>
                  </li>
                );
              })}
            </ol>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <TerminalSquare className="size-3.5" /> Live Mouse Click Log
              </h2>
              <span className="font-mono text-[11px] text-muted-foreground">{recentActions.length} shown</span>
            </div>
            {recentActions.length === 0 ? (
              <p className="text-xs text-muted-foreground">Waiting for interactive exploration phase...</p>
            ) : (
              <ul className="space-y-1.5 font-mono text-[11px]">
                {recentActions.map((act, i) => (
                  <li key={`${i}-${act}`} className="truncate text-foreground/90">
                    • {act}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

export default function LiveScanPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Connecting live Playwright runner...</div>}>
      <LiveScanInner />
    </Suspense>
  );
}
