'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  FileCode2,
  Gauge,
  HardDrive,
  KeyRound,
  Keyboard,
  LayoutGrid,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { ByokProviderPanel } from '@/components/probe/byok-panel';
import { trackPointer } from '@/components/probe/fx';
import { ProbeMark } from '@/components/probe/logo';
import { WorkspaceSyncPanel } from '@/components/probe/sync-panel';
import { useTheme, type Theme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import '@/lib/probe/desktop-bridge';
import { useAgentsConfig } from '@/lib/probe/engine-config';
import {
  computeWorkspaceUsage,
  getPlanSpec,
  useSelectedPlan,
} from '@/lib/probe/plans';
import { DEFAULT_PREFERENCES, usePreferences } from '@/lib/probe/preferences';
import {
  useWorkspaceHealth,
  useWorkspaceProjects,
  useWorkspaceRuns,
} from '@/lib/probe/queries';
import { clearOperatorSession, useOperatorSession } from '@/lib/probe/session';
import { cn } from '@/lib/utils';

type TabId =
  | 'overview'
  | 'ai'
  | 'agents'
  | 'codereview'
  | 'appearance'
  | 'privacy'
  | 'sync'
  | 'billing'
  | 'shortcuts'
  | 'account';

const TABS: Array<{ id: TabId; label: string; icon: typeof LayoutGrid; match?: string[] }> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid, match: ['workspace', 'features', 'export'] },
  { id: 'ai', label: 'AI Engines', icon: Sparkles },
  { id: 'agents', label: 'Agents & Timers', icon: Bot },
  { id: 'codereview', label: 'Code Review', icon: FileCode2 },
  { id: 'appearance', label: 'Appearance', icon: Sun },
  { id: 'privacy', label: 'Privacy & Storage', icon: ShieldCheck, match: ['storage'] },
  { id: 'sync', label: 'Sync & CLI', icon: Monitor, match: ['devices'] },
  { id: 'billing', label: 'Plan & Usage', icon: CreditCard, match: ['spending'] },
  { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
  { id: 'account', label: 'Account', icon: KeyRound },
];

const SHORTCUTS = [
  { group: 'Global Navigation', keys: 'Ctrl + K', label: 'Open Command Palette' },
  { group: 'Global Navigation', keys: 'Ctrl + 1', label: 'Switch to Live Scan (Target Bay)' },
  { group: 'Global Navigation', keys: 'Ctrl + 2', label: 'Switch to Code Review studio' },
  { group: 'Global Navigation', keys: 'Ctrl + B / [', label: 'Collapse or expand sidebar' },
  { group: 'Desktop (Probe.exe)', keys: 'Ctrl + Shift + P', label: 'Summon Probe globally in Windows' },
  { group: 'Code Review Triage', keys: 'J / K', label: 'Step next / previous finding' },
  { group: 'Code Review Triage', keys: 'C', label: 'Copy Fix Prompt for selected finding' },
  { group: 'Code Review Triage', keys: 'X', label: 'Toggle Mark Fixed & project score' },
];

interface StorageBreakdown {
  totalBytes: number;
  reviewHistory: number;
  drafts: number;
  configs: number;
  triage: number;
  other: number;
}

function measureLocalStorage(): StorageBreakdown {
  const b: StorageBreakdown = { totalBytes: 0, reviewHistory: 0, drafts: 0, configs: 0, triage: 0, other: 0 };
  if (typeof window === 'undefined') return b;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i) ?? '';
      const v = window.localStorage.getItem(k) ?? '';
      const size = (k.length + v.length) * 2;
      b.totalBytes += size;
      if (k.includes('code-review-history')) b.reviewHistory += size;
      else if (k.includes('draft')) b.drafts += size;
      else if (k.includes('agents-config') || k.includes('automations') || k.includes('pref') || k.includes('plan')) b.configs += size;
      else if (k.includes('triage')) b.triage += size;
      else b.other += size;
    }
  } catch {
    // ignore storage limits
  }
  return b;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveTab(raw: string | null): TabId {
  const v = (raw ?? 'overview').toLowerCase();
  const exact = TABS.find((t) => t.id === v);
  if (exact) return exact.id;
  const alias = TABS.find((t) => t.match?.includes(v));
  return alias?.id ?? 'overview';
}

function ConsoleCard({
  icon: Icon,
  badge,
  title,
  desc,
  action,
  children,
  className,
}: {
  icon: typeof LayoutGrid;
  badge?: string;
  title: string;
  desc?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      onPointerMove={trackPointer}
      className={cn(
        'probe-spotlight flex flex-col rounded-2xl border border-border-strong/75 bg-card shadow-soft overflow-hidden transition-colors hover:border-primary/40',
        className
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b border-border/75 bg-secondary/45 px-5 py-3.5">
        <div className="flex items-start gap-3 min-w-0">
          <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[14.5px] font-semibold text-foreground leading-tight">{title}</h2>
              {badge && (
                <span className="rounded bg-secondary border border-border px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-foreground/75">
                  {badge}
                </span>
              )}
            </div>
            {desc && <p className="mt-0.5 text-[11.5px] text-muted-foreground">{desc}</p>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="flex-1 p-5 space-y-4">{children}</div>
    </section>
  );
}

function SettingLine({
  title,
  desc,
  control,
}: {
  title: string;
  desc: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-foreground">{title}</p>
        <p className="text-[11.5px] text-muted-foreground leading-snug">{desc}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function SettingsConsoleInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, resolved, setTheme } = useTheme();
  const [prefs, setPrefs] = usePreferences();
  const [agentsConfig, setAgentsConfig] = useAgentsConfig();
  const [session] = useOperatorSession();
  const [selectedTier] = useSelectedPlan();

  const activeTab = resolveTab(searchParams?.get('tab') ?? null);
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  const [storageStats, setStorageStats] = useState<StorageBreakdown>({
    totalBytes: 0,
    reviewHistory: 0,
    drafts: 0,
    configs: 0,
    triage: 0,
    other: 0,
  });

  const { data: projects = [] } = useWorkspaceProjects();
  const { data: runs = [] } = useWorkspaceRuns();
  const { data: health = null, refetch: refetchHealth, isFetching: healthChecking } = useWorkspaceHealth();
  const isDesktop = typeof window !== 'undefined' && Boolean(window.probeDesktop?.isDesktop);
  const activePlan = getPlanSpec(selectedTier);
  const usage = useMemo(() => computeWorkspaceUsage(runs, health, activePlan), [runs, health, activePlan]);

  useEffect(() => {
    setStorageStats(measureLocalStorage());
  }, [activeTab]);

  const q = search.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);

  function selectTab(next: TabId) {
    router.replace(next === 'overview' ? '/app/settings' : `/app/settings?tab=${next}`);
  }

  function updatePref<K extends keyof typeof prefs>(key: K, value: (typeof prefs)[K], msg: string) {
    setPrefs({ [key]: value });
    toast.success(msg);
  }

  function resetAllPreferences() {
    setPrefs(DEFAULT_PREFERENCES);
    setTheme('light');
    toast.success('Restored Probe default preferences');
  }

  function clearByPrefix(match: (k: string) => boolean, label: string) {
    let removed = 0;
    try {
      const keys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && match(k)) keys.push(k);
      }
      for (const k of keys) {
        window.localStorage.removeItem(k);
        removed += 1;
      }
      window.dispatchEvent(new Event('probe-local-changed'));
    } catch {
      // ignore
    }
    setStorageStats(measureLocalStorage());
    toast.success(removed > 0 ? `Cleared ${removed} ${label} item(s)` : `No ${label} cache to clear`);
  }

  function handleSignOut() {
    clearOperatorSession();
    toast.success('Signed out of local workspace');
    router.replace('/auth');
  }

  function exportJson() {
    setExporting(true);
    try {
      const payload = JSON.stringify({ exportedAt: new Date().toISOString(), projects, runs }, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `probe-workspace-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(href);
      toast.success(`Exported ${runs.length} run(s) as JSON`);
    } finally {
      setExporting(false);
    }
  }

  function exportCsv() {
    setExporting(true);
    try {
      const header = ['id', 'targetUrl', 'executionMode', 'status', 'overallScore', 'startedAt'].join(',');
      const rows = runs.map((r) =>
        [r.id, `"${r.targetUrl.replace(/"/g, '""')}"`, r.executionMode, r.status, r.overallScore ?? '', r.startedAt].join(',')
      );
      const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `probe-runs-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(href);
      toast.success(`Exported ${runs.length} run(s) as CSV`);
    } finally {
      setExporting(false);
    }
  }

  const displayName = session?.name ?? 'Local Operator';
  const displayEmail = session?.email ?? 'local@probe.dev';
  const aiEngineLabel =
    health?.ai.primaryProvider === 'nvidia'
      ? 'NVIDIA NIM'
      : health?.ai.primaryProvider === 'openrouter'
        ? 'OpenRouter'
        : 'BYOK / Static';

  return (
    <div className="relative flex min-h-screen w-full flex-col bg-background text-foreground">
      {/* Subtle full-screen Probe drafting dot field */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-dots opacity-35 [mask-image:radial-gradient(ellipse_85%_65%_at_50%_0%,black_20%,transparent_100%)]"
      />

      {/* Full-Width Command Header (ZERO double sidebar!) */}
      <header className="sticky top-0 z-30 border-b border-border-strong/65 bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/app"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border-strong/75 bg-secondary/70 px-2.5 text-xs font-semibold text-foreground hover:border-primary/50 hover:text-primary transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span className="hidden sm:inline">Target Bay</span>
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <ProbeMark size={20} className="shrink-0 text-primary" />
              <span className="truncate text-[14.5px] font-bold tracking-tight text-foreground">
                Control Console
              </span>
              <span className="hidden md:inline-flex rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-primary">
                Settings
              </span>
            </div>
          </div>

          <div className="hidden md:flex h-9 w-full max-w-sm items-center gap-2 rounded-full border border-border-strong/75 bg-background px-3.5 text-xs focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter controls across entire console..."
              aria-label="Filter settings"
              className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="cursor-pointer font-mono text-[10px] text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden lg:inline-flex h-8 items-center gap-1.5 rounded-full border border-border-strong/70 bg-secondary/70 px-3 font-mono text-[10.5px] font-semibold text-foreground">
              <span className={cn('size-2 rounded-full', health?.database === 'connected' ? 'bg-success' : 'bg-warning')} />
              {health?.database === 'connected' ? 'Neon PG' : 'Local'}
            </span>
            <button
              type="button"
              onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle Light and True Black theme"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-secondary/70 px-2.5 text-xs font-semibold text-foreground hover:border-primary/50 transition-colors"
            >
              {resolved === 'dark' ? <Sun className="size-3.5 text-primary" /> : <Moon className="size-3.5 text-primary" />}
              <span className="hidden sm:inline">{resolved === 'dark' ? 'Light' : 'Black'}</span>
            </button>
            <Link
              href="/app"
              className="inline-flex h-8 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-95"
            >
              Done
            </Link>
          </div>
        </div>

        {/* Full-Width Horizontal Tab Navigation Strip */}
        <div className="border-t border-border/60 bg-card/70">
          <div
            role="tablist"
            aria-label="Settings sections"
            className="mx-auto flex w-full max-w-[1440px] items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-4 sm:px-6 lg:px-8 py-2"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectTab(tab.id)}
                  className={cn(
                    'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] transition-all',
                    active
                      ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                      : 'text-foreground/75 font-medium hover:bg-secondary hover:text-foreground'
                  )}
                >
                  <tab.icon className="size-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Spacious Full-Viewport Content Canvas */}
      <main className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Live 4-Metric System Status Strip (always crisp across Overview) */}
        {activeTab === 'overview' && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-border-strong/75 bg-card p-4 shadow-soft flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Database</p>
                  <p className="mt-1 text-[18px] font-bold text-foreground">
                    {health?.database === 'connected' ? 'Neon PG Live' : 'Local Only'}
                  </p>
                  <p className="font-mono text-[10.5px] text-muted-foreground">{projects.length} sites · {runs.length} runs</p>
                </div>
                <span className={cn('inline-flex size-10 items-center justify-center rounded-xl border', health?.database === 'connected' ? 'border-success/35 bg-success/12 text-success' : 'border-warning/35 bg-warning/12 text-warning')}>
                  <Database className="size-5" />
                </span>
              </div>

              <button
                type="button"
                onClick={() => selectTab('ai')}
                className="cursor-pointer rounded-2xl border border-border-strong/75 bg-card p-4 shadow-soft flex items-center justify-between gap-3 text-left hover:border-primary/50 transition-colors"
              >
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">AI Engine</p>
                  <p className="mt-1 text-[18px] font-bold text-foreground">{aiEngineLabel}</p>
                  <p className="font-mono text-[10.5px] text-primary">20+ BYOK providers →</p>
                </div>
                <span className="inline-flex size-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                  <Sparkles className="size-5" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => selectTab('agents')}
                className="cursor-pointer rounded-2xl border border-border-strong/75 bg-card p-4 shadow-soft flex items-center justify-between gap-3 text-left hover:border-primary/50 transition-colors"
              >
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Agent Budget</p>
                  <p className="mt-1 text-[18px] font-bold text-foreground tabular">
                    {agentsConfig.timeBudgetMinutes} min · {agentsConfig.executionTarget === 'local' ? 'Local' : 'Cloud'}
                  </p>
                  <p className="font-mono text-[10.5px] text-muted-foreground">6 specialist bots</p>
                </div>
                <span className="inline-flex size-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                  <Bot className="size-5" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => selectTab('privacy')}
                className="cursor-pointer rounded-2xl border border-border-strong/75 bg-card p-4 shadow-soft flex items-center justify-between gap-3 text-left hover:border-primary/50 transition-colors"
              >
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Local Cache</p>
                  <p className="mt-1 text-[18px] font-bold text-foreground tabular">
                    {formatBytes(storageStats.totalBytes)}
                  </p>
                  <p className="font-mono text-[10.5px] text-muted-foreground">{activePlan.name} plan · {usage.highestPct}% quota</p>
                </div>
                <span className="inline-flex size-10 items-center justify-center rounded-xl border border-border-strong/70 bg-secondary text-foreground">
                  <HardDrive className="size-5" />
                </span>
              </button>
            </div>

            {/* Full-Width 2/3-Column Control Matrix */}
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {matches('appearance theme dark light black system brand color') && (
                <ConsoleCard
                  icon={Sun}
                  badge="Brand"
                  title="Appearance"
                  desc="Switch daylight or True Black OLED obsidian."
                  action={
                    <button type="button" onClick={() => selectTab('appearance')} className="cursor-pointer font-mono text-[10.5px] font-semibold text-primary hover:underline">
                      Expand
                    </button>
                  }
                >
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { id: 'light', label: 'Light', icon: Sun },
                      { id: 'dark', label: 'Black', icon: Moon },
                      { id: 'system', label: 'System', icon: Monitor },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTheme(opt.id as Theme);
                          toast.success(`Theme switched to ${opt.label}`);
                        }}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border py-3 text-xs font-semibold transition-all',
                          theme === opt.id
                            ? 'border-primary bg-primary/12 text-primary shadow-sm'
                            : 'border-border-strong/65 bg-secondary/40 text-foreground/80 hover:border-foreground/30'
                        )}
                      >
                        <opt.icon className="size-4" />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-1 text-[11px] text-muted-foreground">
                    <span>Probe locked palette</span>
                    <span className="flex items-center gap-1.5">
                      <span className="size-3.5 rounded bg-primary border border-border" />
                      <span className="size-3.5 rounded bg-[#C9F26F] border border-border" />
                      <span className="size-3.5 rounded bg-[#000000] border border-border-strong" />
                    </span>
                  </div>
                </ConsoleCard>
              )}

              {matches('agents timer minutes soak local cloud security') && (
                <ConsoleCard
                  icon={Bot}
                  badge="Swarm"
                  title="Agents & Fixed Timers"
                  desc="Set default scan time budget and execution target."
                  action={
                    <Link href="/app/agents" className="inline-flex items-center gap-0.5 font-mono text-[10.5px] font-semibold text-primary hover:underline">
                      Control Room <ArrowUpRight className="size-3" />
                    </Link>
                  }
                >
                  <div className="space-y-3">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[2, 5, 10, 30].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setAgentsConfig({
                              ...agentsConfig,
                              timeBudgetMinutes: m,
                              defaultDepth: m >= 10 ? 'soak' : m <= 2 ? 'quick' : 'standard',
                            });
                            toast.success(`Default time budget set to ${m}m`);
                          }}
                          className={cn(
                            'cursor-pointer rounded-lg border py-1.5 font-mono text-xs font-bold transition-all',
                            agentsConfig.timeBudgetMinutes === m
                              ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                              : 'border-border-strong/65 bg-secondary/50 text-foreground/80 hover:border-foreground/30'
                          )}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                    <SettingLine
                      title="Passive security audit"
                      desc="Headers, weak CSP, cookies & secrets"
                      control={
                        <Switch
                          checked={agentsConfig.runSecurityAudit}
                          onCheckedChange={(v) => setAgentsConfig({ ...agentsConfig, runSecurityAudit: v })}
                        />
                      }
                    />
                  </div>
                </ConsoleCard>
              )}

              {matches('workspace ux toast alert roast diff hint patch') && (
                <ConsoleCard
                  icon={SlidersHorizontal}
                  badge="UX"
                  title="Workspace UX & Diffs"
                  desc="Control alerts, verdicts, and patch generation."
                >
                  <div className="divide-y divide-border/60">
                    <SettingLine
                      title="Live bug toasts"
                      desc="Alerts on crash or dead CTA"
                      control={
                        <Switch
                          checked={prefs.liveBugToasts}
                          onCheckedChange={(v) => updatePref('liveBugToasts', v, 'Updated live bug toasts')}
                        />
                      }
                    />
                    <SettingLine
                      title="Unified .patch diffs"
                      desc="Attach deterministic AST patches"
                      control={
                        <Switch
                          checked={prefs.includeUnifiedDiffs}
                          onCheckedChange={(v) => updatePref('includeUnifiedDiffs', v, 'Updated patch diffs')}
                        />
                      }
                    />
                    <SettingLine
                      title="Verdict roast headline"
                      desc="Risk summary above findings"
                      control={
                        <Switch
                          checked={prefs.autoExpandRoast}
                          onCheckedChange={(v) => updatePref('autoExpandRoast', v, 'Updated verdict summary')}
                        />
                      }
                    />
                  </div>
                </ConsoleCard>
              )}

              {matches('privacy safety safe mode ssrf redact secret screenshot') && (
                <ConsoleCard
                  icon={ShieldCheck}
                  badge="Guard"
                  title="Privacy & Safe Mode"
                  desc="Block mutations and redact secrets automatically."
                >
                  <div className="divide-y divide-border/60">
                    <SettingLine
                      title="Strict Safe Mode"
                      desc="Blocks DELETE/PUT, auth & private IPs"
                      control={
                        <Switch
                          checked={prefs.strictSafeMode}
                          onCheckedChange={(v) => updatePref('strictSafeMode', v, 'Updated Safe Mode')}
                        />
                      }
                    />
                    <SettingLine
                      title="Secret redaction"
                      desc="Skips .env* and masks API keys"
                      control={
                        <Switch
                          checked={prefs.redactSecrets}
                          onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')}
                        />
                      }
                    />
                    <SettingLine
                      title="30-day screenshots"
                      desc="Auto-purges expired artifacts"
                      control={
                        <Switch
                          checked={prefs.storeScreenshots}
                          onCheckedChange={(v) => updatePref('storeScreenshots', v, 'Updated screenshot TTL')}
                        />
                      }
                    />
                  </div>
                </ConsoleCard>
              )}

              {matches('ai engines nvidia openrouter byok key model') && (
                <ConsoleCard
                  icon={Sparkles}
                  badge="AI"
                  title="AI Routing & BYOK"
                  desc="Switch NVIDIA NIM, OpenRouter, or your own API key."
                  action={
                    <button type="button" onClick={() => selectTab('ai')} className="cursor-pointer font-mono text-[10.5px] font-semibold text-primary hover:underline">
                      Manage keys
                    </button>
                  }
                >
                  <div className="space-y-3">
                    <select
                      value={prefs.preferredAiProvider}
                      onChange={(e) =>
                        updatePref('preferredAiProvider', e.target.value as 'auto' | 'openrouter' | 'nvidia', 'Saved AI routing')
                      }
                      aria-label="Preferred AI provider"
                      className="h-9 w-full rounded-lg border border-border-strong/75 bg-background px-3 text-xs font-medium text-foreground"
                    >
                      <option value="auto">Auto (NVIDIA NIM → OpenRouter)</option>
                      <option value="nvidia">NVIDIA NIM Vision</option>
                      <option value="openrouter">OpenRouter Vision</option>
                    </select>
                    <SettingLine
                      title="AI visual critic by default"
                      desc="Requires screenshot evidence & ≥75% confidence"
                      control={
                        <Switch
                          checked={prefs.aiSuggestions}
                          onCheckedChange={(v) => updatePref('aiSuggestions', v, 'Updated AI critic default')}
                        />
                      }
                    />
                  </div>
                </ConsoleCard>
              )}

              {matches('storage cache export json csv backup clear reset') && (
                <ConsoleCard
                  icon={Download}
                  badge="Data"
                  title="Export, Cache & Reset"
                  desc="Portable backups and clean local defaults."
                  action={
                    <button type="button" onClick={() => selectTab('privacy')} className="cursor-pointer font-mono text-[10.5px] font-semibold text-primary hover:underline">
                      Inspect cache
                    </button>
                  }
                >
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" onClick={exportJson} disabled={exporting} className="h-8 flex-1 rounded-lg bg-primary text-xs font-semibold text-primary-foreground hover:opacity-95">
                      <Download className="size-3.5" /> JSON
                    </Button>
                    <Button type="button" variant="outline" onClick={exportCsv} disabled={exporting} className="h-8 flex-1 rounded-lg text-xs font-semibold">
                      <Download className="size-3.5" /> CSV
                    </Button>
                    <Button type="button" variant="outline" onClick={resetAllPreferences} className="h-8 rounded-lg text-xs font-semibold">
                      <RotateCcw className="size-3.5" /> Reset
                    </Button>
                  </div>
                  <p className="font-mono text-[10.5px] text-muted-foreground tabular">
                    {formatBytes(storageStats.totalBytes)} local cache · {runs.length} runs backed up in Neon PG
                  </p>
                </ConsoleCard>
              )}
            </div>
          </>
        )}

        {/* AI ENGINES — Full Width Studio */}
        {activeTab === 'ai' && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="rounded-2xl border border-border-strong/75 bg-card p-6 shadow-soft">
              <ByokProviderPanel />
            </div>
            <ConsoleCard
              icon={Sparkles}
              badge="Hosted"
              title="Hosted Demo Routing"
              desc="Capped demo fallback keys when no personal BYOK key is active."
              action={
                <button
                  type="button"
                  onClick={() => {
                    void refetchHealth();
                    toast.success('Refreshed provider readiness');
                  }}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/70 bg-card px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary"
                >
                  <RefreshCw className={cn('size-3', healthChecking && 'animate-spin')} /> Re-check
                </button>
              }
            >
              <div className="divide-y divide-border/70">
                <SettingLine
                  title="NVIDIA NIM Vision"
                  desc="integrate.api.nvidia.com (NVIDIA_API_KEY)"
                  control={<span className={cn('rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold', health?.ai.nvidiaConfigured ? 'bg-success/12 text-success' : 'bg-secondary text-muted-foreground')}>{health?.ai.nvidiaConfigured ? 'Ready' : 'Not set'}</span>}
                />
                <SettingLine
                  title="OpenRouter Vision"
                  desc="Nemotron VL & Qwen VL (OPENROUTER_API_KEY)"
                  control={<span className={cn('rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold', health?.ai.openRouterConfigured ? 'bg-success/12 text-success' : 'bg-secondary text-muted-foreground')}>{health?.ai.openRouterConfigured ? 'Ready' : 'Not set'}</span>}
                />
                <SettingLine
                  title="Preferred routing"
                  desc="Priority order for screenshots & code"
                  control={
                    <select
                      value={prefs.preferredAiProvider}
                      onChange={(e) => updatePref('preferredAiProvider', e.target.value as 'auto' | 'openrouter' | 'nvidia', 'Saved AI routing')}
                      className="h-8 rounded-lg border border-border-strong/75 bg-background px-2.5 text-xs font-medium text-foreground"
                    >
                      <option value="auto">Auto (NIM → OpenRouter)</option>
                      <option value="nvidia">NVIDIA NIM</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>
                  }
                />
                <SettingLine
                  title="AI visual critic default"
                  desc="Requires real screenshot evidence (≥75% conf.)"
                  control={<Switch checked={prefs.aiSuggestions} onCheckedChange={(v) => updatePref('aiSuggestions', v, 'Updated AI critic default')} />}
                />
              </div>
            </ConsoleCard>
          </div>
        )}

        {/* AGENTS & TIMERS */}
        {activeTab === 'agents' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <ConsoleCard
              icon={Bot}
              badge="Timer"
              title="Fixed Time-Budget Defaults"
              desc="Controls how long agents run autonomous sweeps before wrapping up."
            >
              <div className="grid grid-cols-4 gap-2">
                {[2, 5, 10, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setAgentsConfig({
                        ...agentsConfig,
                        timeBudgetMinutes: m,
                        defaultDepth: m >= 10 ? 'soak' : m <= 2 ? 'quick' : 'standard',
                      });
                      toast.success(`Default time budget set to ${m}m`);
                    }}
                    className={cn(
                      'cursor-pointer rounded-xl border py-3 font-mono text-sm font-bold transition-all',
                      agentsConfig.timeBudgetMinutes === m
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-border-strong/70 bg-secondary/45 text-foreground hover:border-foreground/30'
                    )}
                  >
                    {m}m
                  </button>
                ))}
              </div>
              <SettingLine
                title="Default execution target"
                desc="Hosted cloud swarm or zero-tunnel local CLI runner."
                control={
                  <select
                    value={agentsConfig.executionTarget}
                    onChange={(e) => setAgentsConfig({ ...agentsConfig, executionTarget: e.target.value === 'local' ? 'local' : 'cloud' })}
                    className="h-8 rounded-lg border border-border-strong/75 bg-background px-2.5 text-xs font-medium text-foreground"
                  >
                    <option value="cloud">Cloud Swarm</option>
                    <option value="local">Local CLI</option>
                  </select>
                }
              />
            </ConsoleCard>

            <ConsoleCard
              icon={ShieldCheck}
              badge="Policy"
              title="Security & Playbook Control"
              desc="Manage bot roster (1/6–6/6) and Site Brain search playbooks."
              action={
                <Link href="/app/agents" className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-95">
                  Open Agents Room
                </Link>
              }
            >
              <SettingLine
                title="Passive security audit"
                desc="Inspect CSP, HSTS, COOP, cookies, secrets & tabnabbing."
                control={<Switch checked={agentsConfig.runSecurityAudit} onCheckedChange={(v) => setAgentsConfig({ ...agentsConfig, runSecurityAudit: v })} />}
              />
              <SettingLine
                title="Show keyboard hints"
                desc="Inline keycap hints across Agent & Report views."
                control={<Switch checked={prefs.showShortcutHints} onCheckedChange={(v) => updatePref('showShortcutHints', v, 'Updated shortcut hints')} />}
              />
            </ConsoleCard>
          </div>
        )}

        {/* CODE REVIEW */}
        {activeTab === 'codereview' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <ConsoleCard
              icon={FileCode2}
              badge="AST v2"
              title="Static Review Defaults"
              desc="Zero full-repo uploads with automatic redaction."
              action={
                <Link href="/app?mode=code" className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-95">
                  Open Studio
                </Link>
              }
            >
              <div className="divide-y divide-border/70">
                <SettingLine
                  title="Automatic secret redaction"
                  desc="Skips .env* files and masks API keys/PEMs before display."
                  control={<Switch checked={prefs.redactSecrets} onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')} />}
                />
                <SettingLine
                  title="Unified .patch diff generation"
                  desc="Attach downloadable diff patches for deterministic fixes."
                  control={<Switch checked={prefs.includeUnifiedDiffs} onCheckedChange={(v) => updatePref('includeUnifiedDiffs', v, 'Updated patch diffs')} />}
                />
                <SettingLine
                  title="Probe Verdict roast summary"
                  desc="Display blunt risk summary & hotspot pills above findings."
                  control={<Switch checked={prefs.autoExpandRoast} onCheckedChange={(v) => updatePref('autoExpandRoast', v, 'Updated verdict summary')} />}
                />
              </div>
            </ConsoleCard>

            <ConsoleCard
              icon={ShieldCheck}
              badge="Rules"
              title="Built-in Detection Engine"
              desc="Deterministic checks executed on every local folder, GitHub tarball, and snippet."
            >
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                {['Secrets & PEMs', 'JWT decode no verify', 'Wildcard CORS', 'SQL/Command injection', 'Await-in-loop perf', 'Circular imports DFS', 'React Hook rules', 'SSR client leaks', 'A11y labels & contrast'].map((r) => (
                  <span key={r} className="rounded-lg border border-border-strong/70 bg-secondary/55 px-2.5 py-1 text-foreground">
                    {r}
                  </span>
                ))}
              </div>
            </ConsoleCard>
          </div>
        )}

        {/* APPEARANCE */}
        {activeTab === 'appearance' && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <ConsoleCard icon={Sun} badge="Theme" title="Surface Mode" desc="Both themes are first-class engineering environments.">
              <div className="grid gap-3 sm:grid-cols-3">
                {([
                  { id: 'light', label: 'Light Daylight', hint: '#F7F8FA crisp canvas', icon: Sun },
                  { id: 'dark', label: 'True Black', hint: '#000000 pure OLED', icon: Moon },
                  { id: 'system', label: 'System Sync', hint: 'Matches Windows OS', icon: Monitor },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTheme(opt.id as Theme);
                      toast.success(`Theme switched to ${opt.label}`);
                    }}
                    className={cn(
                      'flex cursor-pointer flex-col gap-3 rounded-xl border-2 p-5 text-left transition-all',
                      theme === opt.id
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'border-border-strong/60 bg-secondary/35 hover:border-foreground/30'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <opt.icon className={cn('size-5', theme === opt.id ? 'text-primary' : 'text-foreground')} />
                      {theme === opt.id && <CheckCircle2 className="size-4.5 text-primary" />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{opt.label}</p>
                      <p className="text-xs text-muted-foreground">{opt.hint}</p>
                    </div>
                  </button>
                ))}
              </div>
            </ConsoleCard>

            <ConsoleCard icon={LayoutGrid} badge="Locked" title="Probe Brand Tokens" desc="Official colors locked across the entire app.">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-border-strong/70 p-3 space-y-2">
                  <div className="h-10 rounded-lg bg-[#4E5BFF]" />
                  <p className="text-xs font-semibold">Electric Indigo</p>
                  <p className="font-mono text-[10px] text-muted-foreground">#4E5BFF</p>
                </div>
                <div className="rounded-xl border border-border-strong/70 p-3 space-y-2">
                  <div className="h-10 rounded-lg bg-[#C9F26F]" />
                  <p className="text-xs font-semibold">Signal Lime</p>
                  <p className="font-mono text-[10px] text-muted-foreground">#C9F26F</p>
                </div>
                <div className="rounded-xl border border-border-strong/70 p-3 space-y-2">
                  <div className="h-10 rounded-lg bg-[#000000] border border-border-strong" />
                  <p className="text-xs font-semibold">True Black</p>
                  <p className="font-mono text-[10px] text-muted-foreground">#000000</p>
                </div>
              </div>
            </ConsoleCard>
          </div>
        )}

        {/* PRIVACY & STORAGE */}
        {activeTab === 'privacy' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <ConsoleCard icon={ShieldCheck} badge="Safety" title="Safe Mode & Redaction" desc="Hard guardrails enforced on every scan.">
              <div className="divide-y divide-border/70">
                <SettingLine title="Strict Safe Mode on public URLs" desc="Blocks DELETE/PUT/PATCH mutations, payments, logouts & private IPs." control={<Switch checked={prefs.strictSafeMode} onCheckedChange={(v) => updatePref('strictSafeMode', v, 'Updated Safe Mode')} />} />
                <SettingLine title="Automatic secret redaction" desc="Skips .env* and masks tokens before reports or AI calls." control={<Switch checked={prefs.redactSecrets} onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')} />} />
                <SettingLine title="Persist screenshot artifacts (30-day TTL)" desc="Expired screenshots purge automatically from Neon PG." control={<Switch checked={prefs.storeScreenshots} onCheckedChange={(v) => updatePref('storeScreenshots', v, 'Updated screenshot TTL')} />} />
              </div>
            </ConsoleCard>

            <ConsoleCard
              icon={HardDrive}
              badge="Measured"
              title="Local Browser Storage"
              desc="Real UTF-16 byte usage across this machine."
              action={
                <button type="button" onClick={() => setStorageStats(measureLocalStorage())} className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/70 bg-card px-2.5 text-[11px] font-semibold hover:bg-secondary">
                  <RefreshCw className="size-3" /> Refresh
                </button>
              }
            >
              <p className="tabular font-mono text-2xl font-bold text-foreground">{formatBytes(storageStats.totalBytes)}</p>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-secondary">
                {storageStats.totalBytes > 0 && (
                  <>
                    <div className="bg-primary" style={{ width: `${(storageStats.reviewHistory / storageStats.totalBytes) * 100}%` }} />
                    <div className="bg-success" style={{ width: `${(storageStats.configs / storageStats.totalBytes) * 100}%` }} />
                    <div className="bg-warning" style={{ width: `${(storageStats.triage / storageStats.totalBytes) * 100}%` }} />
                    <div className="bg-foreground/30" style={{ width: `${((storageStats.drafts + storageStats.other) / storageStats.totalBytes) * 100}%` }} />
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-muted-foreground tabular">
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />Reviews · {formatBytes(storageStats.reviewHistory)}</span>
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-success" />Configs · {formatBytes(storageStats.configs)}</span>
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-warning" />Triage · {formatBytes(storageStats.triage)}</span>
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-foreground/30" />Drafts/Other · {formatBytes(storageStats.drafts + storageStats.other)}</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => clearByPrefix((k) => k.includes('code-review-history'), 'review history')} className="h-8 rounded-lg border-destructive/30 text-xs text-destructive hover:bg-destructive/10">
                  <Trash2 className="size-3.5" /> Clear review history
                </Button>
                <Button type="button" variant="outline" onClick={() => clearByPrefix((k) => k.includes('draft'), 'draft')} className="h-8 rounded-lg text-xs">
                  Clear drafts
                </Button>
              </div>
            </ConsoleCard>
          </div>
        )}

        {/* SYNC & CLI */}
        {activeTab === 'sync' && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="rounded-2xl border border-border-strong/75 bg-card p-6 shadow-soft">
              <WorkspaceSyncPanel />
            </div>
            <ConsoleCard icon={Monitor} badge="Runtime" title="Desktop App & Local CLI" desc="Zero-tunnel local inspection and native installer.">
              <div className="divide-y divide-border/70">
                <SettingLine
                  title="Active runtime"
                  desc={isDesktop ? 'Probe Windows Desktop app (native IPC ready)' : 'Browser web workspace'}
                  control={<span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-semibold"><span className="size-1.5 rounded-full bg-success" />{isDesktop ? 'Desktop v0.1.0' : 'Web'}</span>}
                />
                <SettingLine
                  title="Localhost CLI runner"
                  desc="Scan localhost:3000 with zero public tunnels."
                  control={<Link href="/app/cli" className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-95">Open CLI</Link>}
                />
                <SettingLine
                  title="Installer location"
                  desc="apps/desktop/dist-win/Probe-Setup-0.1.0.exe"
                  control={<span className="font-mono text-[11px] text-muted-foreground">x64 NSIS</span>}
                />
              </div>
            </ConsoleCard>
          </div>
        )}

        {/* PLAN & USAGE */}
        {activeTab === 'billing' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <ConsoleCard
              icon={Gauge}
              badge="30 Days"
              title="Usage & Quotas"
              desc="Real runs, tokens, and compute measured from Neon PG."
              action={<Link href="/app/billing" className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-95">Manage Plan</Link>}
            >
              <p className="tabular text-[38px] font-bold tracking-tight text-foreground leading-none">
                ${usage.estimatedCostUsd.toFixed(2)}
              </p>
              <p className="font-mono text-[11px] text-muted-foreground">
                {usage.totalRuns30d} runs · {usage.totalTokens.toLocaleString()} tokens · {usage.totalComputeSec}s compute
              </p>
              <div className="space-y-3 pt-2">
                {[
                  { label: 'Cloud browser runs', value: `${usage.cloudRuns30d} / ${activePlan.limits.cloudRunsPerMonth}`, pct: usage.cloudPct },
                  { label: 'Local CLI runs', value: `${usage.cliRuns30d} / ${activePlan.limits.cliRunsPerMonth === 'unlimited' ? '∞' : activePlan.limits.cliRunsPerMonth}`, pct: usage.cliPct },
                  { label: 'AI vision & code tokens', value: `${usage.totalTokens.toLocaleString()} / ${(activePlan.limits.aiTokensPerMonth / 1000).toLocaleString()}k`, pct: usage.tokenPct },
                ].map((m) => (
                  <div key={m.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">{m.label}</span>
                      <span className="tabular font-mono text-[11px] text-muted-foreground">{m.value}</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className={cn('h-full rounded-full transition-all', m.pct >= 90 ? 'bg-destructive' : m.pct >= 70 ? 'bg-warning' : 'bg-primary')}
                        style={{ width: `${m.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </ConsoleCard>

            <ConsoleCard icon={CreditCard} badge={activePlan.name} title="Active Workspace Tier" desc={activePlan.tagline}>
              <div className="divide-y divide-border/70">
                <SettingLine title="Current plan" desc="Switch preview tiers or review full 11-row quota matrix." control={<Link href="/app/billing" className="text-xs font-semibold text-primary hover:underline">Compare plans →</Link>} />
                <SettingLine title="Reset date" desc="Monthly counters refresh automatically." control={<span className="font-mono text-xs font-semibold text-foreground">{usage.resetDateLabel}</span>} />
                <SettingLine title="Workspace export" desc="Download JSON or CSV backup anytime." control={<div className="flex gap-1.5"><Button type="button" variant="outline" onClick={exportJson} disabled={exporting} className="h-7 rounded-md px-2.5 text-[11px]">JSON</Button><Button type="button" variant="outline" onClick={exportCsv} disabled={exporting} className="h-7 rounded-md px-2.5 text-[11px]">CSV</Button></div>} />
              </div>
            </ConsoleCard>
          </div>
        )}

        {/* SHORTCUTS */}
        {activeTab === 'shortcuts' && (
          <div className="grid gap-4 lg:grid-cols-3">
            {(['Global Navigation', 'Desktop (Probe.exe)', 'Code Review Triage'] as const).map((group) => (
              <ConsoleCard key={group} icon={Keyboard} title={group}>
                <div className="divide-y divide-border/60">
                  {SHORTCUTS.filter((s) => s.group === group).map((s) => (
                    <div key={s.keys} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <span className="text-[12.5px] text-foreground">{s.label}</span>
                      <kbd className="shrink-0 rounded-md border border-border-strong/80 bg-secondary px-2 py-0.5 font-mono text-[10.5px] font-bold text-foreground">
                        {s.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </ConsoleCard>
            ))}
          </div>
        )}

        {/* ACCOUNT */}
        {activeTab === 'account' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <ConsoleCard icon={KeyRound} badge="Synced" title="Operator Profile" desc="Automatic same-email sync across Chrome and Probe.exe.">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                    {displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-foreground">{displayName}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">{displayEmail}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Link href="/auth" className="inline-flex h-8 items-center rounded-lg border border-border-strong/75 px-3 text-xs font-semibold text-foreground hover:bg-secondary">Switch profile</Link>
                  <button type="button" onClick={handleSignOut} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-destructive/30 px-3 text-xs font-semibold text-destructive hover:bg-destructive/10">
                    <LogOut className="size-3.5" /> Sign out
                  </button>
                </div>
              </div>
            </ConsoleCard>

            <ConsoleCard icon={Database} badge="Stats" title="Workspace Telemetry" desc="Real logged counts from your database.">
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Runs</p>
                  <p className="tabular mt-1 font-mono text-2xl font-bold text-foreground">{health?.usage?.totalRunsLogged ?? 0}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">Tokens</p>
                  <p className="tabular mt-1 font-mono text-2xl font-bold text-foreground">{(health?.usage?.totalInputTokens ?? 0) + (health?.usage?.totalOutputTokens ?? 0)}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-muted-foreground">COGS</p>
                  <p className="tabular mt-1 font-mono text-2xl font-bold text-primary">${(health?.estimatedCostUsd ?? 0).toFixed(4)}</p>
                </div>
              </div>
            </ConsoleCard>
          </div>
        )}
      </main>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-background text-xs text-muted-foreground">Loading Probe Control Console…</div>}>
      <SettingsConsoleInner />
    </Suspense>
  );
}
