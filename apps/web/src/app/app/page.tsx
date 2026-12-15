'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  Bug,
  ChevronDown,
  FolderKanban,
  Gauge,
  Globe,
  Monitor,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';

import { CountUp } from '@/components/probe/fx';
import { LogoMark } from '@/components/probe/logo';
import { Panel, ScoreText, SEV_DOT, Sparkline, StatusBadge, TONE_BG } from '@/components/probe/primitives';
import { MissionComposer } from '@/components/probe/workbench/mission-composer';
import { emitShell } from '@/components/probe/workbench/shell-events';
import { Button } from '@/components/ui/button';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SEVERITIES, SEVERITY_LABEL } from '@/lib/probe/constants';
import { formatDateTime, scoreLabel, scoreTone, stripScheme } from '@/lib/probe/format';
import { overviewQuery } from '@/lib/probe/queries';
import { cn } from '@/lib/utils';

const chartConfig = {
  score: { label: 'Quality score', color: 'var(--chart-1)' },
} satisfies ChartConfig;

const STARTING_POINTS = [
  { key: 'A', label: 'Audit a public URL in Safe Mode', href: '/app/new-scan', icon: Globe },
  { key: 'B', label: 'Run Localhost CLI (zero tunnels)', href: '/app/cli', icon: Terminal },
  { key: 'C', label: 'Check mobile layout & tap targets (390×844)', href: '/app/new-scan', icon: Smartphone },
  { key: 'D', label: 'Passive security headers & secret scan', href: '/app/new-scan', icon: ShieldCheck },
  { key: 'E', label: 'Measure performance & Core Web Vitals', href: '/app/new-scan', icon: Gauge },
  { key: 'F', label: 'Compare before / after audit scores', href: '/app/history', icon: Activity },
] as const;

interface LiveRun {
  id: string;
  targetUrl: string;
  status: string;
  overallScore: number | null;
  startedAt: string;
}

export default function OverviewPage() {
  const router = useRouter();
  const { data } = useQuery(overviewQuery);
  const [engine, setEngine] = useState<'Gemini 2.5 Flash' | 'OpenRouter'>('Gemini 2.5 Flash');
  const [liveRuns, setLiveRuns] = useState<LiveRun[]>([]);

  useEffect(() => {
    fetch('/api/runs')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { runs?: LiveRun[] } | null) => {
        if (json?.runs) setLiveRuns(json.runs.slice(0, 5));
      })
      .catch(() => {});
  }, []);

  // Keyboard shortcuts A–F for starting points (when not typing in an input)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const match = STARTING_POINTS.find((p) => p.key.toLowerCase() === e.key.toLowerCase());
      if (match) {
        e.preventDefault();
        router.push(match.href);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  if (!data) {
    return <div className="py-20 text-center text-sm text-muted-foreground">Loading workspace…</div>;
  }

  const totalIssues = SEVERITIES.reduce((sum, sev) => sum + data.severityTotals[sev], 0);
  const stats = [
    { label: 'Total scans', value: String(data.totalScans + liveRuns.length), hint: 'Demo + live Neon runs', icon: Activity },
    { label: 'Issues discovered', value: String(data.issuesDiscovered), hint: `${data.severityTotals.critical} critical across scans`, icon: Bug },
    { label: 'Average quality score', value: data.averageScore === null ? '—' : String(data.averageScore), hint: data.averageScore === null ? 'No scored scans yet' : `${scoreLabel(data.averageScore)} · latest per project`, icon: Gauge },
    { label: 'Projects monitored', value: String(data.projectsMonitored), hint: 'With at least one scan', icon: FolderKanban },
  ];

  return (
    <div className="space-y-8">
      {/* Centered Native Desktop Pill Bar (inspired by r2) */}
      <div className="-mt-2 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => router.push('/app/new-scan')}
          className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-3 text-xs font-medium text-foreground shadow-soft hover:bg-accent transition-colors"
        >
          <LogoMark size={14} className="text-foreground" />
          Probe · Safe Mode
          <ChevronDown className="size-3 text-muted-foreground" />
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
            >
              <Sparkles className="size-3" />
              {engine}
              <ChevronDown className="size-3 opacity-70" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="w-60 rounded-2xl border border-border bg-card p-1.5 shadow-lift">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              AI Analysis Engine
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setEngine('Gemini 2.5 Flash')}>
              <Sparkles className="size-3.5" /> Gemini 2.5 Flash (Vision)
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setEngine('OpenRouter')}>
              <Globe className="size-3.5" /> OpenRouter (Fallback)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <button
          type="button"
          onClick={() => emitShell('agent')}
          title="Toggle Probe Browser (⌘J)"
          className="flex size-8 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
        >
          <Monitor className="size-3.5" />
        </button>
      </div>

      {/* Centered Hero + r2-style Keyboard-Lettered Starting Point Card */}
      <section className="mx-auto max-w-2xl space-y-6 py-4">
        <div className="text-center space-y-2.5">
          <LogoMark size={40} className="mx-auto text-foreground/85" />
          <h1 className="text-2xl font-medium tracking-[-0.03em] sm:text-4xl">
            Good to see you. What&apos;s next?
          </h1>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Paste a URL below or press <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[11px]">A</kbd>–<kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[11px]">F</kbd> to start a pre-flight check.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold">Pick a starting point</h2>
            <p className="text-xs text-muted-foreground">
              Probe configures Safe Mode automatically — or type any address below.
            </p>
          </div>
          <ul className="divide-y divide-border/70">
            {STARTING_POINTS.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="group flex items-center gap-3 px-5 py-2.5 text-sm transition-colors hover:bg-surface"
                >
                  <item.icon className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                  <span className="flex-1 truncate text-foreground">{item.label}</span>
                  <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground group-hover:border-foreground/30 group-hover:text-foreground">
                    {item.key}
                  </kbd>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <MissionComposer size="lg" suggestions={data.projects.slice(0, 3).map((p) => p.url)} />
      </section>

      {/* Live Neon Runs (Real Persisted Data) */}
      {liveRuns.length > 0 ? (
        <Panel className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className="size-1.5 rounded-full bg-success" />
              Live Neon PostgreSQL Runs
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">{liveRuns.length} recent</span>
          </div>
          <ul className="divide-y divide-border">
            {liveRuns.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/app/reports/${encodeURIComponent(r.id)}`}
                  className="flex items-center justify-between gap-4 px-5 py-3 text-sm transition-colors hover:bg-surface"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{stripScheme(r.targetUrl)}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {r.id} · {formatDateTime(r.startedAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <StatusBadge status={r.status === 'cancelled' ? 'failed' : r.status === 'completed' ? 'completed' : 'running'} />
                    {r.overallScore !== null ? <ScoreText score={r.overallScore} className="text-base" /> : null}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <div className="flex items-center gap-3 pt-2">
        <h2 className="text-sm font-semibold">Workspace at a glance</h2>
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Panel key={s.label} className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-muted-foreground">
              <span className="text-xs font-medium sm:text-sm">{s.label}</span>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                <s.icon className="size-4" />
              </span>
            </div>
            <p className="tabular mt-3 text-3xl font-semibold tracking-tight">
              {/^\d+$/.test(s.value) ? <CountUp value={Number(s.value)} /> : s.value}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{s.hint}</p>
          </Panel>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="p-5 lg:col-span-2">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold">Quality score over time</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Weekly average across projects</p>
            </div>
            <span className="text-xs text-muted-foreground">Last 8 weeks</span>
          </div>
          <ChartContainer config={chartConfig} className="mt-4 h-56 w-full">
            <AreaChart data={data.scoreTrend} margin={{ left: -18, right: 8, top: 8 }}>
              <defs>
                <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-score)" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="var(--color-score)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis domain={[40, 100]} tickLine={false} axisLine={false} tickCount={4} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" />} />
              <Area dataKey="score" type="monotone" stroke="var(--color-score)" strokeWidth={2} fill="url(#scoreFill)" isAnimationActive={false} />
            </AreaChart>
          </ChartContainer>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-sm font-semibold">Issues by severity</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">All scans combined</p>
          <div className="mt-5 flex h-2 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {SEVERITIES.map((sev) =>
              data.severityTotals[sev] > 0 && totalIssues > 0 ? (
                <span key={sev} className={cn('h-full', SEV_DOT[sev])} style={{ width: `${(data.severityTotals[sev] / totalIssues) * 100}%` }} />
              ) : null
            )}
          </div>
          <ul className="mt-5 space-y-3">
            {SEVERITIES.map((sev) => (
              <li key={sev} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  <span className={cn('size-2 rounded-full', SEV_DOT[sev])} />
                  {SEVERITY_LABEL[sev]}
                </span>
                <span className="tabular font-medium">{data.severityTotals[sev]}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Panel className="lg:col-span-3">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold">Sample scan activity</h2>
            <Button asChild variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground">
              <Link href="/app/history">View all <ArrowRight /></Link>
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {data.recentScans.map((scan) => {
              const row = (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 transition-colors group-hover:bg-surface">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{stripScheme(scan.url)}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {formatDateTime(scan.startedAt)}
                      {scan.status !== 'failed' ? ` · ${scan.issueCount} issues` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="hidden sm:block"><StatusBadge status={scan.status} /></span>
                    <span className="w-16 text-right">
                      {scan.status === 'failed' ? <span className="text-xs text-muted-foreground">No score</span> : <ScoreText score={scan.score} className="text-base" />}
                    </span>
                  </div>
                </div>
              );
              return (
                <li key={scan.id} className="group">
                  {scan.status === 'failed' ? row : (
                    <Link href={`/app/reports/${scan.id}`} className="block focus-visible:outline-hidden">{row}</Link>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold">Project health</h2>
            <Button asChild variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground">
              <Link href="/app/projects">All projects <ArrowRight /></Link>
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {data.projects.map((p) => (
              <li key={p.id} className="px-5 py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{p.issueCount} open issues · {scoreLabel(p.score)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Sparkline values={p.trend} className="hidden sm:block" />
                    <ScoreText score={p.score} className="w-8 text-right text-base" />
                  </div>
                </div>
                <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-muted">
                  <div className={cn('h-full rounded-full', TONE_BG[scoreTone(p.score)])} style={{ width: `${p.score ?? 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
