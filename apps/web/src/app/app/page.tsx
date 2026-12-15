'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowRight, Bug, FolderKanban, Gauge } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';

import { Aurora, CountUp, Starfield, Words, trackPointer } from '@/components/probe/fx';
import { LogoMark } from '@/components/probe/logo';
import { Panel, ScoreText, SEV_DOT, Sparkline, StatusBadge, TONE_BG } from '@/components/probe/primitives';
import { MissionComposer } from '@/components/probe/workbench/mission-composer';
import { Button } from '@/components/ui/button';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { SEVERITIES, SEVERITY_LABEL } from '@/lib/probe/constants';
import { formatDateTime, scoreLabel, scoreTone, stripScheme } from '@/lib/probe/format';
import { overviewQuery } from '@/lib/probe/queries';
import { cn } from '@/lib/utils';

const chartConfig = {
  score: { label: 'Quality score', color: 'var(--chart-1)' },
} satisfies ChartConfig;

export default function OverviewPage() {
  const { data } = useQuery(overviewQuery);
  if (!data) {
    return <div className="py-20 text-center text-sm text-muted-foreground">Loading workspace…</div>;
  }

  const totalIssues = SEVERITIES.reduce((sum, sev) => sum + data.severityTotals[sev], 0);
  const stats = [
    { label: 'Total scans', value: String(data.totalScans), hint: 'Across all projects', icon: Activity },
    { label: 'Issues discovered', value: String(data.issuesDiscovered), hint: `${data.severityTotals.critical} critical across scans`, icon: Bug },
    { label: 'Average quality score', value: data.averageScore === null ? '—' : String(data.averageScore), hint: data.averageScore === null ? 'No scored scans yet' : `${scoreLabel(data.averageScore)} · latest scan per project`, icon: Gauge },
    { label: 'Projects monitored', value: String(data.projectsMonitored), hint: 'With at least one scan', icon: FolderKanban },
  ];

  return (
    <div className="space-y-6">
      <section onPointerMove={trackPointer} className="relative -mx-4 -mt-6 flex min-h-[calc(100dvh-14rem)] flex-col overflow-hidden px-4 pb-6 pt-10 text-center sm:-mx-6 sm:-mt-8 sm:px-8 sm:pb-8">
        <Aurora className="opacity-40 mask-[radial-gradient(ellipse_75%_70%_at_50%_45%,black,transparent)]" />
        <Starfield className="mask-[radial-gradient(ellipse_80%_75%_at_50%_60%,black,transparent)]" />
        <div className="relative flex flex-1 flex-col items-center justify-center">
          <div className="relative animate-float">
            <span className="absolute -inset-6 rounded-full bg-brand opacity-30 blur-2xl" aria-hidden="true" />
            <LogoMark size={48} className="relative text-foreground" />
          </div>
          <h1 className="mt-6 text-2xl font-medium tracking-tight text-balance sm:text-4xl">
            <Words text="Good to see you." step={60} />{' '}
            <span className="word-in text-gradient" style={{ animationDelay: '240ms' }}>
              What&apos;s next?
            </span>
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
            Give Probe a site address. It opens every page, records what breaks and hands back a report with fixes.
          </p>
        </div>
        <MissionComposer size="lg" suggestions={data.projects.slice(0, 3).map((p) => p.url)} className="relative mx-auto mt-8 w-full max-w-2xl" />
      </section>

      <div className="flex items-center gap-3 pt-2">
        <h2 className="text-sm font-semibold">Workspace at a glance</h2>
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Panel key={s.label} className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-muted-foreground">
              <span className="text-xs font-medium sm:text-sm">{s.label}</span>
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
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
                  <stop offset="0%" stopColor="var(--color-score)" stopOpacity={0.22} />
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
            <h2 className="text-sm font-semibold">Recent scan activity</h2>
            <Button asChild variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground">
              <Link href="/app/history">View all <ArrowRight /></Link>
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {data.recentScans.map((scan) => {
              const row = (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 transition-colors group-hover:bg-muted/50">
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
                    <Link href={`/app/reports/${scan.id}`} className="block focus-visible:outline-hidden focus-visible:bg-muted/50">{row}</Link>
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
                    <p className="truncate text-xs text-muted-foreground">{scoreLabel(p.score)} · {p.issueCount} open issues</p>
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
