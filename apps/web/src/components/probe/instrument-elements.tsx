'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Command as CommandIcon,
  Cpu,
  Eye,
  FileCode2,
  FormInput,
  GitBranch,
  Globe,
  Keyboard,
  LayoutTemplate,
  MousePointerClick,
  SearchCheck,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';

import { trackPointer } from '@/components/probe/fx';
import { ScoreRing, SeverityBadge, Sparkline } from '@/components/probe/primitives';
import { stripScheme, formatDateTime } from '@/lib/probe/format';
import {
  computeWorkspaceUsage,
  getPlanSpec,
  useSelectedPlan,
} from '@/lib/probe/plans';
import type { RecentFindingItem } from '@/lib/probe/queries';
import type {
  WorkspaceHealth,
  WorkspaceProject,
  WorkspaceRun,
} from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

export const SWARM_AGENTS = [
  {
    id: 'explorer',
    index: '01',
    name: 'Explorer',
    role: 'BFS crawl & links',
    color: '#4E5BFF',
    icon: Globe,
  },
  {
    id: 'errors',
    index: '02',
    name: 'Errors',
    role: 'Console & HTTP',
    color: '#84CC16',
    icon: Zap,
  },
  {
    id: 'layout',
    index: '03',
    name: 'Layout',
    role: '3 viewports & blur',
    color: '#F59E0B',
    icon: LayoutTemplate,
  },
  {
    id: 'forms',
    index: '04',
    name: 'Forms',
    role: 'Auth & validation',
    color: '#06B6D4',
    icon: FormInput,
  },
  {
    id: 'a11y',
    index: '05',
    name: 'A11y',
    role: 'Contrast & ARIA',
    color: '#F43F5E',
    icon: Eye,
  },
  {
    id: 'clicker',
    index: '06',
    name: 'Clicker',
    role: 'Dead CTA sweeps',
    color: '#A855F7',
    icon: MousePointerClick,
  },
] as const;

function gradeFromScore(score: number | null): string {
  if (score === null) return '—';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

function gradeTone(score: number | null): string {
  if (score === null) return 'border-border bg-secondary text-muted-foreground';
  if (score >= 85) return 'border-success/30 bg-success/10 text-success';
  if (score >= 60) return 'border-warning/30 bg-warning/10 text-warning';
  return 'border-destructive/30 bg-destructive/10 text-destructive';
}

function formatDurationCompact(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

function modeLabel(mode: string): string {
  if (mode === 'safe_cloud') return 'Cloud';
  if (mode === 'local_cli') return 'CLI';
  if (mode === 'local_stress') return 'Stress';
  return mode.replace('_', ' ');
}

export function SwarmRosterRail() {
  return (
    <section aria-label="6-Agent specialist swarm roster" className="w-full space-y-2">
      <div className="flex items-center justify-between px-0.5">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Specialist Swarm · 6 Isolated Contexts
        </p>
        <Link
          href="/app/agents"
          className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          Configure bots <ArrowUpRight className="size-3" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {SWARM_AGENTS.map((bot) => {
          const Icon = bot.icon;
          return (
            <Link
              key={bot.id}
              href="/app/agents"
              onPointerMove={trackPointer}
              className="probe-spotlight group flex flex-col justify-between rounded-xl border border-border bg-card/90 px-3 py-2.5 transition-all duration-150 hover:border-foreground/25 hover:bg-card shadow-soft"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex size-6 items-center justify-center rounded-md border border-border/80 bg-secondary/70"
                  style={{ color: bot.color }}
                >
                  <Icon className="size-3.5" />
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[9.5px] text-muted-foreground">
                  <span
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: bot.color }}
                  />
                  {bot.index}
                </span>
              </div>
              <div className="mt-2">
                <p className="text-[12px] font-semibold text-foreground leading-tight group-hover:text-primary transition-colors">
                  {bot.name}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">
                  {bot.role}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function TelemetryDeck({
  runs,
  projects,
  findings,
  health,
}: {
  runs: WorkspaceRun[];
  projects: WorkspaceProject[];
  findings: RecentFindingItem[];
  health: WorkspaceHealth | null;
}) {
  const [planTier] = useSelectedPlan();
  const plan = useMemo(() => getPlanSpec(planTier), [planTier]);
  const usage = useMemo(
    () => computeWorkspaceUsage(runs, health, plan),
    [runs, health, plan]
  );

  const completedRuns = useMemo(() => runs.filter((r) => r.status === 'completed'), [runs]);
  const scoredRuns = useMemo(
    () =>
      completedRuns.filter(
        (r): r is WorkspaceRun & { overallScore: number } => r.overallScore !== null
      ),
    [completedRuns]
  );

  // Chronological oldest -> newest for the sparkline
  const trendValues = useMemo(
    () =>
      scoredRuns
        .slice(0, 10)
        .reverse()
        .map((r) => r.overallScore),
    [scoredRuns]
  );

  const avgScore = useMemo(() => {
    if (scoredRuns.length === 0) return null;
    return Math.round(scoredRuns.reduce((s, r) => s + r.overallScore, 0) / scoredRuns.length);
  }, [scoredRuns]);

  const sevCounts = useMemo(() => {
    const c = { critical: 0, warning: 0, polish: 0 };
    for (const f of findings) {
      const sev = f.issue.severity;
      if (sev === 'critical') c.critical += 1;
      else if (sev === 'warning') c.warning += 1;
      else c.polish += 1;
    }
    return c;
  }, [findings]);

  const cloudSharePct = useMemo(() => {
    if (completedRuns.length === 0) return 0;
    const cloud = completedRuns.filter((r) => r.executionMode === 'safe_cloud').length;
    return Math.round((cloud / completedRuns.length) * 100);
  }, [completedRuns]);

  const aiLabel =
    health?.ai.primaryProvider === 'nvidia'
      ? 'NVIDIA NIM'
      : health?.ai.primaryProvider === 'openrouter'
        ? 'OpenRouter'
        : 'BYOK / Static';

  return (
    <section aria-label="Workspace telemetry" className="w-full grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {/* Tile 1: Avg Quality Score + Mini Ring + Sparkline */}
      <Link
        href="/app/history"
        onPointerMove={trackPointer}
        className="probe-spotlight group flex flex-col justify-between rounded-xl border border-border bg-card/90 p-3.5 shadow-soft transition-all hover:border-foreground/25 hover:bg-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Avg Score
          </span>
          <span
            className={cn(
              'rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold',
              gradeTone(avgScore)
            )}
          >
            Grade {gradeFromScore(avgScore)}
          </span>
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ScoreRing score={avgScore} size={42} stroke={4} />
            <div>
              <p className="font-mono text-[11px] font-medium text-foreground">
                {scoredRuns.length} scored
              </p>
              <p className="mt-0.5 font-mono text-[9.5px] text-muted-foreground">
                of {completedRuns.length} audits
              </p>
            </div>
          </div>
          {trendValues.length >= 2 && (
            <Sparkline values={trendValues} className="w-16 h-6 shrink-0" />
          )}
        </div>
      </Link>

      {/* Tile 2: Open Findings + Severity Distribution Bar */}
      <Link
        href="/app/fixes"
        onPointerMove={trackPointer}
        className="probe-spotlight group flex flex-col justify-between rounded-xl border border-border bg-card/90 p-3.5 shadow-soft transition-all hover:border-foreground/25 hover:bg-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Findings
          </span>
          <ArrowRight className="size-3 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </div>
        <div className="mt-2.5 space-y-2">
          <div className="flex items-baseline gap-2">
            <p className="tabular text-[22px] font-semibold leading-none tracking-tight text-foreground">
              {findings.length}
            </p>
            <span className="font-mono text-[10px] text-muted-foreground">
              {sevCounts.critical > 0
                ? `${sevCounts.critical} critical`
                : sevCounts.warning > 0
                  ? `${sevCounts.warning} warning`
                  : 'open in feed'}
            </span>
          </div>
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            {findings.length > 0 ? (
              <>
                <div
                  className="bg-destructive transition-all"
                  style={{ width: `${(sevCounts.critical / findings.length) * 100}%` }}
                />
                <div
                  className="bg-warning transition-all"
                  style={{ width: `${(sevCounts.warning / findings.length) * 100}%` }}
                />
                <div
                  className="bg-primary/70 transition-all"
                  style={{ width: `${(sevCounts.polish / findings.length) * 100}%` }}
                />
              </>
            ) : null}
          </div>
          <div className="flex items-center gap-2.5 font-mono text-[9.5px] text-muted-foreground tabular">
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-destructive" />
              {sevCounts.critical} crit
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-warning" />
              {sevCounts.warning} warn
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-primary/70" />
              {sevCounts.polish} polish
            </span>
          </div>
        </div>
      </Link>

      {/* Tile 3: Tracked Sites & Compute */}
      <Link
        href="/app/projects"
        onPointerMove={trackPointer}
        className="probe-spotlight group flex flex-col justify-between rounded-xl border border-border bg-card/90 p-3.5 shadow-soft transition-all hover:border-foreground/25 hover:bg-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Coverage
          </span>
          <span className="font-mono text-[9.5px] text-muted-foreground tabular">
            {usage.totalComputeSec > 0 ? formatDurationCompact(usage.totalComputeSec) : 'ready'}
          </span>
        </div>
        <div className="mt-2.5 space-y-2">
          <div className="flex items-baseline gap-2">
            <p className="tabular text-[22px] font-semibold leading-none tracking-tight text-foreground">
              {projects.length}
            </p>
            <span className="font-mono text-[10px] text-muted-foreground">
              sites · {completedRuns.length} runs
            </span>
          </div>
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            {completedRuns.length > 0 && (
              <>
                <div
                  className="bg-primary transition-all"
                  style={{ width: `${cloudSharePct}%` }}
                />
                <div
                  className="bg-warning transition-all"
                  style={{ width: `${100 - cloudSharePct}%` }}
                />
              </>
            )}
          </div>
          <p className="font-mono text-[9.5px] text-muted-foreground tabular">
            {completedRuns.length > 0
              ? `${cloudSharePct}% cloud · ${100 - cloudSharePct}% local/CLI`
              : 'Launch first audit to track'}
          </p>
        </div>
      </Link>

      {/* Tile 4: Active Plan & AI Engine */}
      <Link
        href="/app/billing"
        onPointerMove={trackPointer}
        className="probe-spotlight group flex flex-col justify-between rounded-xl border border-border bg-card/90 p-3.5 shadow-soft transition-all hover:border-foreground/25 hover:bg-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {plan.name} Quota
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-border bg-secondary/70 px-1.5 py-0.5 font-mono text-[9.5px] text-foreground">
            <Cpu className="size-2.5 text-primary" />
            {aiLabel}
          </span>
        </div>
        <div className="mt-2.5 space-y-2">
          <div className="flex items-baseline gap-2">
            <p className="tabular text-[22px] font-semibold leading-none tracking-tight text-foreground">
              {usage.highestPct}%
            </p>
            <span className="font-mono text-[10px] text-muted-foreground">
              resets {usage.resetDateLabel}
            </span>
          </div>
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className={cn(
                'transition-all',
                usage.highestPct >= 90
                  ? 'bg-destructive'
                  : usage.highestPct >= 70
                    ? 'bg-warning'
                    : 'bg-success'
              )}
              style={{ width: `${Math.max(usage.highestPct, 4)}%` }}
            />
          </div>
          <p className="font-mono text-[9.5px] text-muted-foreground tabular">
            {usage.cloudRuns30d}/{plan.limits.cloudRunsPerMonth} cloud ·{' '}
            {usage.cliRuns30d}/
            {plan.limits.cliRunsPerMonth === 'unlimited' ? '∞' : plan.limits.cliRunsPerMonth} CLI
          </p>
        </div>
      </Link>
    </section>
  );
}

export function ScorecardsAndFindingsGrid({
  runs,
  findings,
}: {
  runs: WorkspaceRun[];
  findings: RecentFindingItem[];
}) {
  const latestRuns = useMemo(
    () => runs.filter((r) => r.status === 'completed').slice(0, 4),
    [runs]
  );
  const topFindings = useMemo(() => findings.slice(0, 4), [findings]);

  if (latestRuns.length === 0 && topFindings.length === 0) return null;

  return (
    <section
      aria-label="Latest scorecards and findings"
      className="w-full grid gap-3 lg:grid-cols-2"
    >
      {/* Left: Latest Scorecards with Mini Score Rings */}
      <div className="rounded-xl border border-border bg-card/90 shadow-soft overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-2.5">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Latest Scorecards
          </p>
          <Link
            href="/app/history"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            All reports <ArrowUpRight className="size-3" />
          </Link>
        </div>

        {latestRuns.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px] text-muted-foreground">
            No completed scans yet. Aim a URL above to generate your first scorecard.
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {latestRuns.map((run) => (
              <Link
                key={run.id}
                href={`/app/reports/${encodeURIComponent(run.id)}`}
                className="group flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-secondary/50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ScoreRing score={run.overallScore} size={34} stroke={3.5} />
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[12px] font-medium text-foreground group-hover:text-primary transition-colors">
                      {stripScheme(run.targetUrl).replace(/\/$/, '')}
                    </p>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                      {formatDateTime(run.startedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-md border border-border bg-secondary/70 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-muted-foreground">
                    {modeLabel(run.executionMode)}
                  </span>
                  <ArrowUpRight className="size-3.5 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 group-hover:text-primary" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Right: Live Findings Feed */}
      <div className="rounded-xl border border-border bg-card/90 shadow-soft overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-2.5">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Findings Feed
          </p>
          <Link
            href="/app/fixes"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Fixes inbox <ArrowUpRight className="size-3" />
          </Link>
        </div>

        {topFindings.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px] text-muted-foreground flex flex-col items-center gap-1.5">
            <ShieldCheck className="size-4 text-success" />
            <span>Zero open findings captured yet.</span>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {topFindings.map((item) => (
              <Link
                key={`${item.runId}-${item.issue.id}`}
                href={`/app/reports/${encodeURIComponent(item.runId)}`}
                className="group flex items-start justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-secondary/50"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <SeverityBadge
                      severity={
                        item.issue.severity === 'critical'
                          ? 'critical'
                          : item.issue.severity === 'warning'
                            ? 'medium'
                            : 'low'
                      }
                      className="px-1.5 py-0 text-[10px]"
                    />
                    <p className="truncate text-[12px] font-medium text-foreground group-hover:text-primary transition-colors">
                      {item.issue.title}
                    </p>
                  </div>
                  <p className="truncate font-mono text-[10px] text-muted-foreground">
                    {stripScheme(item.targetUrl).replace(/\/$/, '')} · {item.issue.category}
                  </p>
                </div>
                <ArrowRight className="mt-1 size-3.5 shrink-0 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100 group-hover:text-primary" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function ShortcutDock({
  isDesktop,
  onOpenPalette,
}: {
  isDesktop: boolean;
  onOpenPalette: () => void;
}) {
  return (
    <div className="w-full flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/75 bg-card/75 px-3.5 py-2 text-[11px] text-muted-foreground">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenPalette}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-secondary/70 px-2 py-0.5 font-mono text-[10px] font-medium text-foreground hover:border-foreground/30 hover:bg-secondary transition-colors"
        >
          <CommandIcon className="size-3" />
          <span>Ctrl+K</span>
          <span className="text-muted-foreground font-sans">Command</span>
        </button>

        <span className="hidden sm:inline-flex items-center gap-1">
          <kbd className="rounded border border-border bg-secondary/70 px-1.5 py-0.5 font-mono text-[9.5px] text-foreground">
            Ctrl+1/2
          </kbd>
          <span>Mode</span>
        </span>

        <span className="hidden md:inline-flex items-center gap-1">
          <kbd className="rounded border border-border bg-secondary/70 px-1.5 py-0.5 font-mono text-[9.5px] text-foreground">
            Ctrl+B
          </kbd>
          <span>Sidebar</span>
        </span>

        {isDesktop && (
          <span className="hidden lg:inline-flex items-center gap-1">
            <kbd className="rounded border border-border bg-secondary/70 px-1.5 py-0.5 font-mono text-[9.5px] text-foreground">
              Ctrl+Shift+P
            </kbd>
            <span>Summon Probe</span>
          </span>
        )}
      </div>

      <div className="inline-flex items-center gap-1.5 font-mono text-[10px]">
        <Keyboard className="size-3" />
        <span>Zero-code browser sync active</span>
      </div>
    </div>
  );
}

const QUICK_CODE_PRESETS = [
  {
    label: 'Audit this repo',
    tab: 'computer' as const,
    value: '.',
    icon: Terminal,
  },
  {
    label: 'apps/web/src',
    tab: 'computer' as const,
    value: 'apps/web/src',
    icon: FileCode2,
  },
  {
    label: 'bhavinash64-cpu/PROBE',
    tab: 'github' as const,
    value: 'https://github.com/bhavinash64-cpu/PROBE',
    icon: GitBranch,
  },
];

const AST_RULE_TAGS = [
  'Secrets & PEMs',
  'JWT / SQLi / CORS',
  'Circular Imports',
  'React Hook Safety',
  'SSR Leaks',
  'Unified .patch',
];

export function CodeReviewQuickBar({
  onSelectPreset,
}: {
  onSelectPreset: (tab: 'computer' | 'github', value: string) => void;
}) {
  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mr-1">
          Quick fill:
        </span>
        {QUICK_CODE_PRESETS.map((preset) => {
          const Icon = preset.icon;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => onSelectPreset(preset.tab, preset.value)}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-card/90 px-2.5 font-mono text-[11px] text-foreground/85 hover:border-primary/40 hover:bg-secondary/70 transition-colors"
            >
              <Icon className="size-3 text-muted-foreground" />
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5 font-mono text-[10px] text-muted-foreground">
        <SearchCheck className="size-3 text-primary mr-0.5" />
        {AST_RULE_TAGS.map((tag) => (
          <span
            key={tag}
            className="rounded-md border border-border/70 bg-secondary/45 px-2 py-0.5"
          >
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}
