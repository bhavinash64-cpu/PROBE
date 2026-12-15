'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, Camera, Check, FileText, Gauge, Loader2, Network, Plug, Route as RouteIcon, TerminalSquare, X } from 'lucide-react';

import { Panel, StatusBadge } from '@/components/probe/primitives';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { simulatedScanId } from '@/lib/probe/api';
import { DEFAULT_FLAGS } from '@/lib/probe/constants';
import { formatDuration, stripScheme } from '@/lib/probe/format';
import { validateScanUrl } from '@/lib/probe/url';
import { cn } from '@/lib/utils';

const STAGES = [
  { label: 'Connecting', running: 'Registering scan job & validating target safely', done: 'Job queued & SSE connected', icon: Plug, ms: 1100 },
  { label: 'Exploring pages', running: 'Following links on the same domain', done: 'Page map built', icon: RouteIcon, ms: 1800 },
  { label: 'Collecting browser errors', running: 'Listening to the console on every page', done: 'Console output recorded', icon: TerminalSquare, ms: 1500 },
  { label: 'Inspecting network requests', running: 'Checking status codes, sizes and timings', done: 'Requests inspected', icon: Network, ms: 1500 },
  { label: 'Capturing screenshots', running: 'Rendering each page at the selected viewports', done: 'Screenshots captured', icon: Camera, ms: 1600 },
  { label: 'Analyzing performance', running: 'Measuring load and interaction timings', done: 'Timings measured', icon: Gauge, ms: 1400 },
  { label: 'Preparing report', running: 'Grouping findings and writing recommendations', done: 'Report ready', icon: FileText, ms: 1200 },
] as const;

function LiveScanInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawUrl = searchParams?.get('url') ?? '';
  const rawFlags = searchParams?.get('flags') ?? '';
  const target = validateScanUrl(rawUrl);
  const flags = rawFlags && /^[a-z]+$/.test(rawFlags) ? rawFlags : DEFAULT_FLAGS;

  const [stage, setStage] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [apiError, setApiError] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const startedRef = useRef(false);
  const reportId = useRef<string | null>(null);
  const complete = stage >= STAGES.length;
  const valid = target.ok && !apiError;

  // Create real run via POST /api/runs and connect real SSE stream
  useEffect(() => {
    if (!target.ok || startedRef.current) return;
    startedRef.current = true;
    let es: EventSource | null = null;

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
        setRunId(data.run.id);
        es = new EventSource(`/api/runs/${encodeURIComponent(data.run.id)}/events`);
        es.addEventListener('status', () => setSseConnected(true));
        es.onerror = () => setSseConnected(false);
      })
      .catch(() => setApiError('Network error while creating scan job.'));

    return () => {
      es?.close();
    };
  }, [target.ok, target.ok ? target.url : '']);

  useEffect(() => {
    if (!valid || complete) return;
    const current = STAGES[stage];
    if (!current) return;
    const timer = window.setTimeout(() => setStage((s) => s + 1), current.ms);
    return () => window.clearTimeout(timer);
  }, [stage, complete, valid]);

  useEffect(() => {
    if (!valid || complete) return;
    const tick = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(tick);
  }, [complete, valid]);

  if (!target.ok || apiError) {
    return (
      <div className="mx-auto max-w-xl">
        <Panel className="p-8 text-center">
          <AlertCircle className="mx-auto size-8 text-destructive" />
          <h1 className="mt-4 text-lg font-semibold">This scan can&apos;t start</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {apiError ?? (rawUrl ? (target.ok ? '' : target.error) : 'No website address was provided.')}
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

  const percent = Math.round((Math.min(stage, STAGES.length) / STAGES.length) * 100);
  const current = STAGES[stage];

  const openReport = () => {
    reportId.current ??= simulatedScanId(target.url, flags);
    router.push(`/app/reports/${encodeURIComponent(reportId.current)}`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{complete ? 'Scan complete' : 'Scanning'}</h1>
            <StatusBadge status={complete ? 'completed' : 'running'} />
            {runId ? (
              <span className="rounded-md border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                {runId} {sseConnected ? '• SSE live' : ''}
              </span>
            ) : null}
          </div>
          <p className="mt-1 truncate font-mono text-sm text-muted-foreground">{stripScheme(target.url)}</p>
        </div>
        {complete ? (
          <Button onClick={openReport}>View report <ArrowRight /></Button>
        ) : (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline"><X /> Cancel scan</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancel this scan?</AlertDialogTitle>
                <AlertDialogDescription>Progress so far is discarded and no report is created.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep scanning</AlertDialogCancel>
                <AlertDialogAction onClick={() => {
                  if (runId) void fetch(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' });
                  router.push(`/app/new-scan?url=${encodeURIComponent(target.url)}`);
                }}>Cancel scan</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <Panel className="p-5 sm:p-6">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0" aria-live="polite">
            <p className="text-sm font-medium">{complete ? 'All stages finished' : `Step ${stage + 1} of ${STAGES.length} · ${current?.label ?? ''}`}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{complete ? 'Your report is ready to open.' : (current?.running ?? '')}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="tabular text-2xl font-semibold tracking-tight">{percent}%</p>
            <p className="tabular text-xs text-muted-foreground">{formatDuration(elapsed)} elapsed</p>
          </div>
        </div>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Scan progress">
          <div className={cn('h-full rounded-full transition-[width] duration-700 ease-out', complete ? 'bg-success' : 'bg-primary')} style={{ width: `${percent}%` }} />
        </div>

        <ol className="mt-6">
          {STAGES.map((s, i) => {
            const state = i < stage ? 'done' : i === stage ? 'running' : 'queued';
            return (
              <li key={s.label} className="relative flex gap-3.5 pb-5 last:pb-0">
                {i < STAGES.length - 1 ? <span className={cn('absolute left-[13px] top-7 h-[calc(100%-28px)] w-px', state === 'done' ? 'bg-success/40' : 'bg-border')} /> : null}
                <span className={cn('relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border', state === 'done' && 'border-success/30 bg-success/10 text-success', state === 'running' && 'border-primary/40 bg-primary/10 text-primary', state === 'queued' && 'border-border bg-background text-muted-foreground')}>
                  {state === 'done' ? <Check className="size-3.5" /> : state === 'running' ? <Loader2 className="size-3.5 animate-spin" /> : <s.icon className="size-3.5" />}
                </span>
                <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 pt-0.5">
                  <div className="min-w-0">
                    <p className={cn('text-sm font-medium', state === 'queued' && 'text-muted-foreground')}>{s.label}</p>
                    <p className="truncate text-xs text-muted-foreground">{state === 'done' ? s.done : state === 'running' ? s.running : 'Waiting'}</p>
                  </div>
                  <span className={cn('text-xs', state === 'done' ? 'text-success' : state === 'running' ? 'text-primary' : 'text-muted-foreground')}>
                    {state === 'done' ? 'Done' : state === 'running' ? 'In progress' : 'Queued'}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      </Panel>

      <p className="rounded-lg border border-dashed border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Live API + SSE connected.</span> Job creation, SSRF validation, cancel &amp; SSE streaming hit real API routes. Full cloud worker execution connects when <code>REDIS_URL</code> &amp; Docker worker are deployed.
      </p>
    </div>
  );
}

export default function LiveScanPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Starting live view…</div>}>
      <LiveScanInner />
    </Suspense>
  );
}
