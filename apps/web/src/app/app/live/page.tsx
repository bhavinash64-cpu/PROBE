'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Check,
  Compass,
  Expand,
  Eye,
  FileWarning,
  FormInput,
  Globe,
  LayoutTemplate,
  Loader2,
  MousePointerClick,
  RefreshCw,
  ShieldOff,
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

type SwarmAgentId = 'explorer' | 'clicker' | 'forms' | 'layout' | 'network' | 'a11y';

interface SwarmCursorPoint {
  agentId: SwarmAgentId;
  label: string;
  color: string;
  x: number;
  y: number;
  action: string;
  clicking?: boolean;
  alert?: boolean;
}

interface AgentFinding {
  agentId: SwarmAgentId;
  severity: 'critical' | 'warning' | 'polish';
  message: string;
  timestamp: string;
}

interface LiveCounts {
  pagesVisited: number;
  actionsRun: number;
  consoleErrors: number;
  networkFailures: number;
  deadControls: number;
}

interface AgentMeta {
  id: SwarmAgentId;
  label: string;
  title: string;
  color: string;
  textOnColor: string;
  role: string;
  icon: typeof Compass;
}

const SWARM_AGENTS: AgentMeta[] = [
  {
    id: 'explorer',
    label: 'Explorer',
    title: 'Navigation & Routes',
    color: '#4E5BFF',
    textOnColor: '#FFFFFF',
    role: 'Discovers internal links, crawls routes & checks navigation transitions',
    icon: Compass,
  },
  {
    id: 'clicker',
    label: 'Clicker',
    title: 'Buttons & Interactions',
    color: '#84CC16',
    textOnColor: '#0B0F17',
    role: 'Clicks buttons, tabs & modals, flags unresponsive controls & INP',
    icon: MousePointerClick,
  },
  {
    id: 'forms',
    label: 'Forms',
    title: 'Inputs & Search',
    color: '#F59E0B',
    textOnColor: '#0B0F17',
    role: 'Probes search/filter inputs, focus feedback & safe clear/reset',
    icon: FormInput,
  },
  {
    id: 'layout',
    label: 'Layout',
    title: 'Responsive & Overlaps',
    color: '#06B6D4',
    textOnColor: '#0B0F17',
    role: 'Sweeps 1440 / 768 / 390 viewports for overflow, clips & real overlaps',
    icon: LayoutTemplate,
  },
  {
    id: 'network',
    label: 'Errors',
    title: 'Console & Network',
    color: '#F43F5E',
    textOnColor: '#FFFFFF',
    role: 'Catches JS crashes, hydration mismatches & 4xx/5xx/slow APIs',
    icon: FileWarning,
  },
  {
    id: 'a11y',
    label: 'A11y',
    title: 'A11y, SEO & Vitals',
    color: '#A855F7',
    textOnColor: '#FFFFFF',
    role: 'Checks LCP/CLS/TTFB, H1 heading, image alt text & touch targets',
    icon: Eye,
  },
];

const VP_DIMS: Record<'desktop' | 'tablet' | 'mobile', { w: number; h: number }> = {
  desktop: { w: 1440, h: 900 },
  tablet: { w: 768, h: 1024 },
  mobile: { w: 390, h: 844 },
};

type RunStatus = 'idle' | 'queued' | 'running' | 'completed' | 'blocked' | 'failed' | 'cancelled';

interface TrailDot {
  xPct: number;
  yPct: number;
  color: string;
  agentId: SwarmAgentId;
  key: string;
}

function LiveScanInner() {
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

  const [runId, setRunId] = useState<string | null>(attachRunId || null);
  const [targetUrl, setTargetUrl] = useState<string>(validated.ok ? validated.url : '');
  const [currentUrl, setCurrentUrl] = useState<string>(validated.ok ? validated.url : '');
  const [status, setStatus] = useState<RunStatus>('idle');
  const [percent, setPercent] = useState<number>(4);
  const [statusMessage, setStatusMessage] = useState<string>('Initializing 6-agent colored cursor swarm...');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [frameBase64, setFrameBase64] = useState<string | null>(null);
  const [activeAgentId, setActiveAgentId] = useState<SwarmAgentId | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<SwarmAgentId>('explorer');
  const [cursors, setCursors] = useState<SwarmCursorPoint[]>([]);
  const [trails, setTrails] = useState<TrailDot[]>([]);
  const [agentLogs, setAgentLogs] = useState<Partial<Record<SwarmAgentId, string[]>>>({});
  const [agentFindings, setAgentFindings] = useState<Partial<Record<SwarmAgentId, AgentFinding[]>>>({});
  const [counts, setCounts] = useState<LiveCounts>({
    pagesVisited: 0,
    actionsRun: 0,
    consoleErrors: 0,
    networkFailures: 0,
    deadControls: 0,
  });
  const [errorText, setErrorText] = useState<string | null>(null);
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [showTrails, setShowTrails] = useState(true);
  const [elapsed, setElapsed] = useState(0);

  const esRef = useRef<EventSource | null>(null);
  const pollRef = useRef<number | null>(null);
  const launchedRef = useRef(false);

  function closeStream() {
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  function applyProgress(d: {
    stage?: string;
    message?: string;
    progress?: number;
    currentUrl?: string;
    viewport?: 'desktop' | 'tablet' | 'mobile';
    screenshotBase64?: string;
    agentId?: SwarmAgentId;
    action?: string;
    cursors?: SwarmCursorPoint[];
    agentLogs?: Partial<Record<SwarmAgentId, string[]>>;
    agentFindings?: Partial<Record<SwarmAgentId, AgentFinding[]>>;
    finding?: AgentFinding;
    counts?: LiveCounts;
  }) {
    setStatus('running');
    if (d.message) setStatusMessage(d.message);
    if (typeof d.progress === 'number') setPercent(Math.max(4, Math.min(99, d.progress)));
    if (d.currentUrl) setCurrentUrl(d.currentUrl);
    if (d.viewport) setViewport(d.viewport);
    if (d.screenshotBase64) setFrameBase64(d.screenshotBase64);
    if (d.counts) setCounts(d.counts);
    if (d.agentId) setActiveAgentId(d.agentId);

    const vpW = VP_DIMS[d.viewport ?? 'desktop'].w;
    const vpH = VP_DIMS[d.viewport ?? 'desktop'].h;

    if (d.cursors && d.cursors.length > 0) {
      setCursors(d.cursors);
      if (d.agentId) {
        const moved = d.cursors.find((c) => c.agentId === d.agentId);
        if (moved) {
          setTrails((prev) =>
            [
              ...prev,
              {
                xPct: Math.min(96, Math.max(4, (moved.x / vpW) * 100)),
                yPct: Math.min(96, Math.max(4, (moved.y / vpH) * 100)),
                color: moved.color,
                agentId: moved.agentId,
                key: `${moved.agentId}-${Date.now()}-${Math.random()}`,
              },
            ].slice(-28)
          );
        }
      }
    }

    if (d.agentLogs) {
      setAgentLogs(d.agentLogs);
    } else if (d.agentId) {
      const entry = d.action ?? d.message ?? '';
      if (entry) {
        setAgentLogs((prev) => ({
          ...prev,
          [d.agentId!]: [...(prev[d.agentId!] ?? []), entry].slice(-24),
        }));
      }
    }

    if (d.agentFindings) {
      setAgentFindings(d.agentFindings);
    } else if (d.finding) {
      setAgentFindings((prev) => ({
        ...prev,
        [d.finding!.agentId]: [...(prev[d.finding!.agentId] ?? []), d.finding!].slice(-20),
      }));
    }
  }

  function connectStream(id: string) {
    closeStream();
    const es = new EventSource(`/api/runs/${encodeURIComponent(id)}/events`);
    esRef.current = es;

    es.addEventListener('status', (ev) => {
      try {
        const d = JSON.parse(ev.data) as { status?: RunStatus; targetUrl?: string };
        if (d.targetUrl) {
          setTargetUrl(d.targetUrl);
          setCurrentUrl((prev) => prev || d.targetUrl!);
        }
        if (d.status === 'running') setStatus('running');
      } catch {
        // ignore
      }
    });

    es.addEventListener('progress', (ev) => {
      try {
        applyProgress(JSON.parse(ev.data));
      } catch {
        // ignore
      }
    });

    es.addEventListener('complete', () => {
      setStatus('completed');
      setPercent(100);
      setActiveAgentId(null);
      setStatusMessage('All 6 specialist agents finished. Report saved (security checks paused).');
      closeStream();
    });

    es.addEventListener('blocked', (ev) => {
      let reason = 'Stopped cleanly at anti-bot / CAPTCHA gate.';
      try {
        reason = (JSON.parse(ev.data) as { reason?: string }).reason ?? reason;
      } catch {
        // ignore
      }
      setStatus('blocked');
      setErrorText(reason);
      setStatusMessage(reason);
      closeStream();
    });

    es.addEventListener('failed', (ev) => {
      let reason = 'Playwright swarm session encountered a runtime failure.';
      try {
        reason = (JSON.parse(ev.data) as { message?: string }).message ?? reason;
      } catch {
        // ignore
      }
      setStatus('failed');
      setErrorText(reason);
      setStatusMessage(reason);
      closeStream();
    });

    es.addEventListener('cancelled', () => {
      setStatus('cancelled');
      setStatusMessage('6-agent swarm aborted by operator.');
      closeStream();
    });

    pollRef.current = window.setInterval(async () => {
      const r = await fetch(`/api/runs/${encodeURIComponent(id)}`).catch(() => null);
      if (!r?.ok) return;
      const payload = (await r.json()) as { run?: { status?: string; targetUrl?: string } };
      const st = payload.run?.status;
      if (st === 'completed') {
        setStatus('completed');
        setPercent(100);
        setActiveAgentId(null);
        setStatusMessage('All 6 specialist agents finished. Report saved.');
        closeStream();
      } else if (st === 'failed' || st === 'cancelled' || st === 'blocked_bot_protection') {
        setStatus(st === 'blocked_bot_protection' ? 'blocked' : (st as RunStatus));
        closeStream();
      }
    }, 3_000);
  }

  async function launchSixAgentSwarm(urlToScan: string) {
    setStatus('queued');
    setPercent(6);
    setTargetUrl(urlToScan);
    setCurrentUrl(urlToScan);
    setErrorText(null);
    setCursors([]);
    setTrails([]);
    setAgentLogs({});
    setAgentFindings({});
    setElapsed(0);
    setStatusMessage('Dispatching 6-agent colored cursor swarm (security checks paused)...');

    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: urlToScan,
          executionMode: 'safe_cloud',
          maxPages: paramMaxPages,
          maxActions: paramMaxActions,
          viewports: [...paramViewports],
          skipAi: paramSkipAi,
          skipSecurity: true,
          aiProvider: paramAiProvider,
          agentRole: '6-Agent Colored Swarm',
        }),
      });
      const data = (await res.json()) as { run?: { id: string }; message?: string };
      if (!res.ok || !data.run) {
        setStatus('failed');
        setErrorText(data.message ?? 'Unable to queue 6-agent swarm.');
        setStatusMessage(data.message ?? 'Swarm dispatch rejected.');
        return;
      }
      setRunId(data.run.id);
      connectStream(data.run.id);
    } catch {
      setStatus('failed');
      setErrorText('Network failure dispatching 6-agent swarm.');
      setStatusMessage('Network failure.');
    }
  }

  useEffect(() => {
    if (launchedRef.current) return;

    if (attachRunId) {
      launchedRef.current = true;
      fetch(`/api/runs/${encodeURIComponent(attachRunId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { run?: { id: string; targetUrl: string; status: RunStatus } } | null) => {
          if (!d?.run) return;
          setRunId(d.run.id);
          setTargetUrl(d.run.targetUrl);
          setCurrentUrl(d.run.targetUrl);
          setStatus(d.run.status);
          connectStream(d.run.id);
        })
        .catch(() => {});
      return;
    }

    if (validated.ok) {
      launchedRef.current = true;
      void launchSixAgentSwarm(validated.url);
    }

    return () => closeStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachRunId, validated.ok ? validated.url : '']);

  const isRunning = status === 'running' || status === 'queued';
  useEffect(() => {
    if (!isRunning) return;
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [isRunning]);

  const selectedMeta = SWARM_AGENTS.find((a) => a.id === selectedAgentId) ?? SWARM_AGENTS[0]!;
  const selectedLogs = agentLogs[selectedAgentId] ?? [];
  const selectedFindings = agentFindings[selectedAgentId] ?? [];
  const selectedCursor = cursors.find((c) => c.agentId === selectedAgentId) ?? null;
  const dims = VP_DIMS[viewport];

  function getAgentMetric(id: SwarmAgentId): string {
    switch (id) {
      case 'explorer':
        return `${counts.pagesVisited} route${counts.pagesVisited === 1 ? '' : 's'}`;
      case 'clicker':
        return `${counts.actionsRun} act · ${counts.deadControls} dead`;
      case 'forms':
        return `${(agentLogs.forms ?? []).length} probe${(agentLogs.forms ?? []).length === 1 ? '' : 's'}`;
      case 'layout':
        return `${(agentLogs.layout ?? []).length} vp · ${(agentFindings.layout ?? []).length} flag`;
      case 'network':
        return `${counts.consoleErrors} err · ${counts.networkFailures} http`;
      case 'a11y':
        return `${(agentLogs.a11y ?? []).length} audit · ${(agentFindings.a11y ?? []).length} note`;
    }
  }

  function getAgentStatusLabel(id: SwarmAgentId): 'active' | 'done' | 'issue' | 'standby' {
    if (activeAgentId === id && isRunning) return 'active';
    if ((agentFindings[id]?.length ?? 0) > 0) return 'issue';
    if (status === 'completed' || (agentLogs[id]?.length ?? 0) > 0) return 'done';
    return 'standby';
  }

  // Empty state (still displays the 6-agent colored roster clearly)
  if (!attachRunId && !validated.ok) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-border bg-card p-6 text-center shadow-soft space-y-4">
          <div className="mx-auto flex size-11 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
            <Activity className="size-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              {rawUrl ? 'Target Requires Correction or CLI' : '6-Agent Colored Cursor Swarm'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {rawUrl
                ? validated.error
                : 'Drop a public URL in New Scan to watch all 6 color-coded Probe agents explore, click, probe forms, check layout, catch errors, and audit A11y together on one live viewport.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Button asChild variant="outline">
              <Link href="/app/cli">Open Localhost CLI</Link>
            </Button>
            <Button asChild className="bg-primary text-primary-foreground">
              <Link href="/app/new-scan">
                Launch 6-Agent Scan <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SWARM_AGENTS.map((a) => (
            <div
              key={a.id}
              className="rounded-xl border border-border bg-card p-4 shadow-soft"
              style={{ borderTopWidth: 3, borderTopColor: a.color }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex size-6 items-center justify-center rounded-md"
                    style={{ backgroundColor: a.color, color: a.textOnColor }}
                  >
                    <a.icon className="size-3.5" />
                  </span>
                  <span className="text-sm font-semibold text-foreground">{a.label}</span>
                </div>
                <span className="font-mono text-[10.5px] text-muted-foreground">{a.color}</span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{a.role}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Toolbar — Always 6-Agent Swarm (Single toggle hidden) */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[22px] font-semibold tracking-tight text-foreground">
              6-Agent Live Swarm
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 font-mono text-[11px] font-medium">
              <span
                className={cn(
                  'size-2 rounded-full',
                  isRunning ? 'bg-lime ring-2 ring-primary/40 animate-pulse' : status === 'completed' ? 'bg-success' : 'bg-destructive'
                )}
              />
              {isRunning ? `${formatDuration(elapsed)} live` : status}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-amber-600 dark:text-amber-400">
              <ShieldOff className="size-3" /> Security paused
            </span>
          </div>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {stripScheme(currentUrl || targetUrl)} · 1 shared Chromium viewport · 6 distinct color-coded cursors
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowTrails((v) => !v)}
            className="h-9 text-xs"
          >
            {showTrails ? 'Hide trails' : 'Show trails'}
          </Button>

          {validated.ok && !isRunning && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void launchSixAgentSwarm(validated.url)}
              className="h-9 text-xs"
            >
              <RefreshCw className="size-3.5" /> Re-run Swarm
            </Button>
          )}

          {isRunning && runId && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="h-9 text-xs text-destructive border-destructive/30 hover:bg-destructive/10">
                  <X className="size-3.5" /> Abort
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Abort active 6-agent swarm?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Immediately stops the shared Playwright browser session for run {runId}.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep running</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => {
                      void fetch(`/api/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' });
                      setStatus('cancelled');
                      setStatusMessage('Aborted by operator.');
                      closeStream();
                    }}
                  >
                    Abort swarm
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}

          {status === 'completed' && runId && (
            <Button asChild className="h-9 bg-primary text-xs text-primary-foreground">
              <Link href={`/app/reports/${encodeURIComponent(runId)}`}>
                Open Report <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Main Shared Multi-Cursor Canvas + Selected Agent Spotlight */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_380px]">
        {/* LEFT: Shared Live Browser Viewport with ALL 6 Colored Cursors */}
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-soft flex flex-col">
          {/* Browser Chrome Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/50 px-4 py-2.5 text-xs">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5">
              <Globe className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate font-mono text-[12px] text-foreground">
                {currentUrl || targetUrl}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded border border-border bg-background px-2 py-1 font-mono text-[11px] uppercase text-foreground">
                {viewport} · {dims.w}×{dims.h}
              </span>
              {runId && (
                <button
                  type="button"
                  title="Reconnect live stream"
                  onClick={() => connectStream(runId)}
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className="size-3.5" />
                </button>
              )}
              <button
                type="button"
                title="Expand swarm viewport"
                onClick={() => setExpandedOpen(true)}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-background text-muted-foreground hover:text-foreground"
              >
                <Expand className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Interactive Color Legend Pills */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card px-4 py-2">
            {SWARM_AGENTS.map((a) => {
              const isSelected = selectedAgentId === a.id;
              const isActing = activeAgentId === a.id && isRunning;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedAgentId(a.id)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all',
                    isSelected
                      ? 'bg-secondary text-foreground shadow-sm'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  )}
                  style={isSelected ? { borderColor: a.color } : undefined}
                >
                  <span
                    className={cn('size-2.5 rounded-full', isActing && 'animate-ping')}
                    style={{ backgroundColor: a.color }}
                  />
                  <span>{a.label}</span>
                  {(agentFindings[a.id]?.length ?? 0) > 0 && (
                    <span
                      className="rounded-full px-1.5 font-mono text-[10px] font-bold"
                      style={{ backgroundColor: a.color, color: a.textOnColor }}
                    >
                      {agentFindings[a.id]!.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Viewport Stage */}
          <div className="relative flex min-h-[430px] flex-1 items-center justify-center bg-secondary/25 p-4">
            {frameBase64 ? (
              <div className="relative inline-block max-w-full overflow-hidden rounded-lg border border-border shadow-soft">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`data:image/jpeg;base64,${frameBase64}`}
                  alt="Live 6-agent Chromium viewport"
                  className="max-h-[540px] w-auto block object-contain"
                />

                {/* Fading Colored Breadcrumb Trails */}
                {showTrails &&
                  trails.map((dot, idx) => (
                    <span
                      key={dot.key}
                      className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                      style={{
                        left: `${dot.xPct}%`,
                        top: `${dot.yPct}%`,
                        backgroundColor: dot.color,
                        opacity: Math.max(0.12, (idx + 1) / Math.max(trails.length, 1) * 0.55),
                      }}
                    />
                  ))}

                {/* ALL 6 Color-Coded Live SVG Cursors Overlay */}
                {cursors.map((c) => {
                  const meta = SWARM_AGENTS.find((a) => a.id === c.agentId);
                  if (!meta) return null;
                  const xPct = Math.min(94, Math.max(3, (c.x / dims.w) * 100));
                  const yPct = Math.min(93, Math.max(3, (c.y / dims.h) * 100));
                  const isFocused = selectedAgentId === c.agentId;
                  const isActing = activeAgentId === c.agentId && isRunning;
                  return (
                    <div
                      key={c.agentId}
                      onClick={() => setSelectedAgentId(c.agentId)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setSelectedAgentId(c.agentId);
                      }}
                      className={cn(
                        'absolute cursor-pointer transition-all duration-300 ease-out',
                        isFocused ? 'z-30 opacity-100 scale-105' : isActing ? 'z-20 opacity-100' : 'z-10 opacity-85 hover:opacity-100'
                      )}
                      style={{
                        left: `${xPct}%`,
                        top: `${yPct}%`,
                        transform: 'translate(-2px, -2px)',
                      }}
                    >
                      {(c.clicking || c.alert || isActing) && (
                        <span
                          className={cn(
                            'pointer-events-none absolute -left-3 -top-3 size-7 rounded-full',
                            c.alert ? 'animate-ping bg-rose-500/45' : 'animate-ping'
                          )}
                          style={!c.alert ? { backgroundColor: `${c.color}40` } : undefined}
                        />
                      )}
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]"
                      >
                        <path
                          d="M3 2l7.2 19.2 2.9-7.9 7.9-2.9L3 2z"
                          fill={c.color}
                          stroke="#FFFFFF"
                          strokeWidth="2"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span
                        className="absolute left-4 top-3.5 inline-flex items-center gap-1 rounded-md border border-white/90 px-1.5 py-0.5 font-mono text-[10px] font-bold shadow-md whitespace-nowrap"
                        style={{
                          backgroundColor: c.alert ? '#F43F5E' : c.color,
                          color: c.alert ? '#FFFFFF' : meta.textOnColor,
                        }}
                      >
                        {meta.label}
                        {c.action ? ` · ${c.action.slice(0, 18)}` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : status === 'failed' || status === 'blocked' ? (
              <div className="max-w-sm text-center space-y-2">
                <AlertCircle className="mx-auto size-7 text-destructive" />
                <p className="text-sm font-semibold text-foreground">{errorText ?? statusMessage}</p>
              </div>
            ) : (
              <div className="text-center space-y-2.5 text-xs text-muted-foreground">
                <Loader2 className="mx-auto size-6 animate-spin text-primary" />
                <p className="font-medium text-foreground">{statusMessage}</p>
                <p>All 6 colored bot cursors will appear here as soon as the first frame renders.</p>
              </div>
            )}
          </div>

          {/* Progress Bar Strip */}
          <div className="border-t border-border bg-card px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-foreground">{statusMessage}</span>
              <span className="tabular font-mono font-semibold text-primary">{percent}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-300',
                  status === 'completed'
                    ? 'bg-success'
                    : status === 'failed' || status === 'blocked'
                      ? 'bg-destructive'
                      : 'bg-primary'
                )}
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        </section>

        {/* RIGHT: Selected Specialist Agent Spotlight (Unique per tab!) */}
        <aside
          className="rounded-xl border border-border bg-card shadow-soft flex flex-col overflow-hidden"
          style={{ borderTopWidth: 4, borderTopColor: selectedMeta.color }}
        >
          <div className="border-b border-border p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg"
                  style={{ backgroundColor: selectedMeta.color, color: selectedMeta.textOnColor }}
                >
                  <selectedMeta.icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-foreground">
                    {selectedMeta.label} · {selectedMeta.title}
                  </h3>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {selectedCursor
                      ? `Cursor at (${selectedCursor.x}, ${selectedCursor.y})`
                      : 'Waiting for first target coordinates'}
                  </p>
                </div>
              </div>
              <span
                className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase"
                style={{ backgroundColor: `${selectedMeta.color}20`, color: selectedMeta.color }}
              >
                {getAgentStatusLabel(selectedMeta.id)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">{selectedMeta.role}</p>
            <div className="flex items-center justify-between rounded-md border border-border bg-secondary/50 px-3 py-1.5 font-mono text-[11px]">
              <span className="text-muted-foreground">Agent metrics</span>
              <span className="font-semibold text-foreground">{getAgentMetric(selectedMeta.id)}</span>
            </div>
          </div>

          {/* Agent-Specific Findings */}
          <div className="border-b border-border p-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {selectedMeta.label} Findings ({selectedFindings.length})
            </p>
            {selectedFindings.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No issues flagged by {selectedMeta.label} yet.
              </p>
            ) : (
              <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                {selectedFindings.map((f, idx) => (
                  <li
                    key={`${idx}-${f.message}`}
                    className={cn(
                      'rounded-md border px-2.5 py-1.5 text-[11px]',
                      f.severity === 'critical'
                        ? 'border-destructive/30 bg-destructive/10 text-destructive'
                        : f.severity === 'warning'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'border-border bg-secondary/60 text-foreground'
                    )}
                  >
                    <span className="mr-1.5 font-mono text-[9.5px] font-bold uppercase">{f.severity}</span>
                    {f.message}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Agent-Specific Real Activity Log */}
          <div className="flex-1 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <TerminalSquare className="size-3.5" /> {selectedMeta.label} Trace
              </p>
              <span className="font-mono text-[10.5px] text-muted-foreground">
                {selectedLogs.length} events
              </span>
            </div>
            {selectedLogs.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Waiting for {selectedMeta.label} to inspect this page...
              </p>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto font-mono text-[11px]">
                {selectedLogs.map((line, i) => (
                  <li key={`${i}-${line}`} className="flex items-start gap-2 text-foreground/90">
                    <span
                      className="mt-1.5 size-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: selectedMeta.color }}
                    />
                    <span className="break-words">{line}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Always-Visible 6-Agent Colored Swarm Grid (Click any card to spotlight) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SWARM_AGENTS.map((a) => {
          const isSelected = selectedAgentId === a.id;
          const st = getAgentStatusLabel(a.id);
          const logs = agentLogs[a.id] ?? [];
          const finds = agentFindings[a.id] ?? [];
          const lastLine = logs[logs.length - 1];
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => setSelectedAgentId(a.id)}
              className={cn(
                'cursor-pointer rounded-xl border bg-card p-4 text-left shadow-soft transition-all',
                isSelected ? 'ring-2 ring-offset-2 ring-offset-background' : 'border-border hover:bg-secondary/40'
              )}
              style={{
                borderTopWidth: 3,
                borderTopColor: a.color,
                ...(isSelected ? { borderColor: a.color, ['--tw-ring-color' as string]: a.color } : {}),
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="inline-flex size-6 shrink-0 items-center justify-center rounded-md"
                    style={{ backgroundColor: a.color, color: a.textOnColor }}
                  >
                    <a.icon className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{a.label}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{a.title}</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/60 px-2 py-0.5 font-mono text-[10px] capitalize">
                  {st === 'active' ? (
                    <Loader2 className="size-2.5 animate-spin" style={{ color: a.color }} />
                  ) : st === 'done' ? (
                    <Check className="size-2.5 text-success" />
                  ) : st === 'issue' ? (
                    <AlertCircle className="size-2.5 text-destructive" />
                  ) : (
                    <span className="size-1.5 rounded-full" style={{ backgroundColor: a.color }} />
                  )}
                  {st}
                </span>
              </div>

              <p className="mt-2.5 truncate font-mono text-[11px] text-foreground/85">
                {lastLine ?? a.role}
              </p>

              <div className="mt-3 flex items-center justify-between border-t border-border pt-2 font-mono text-[10.5px] text-muted-foreground">
                <span>{getAgentMetric(a.id)}</span>
                <span style={{ color: finds.length > 0 ? '#F43F5E' : a.color }}>
                  {finds.length > 0 ? `${finds.length} issue${finds.length === 1 ? '' : 's'}` : `${logs.length} log${logs.length === 1 ? '' : 's'}`}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Fullscreen Expanded Viewport */}
      <Dialog open={expandedOpen} onOpenChange={setExpandedOpen}>
        <DialogContent className="max-w-5xl bg-card p-4">
          <DialogHeader>
            <DialogTitle className="font-mono text-xs text-muted-foreground truncate">
              6-Agent Swarm · {currentUrl || targetUrl}
            </DialogTitle>
          </DialogHeader>
          {frameBase64 ? (
            <div className="relative inline-block w-full overflow-hidden rounded-lg border border-border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`data:image/jpeg;base64,${frameBase64}`}
                alt="Expanded 6-agent live viewport"
                className="max-h-[80vh] w-full object-contain"
              />
              {cursors.map((c) => {
                const meta = SWARM_AGENTS.find((a) => a.id === c.agentId);
                if (!meta) return null;
                return (
                  <div
                    key={c.agentId}
                    className="pointer-events-none absolute"
                    style={{
                      left: `${Math.min(94, Math.max(3, (c.x / dims.w) * 100))}%`,
                      top: `${Math.min(93, Math.max(3, (c.y / dims.h) * 100))}%`,
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24">
                      <path d="M3 2l7.2 19.2 2.9-7.9 7.9-2.9L3 2z" fill={c.color} stroke="#FFFFFF" strokeWidth="2" />
                    </svg>
                    <span
                      className="ml-3 rounded border border-white px-1.5 py-0.5 font-mono text-[10px] font-bold"
                      style={{ backgroundColor: c.color, color: meta.textOnColor }}
                    >
                      {meta.label}
                    </span>
                  </div>
                );
              })}
            </div>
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
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading 6-Agent Swarm...</div>}>
      <LiveScanInner />
    </Suspense>
  );
}
