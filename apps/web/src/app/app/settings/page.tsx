'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Download,
  FileCode2,
  Gauge,
  HardDrive,
  KeyRound,
  Keyboard,
  Laptop,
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
  | 'workspace'
  | 'appearance'
  | 'features'
  | 'shortcuts'
  | 'account'
  | 'ai'
  | 'codereview'
  | 'agents'
  | 'privacy'
  | 'storage'
  | 'export'
  | 'devices'
  | 'spending'
  | 'billing';

interface TabItem {
  id: TabId;
  group: 'Workspace' | 'Engine' | 'Data & Safety' | 'Cloud & CLI';
  label: string;
  desc: string;
  keywords: string;
  icon: typeof Laptop;
}

const GROUPS: TabItem['group'][] = ['Workspace', 'Engine', 'Data & Safety', 'Cloud & CLI'];

const TABS: TabItem[] = [
  // Workspace
  { id: 'workspace', group: 'Workspace', label: 'General', desc: 'Database health, workspace totals, and default resets.', keywords: 'database neon reset health', icon: Laptop },
  { id: 'appearance', group: 'Workspace', label: 'Appearance', desc: 'Light daylight, True Black dark, and Windows system sync.', keywords: 'theme dark light black system', icon: Sun },
  { id: 'features', group: 'Workspace', label: 'Workspace UX', desc: 'Live bug alerts, verdict summaries, unified diffs, and hints.', keywords: 'toast alert roast diff hint', icon: SlidersHorizontal },
  { id: 'shortcuts', group: 'Workspace', label: 'Keyboard shortcuts', desc: 'Fast command palette, mode switches, and triage hotkeys.', keywords: 'hotkey keybind ctrl k b j x c', icon: Keyboard },
  { id: 'account', group: 'Workspace', label: 'Account', desc: 'Operator identity, active profile, and session controls.', keywords: 'profile email sign out logout', icon: KeyRound },
  // Engine
  { id: 'ai', group: 'Engine', label: 'AI engines', desc: 'Bring your own key across 20+ providers or use capped demo keys.', keywords: 'nvidia openrouter byok api key model', icon: Sparkles },
  { id: 'codereview', group: 'Engine', label: 'Code review', desc: 'Default AST rules, secret redaction, unified patches, and deep AI.', keywords: 'ast github tarball patch review', icon: FileCode2 },
  { id: 'agents', group: 'Engine', label: 'Agents & timers', desc: 'Fixed time budgets, local/cloud target, and passive security checks.', keywords: 'swarm bot timer minutes soak local', icon: Bot },
  // Data & Safety
  { id: 'privacy', group: 'Data & Safety', label: 'Privacy & safety', desc: 'Safe Mode mutation blockers, secret masking, and TTL retention.', keywords: 'safe mode ssrf redact secret screenshot', icon: ShieldCheck },
  { id: 'storage', group: 'Data & Safety', label: 'Local storage', desc: 'Measured browser cache usage across Probe drafts, history, and config.', keywords: 'cache disk bytes clear clean storage', icon: HardDrive },
  { id: 'export', group: 'Data & Safety', label: 'Data & export', desc: 'Download portable JSON and CSV audit bundles anytime.', keywords: 'backup json csv download', icon: Download },
  // Cloud & CLI
  { id: 'devices', group: 'Cloud & CLI', label: 'Devices & sync', desc: 'Automatic same-email Chrome ↔ Probe.exe sync and CLI runner.', keywords: 'desktop exe sync cli windows', icon: Monitor },
  { id: 'spending', group: 'Cloud & CLI', label: 'Spending & usage', desc: 'Real 30-day runs, AI token counts, and quota gauges.', keywords: 'cost tokens quota meter', icon: Gauge },
  { id: 'billing', group: 'Cloud & CLI', label: 'Plan & billing', desc: 'Active workspace tier, plan comparison, and rate limits.', keywords: 'price upgrade free pro team', icon: CreditCard },
];

const SHORTCUTS = [
  { group: 'Global', keys: 'Ctrl + K', label: 'Open Command Palette (search projects, reports & actions)' },
  { group: 'Global', keys: 'Ctrl + 1', label: 'Switch to Live Scan (Target Bay)' },
  { group: 'Global', keys: 'Ctrl + 2', label: 'Switch to Code Review studio' },
  { group: 'Global', keys: 'Ctrl + B / [', label: 'Collapse or expand sidebar navigation' },
  { group: 'Desktop (Probe.exe)', keys: 'Ctrl + Shift + P', label: 'Summon Probe window globally from anywhere in Windows' },
  { group: 'Code Review Triage', keys: 'J / K', label: 'Step down / up through code review findings' },
  { group: 'Code Review Triage', keys: 'C', label: 'Copy ready-to-paste Fix Prompt for selected finding' },
  { group: 'Code Review Triage', keys: 'X', label: 'Toggle Mark Fixed on selected finding & project new score' },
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
      const size = (k.length + v.length) * 2; // UTF-16 byte estimate
      b.totalBytes += size;
      if (k.includes('code-review-history')) b.reviewHistory += size;
      else if (k.includes('draft')) b.drafts += size;
      else if (k.includes('agents-config') || k.includes('automations') || k.includes('pref') || k.includes('plan')) b.configs += size;
      else if (k.includes('triage')) b.triage += size;
      else b.other += size;
    }
  } catch {
    // ignore storage restrictions
  }
  return b;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function SettingsRow({
  title,
  desc,
  control,
}: {
  title: string;
  desc: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between first:pt-0 last:pb-0">
      <div className="min-w-0 max-w-lg space-y-0.5">
        <p className="text-[13.5px] font-medium text-foreground">{title}</p>
        <p className="text-[12px] leading-relaxed text-muted-foreground">{desc}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function SettingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = usePreferences();
  const [agentsConfig, setAgentsConfig] = useAgentsConfig();
  const [session] = useOperatorSession();
  const [selectedTier] = useSelectedPlan();

  const rawTab = (searchParams?.get('tab') ?? 'workspace') as TabId;
  const activeTab: TabId = TABS.some((t) => t.id === rawTab) ? rawTab : 'workspace';
  const tabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0]!;

  const [query, setQuery] = useState('');
  const [storageStats, setStorageStats] = useState<StorageBreakdown>({
    totalBytes: 0,
    reviewHistory: 0,
    drafts: 0,
    configs: 0,
    triage: 0,
    other: 0,
  });
  const [exporting, setExporting] = useState(false);

  const { data: projects = [], isLoading: pLoading } = useWorkspaceProjects();
  const { data: runs = [], isLoading: rLoading } = useWorkspaceRuns();
  const { data: health = null, refetch: refetchHealth, isFetching: healthChecking } = useWorkspaceHealth();

  const isDesktop = typeof window !== 'undefined' && Boolean(window.probeDesktop?.isDesktop);
  const activePlan = getPlanSpec(selectedTier);
  const usage = useMemo(
    () => computeWorkspaceUsage(runs, health, activePlan),
    [runs, health, activePlan]
  );
  const loading = pLoading || rLoading;

  useEffect(() => {
    setStorageStats(measureLocalStorage());
  }, [activeTab]);

  const visibleTabs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TABS;
    return TABS.filter((t) => `${t.label} ${t.desc} ${t.group} ${t.keywords}`.toLowerCase().includes(q));
  }, [query]);

  function selectTab(next: TabId) {
    router.replace(next === 'workspace' ? '/app/settings' : `/app/settings?tab=${next}`);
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
        [
          r.id,
          `"${r.targetUrl.replace(/"/g, '""')}"`,
          r.executionMode,
          r.status,
          r.overallScore ?? '',
          r.startedAt,
        ].join(',')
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

  return (
    <div className="mx-auto max-w-[1080px] py-2 space-y-4">
      <div className="grid min-h-[620px] overflow-hidden rounded-2xl border border-border-strong/75 bg-card shadow-soft sm:grid-cols-[248px_minmax(0,1fr)]">
        {/* Left Grouped Settings Rail — Probe Branded Studio */}
        <aside className="flex flex-col border-b border-border/80 bg-secondary/35 p-3.5 sm:border-r sm:border-b-0">
          <div className="mb-3 flex items-center justify-between px-1">
            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-foreground/75 hover:text-primary transition-colors"
            >
              <ArrowLeft className="size-3.5" /> Back to Probe
            </Link>
            <ProbeMark size={16} className="text-primary" />
          </div>

          <div className="mb-4 flex h-8 items-center gap-2 rounded-lg border border-border-strong/70 bg-card px-2.5 text-xs focus-within:border-primary">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings..."
              aria-label="Search settings"
              className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
            />
          </div>

          <nav className="flex-1 space-y-4 overflow-y-auto pr-0.5">
            {GROUPS.map((group) => {
              const items = visibleTabs.filter((t) => t.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="space-y-1">
                  <p className="px-2 font-mono text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">
                    {group}
                  </p>
                  <div className="space-y-0.5">
                    {items.map((t) => {
                      const active = activeTab === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => selectTab(t.id)}
                          className={cn(
                            'relative flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[12.5px] transition-colors',
                            active
                              ? 'bg-primary/12 font-semibold text-primary'
                              : 'text-foreground/75 font-medium hover:bg-card hover:text-foreground'
                          )}
                        >
                          {active && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-primary"
                            />
                          )}
                          <t.icon className="size-3.5 shrink-0" />
                          <span className="truncate">{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {visibleTabs.length === 0 && (
              <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                No matching settings
              </p>
            )}
          </nav>

          {/* Compact Operator Footer */}
          <div className="mt-4 flex items-center gap-2.5 border-t border-border/70 pt-3 px-1">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[12px] font-semibold text-foreground leading-tight">{displayName}</p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">{activePlan.name} plan</p>
            </div>
          </div>
        </aside>

        {/* Right Calm Detail Canvas */}
        <section className="p-6 sm:p-8 space-y-6">
          <header className="flex items-start justify-between gap-4 border-b border-border/80 pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                <tabMeta.icon className="size-4.5" />
              </span>
              <div className="min-w-0">
                <p className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground">
                  {tabMeta.group}
                </p>
                <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
                  {tabMeta.label}
                </h1>
                <p className="mt-0.5 text-[12.5px] text-muted-foreground">{tabMeta.desc}</p>
              </div>
            </div>
          </header>

          {activeTab === 'workspace' && (
            <div className="divide-y divide-border/70">
              <SettingsRow
                title="Database engine"
                desc="Stores scans, projects, screenshots, and synced browser ↔ desktop state."
                control={
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border-strong/70 bg-secondary px-3 py-1 font-mono text-[11px] font-semibold text-foreground">
                    <span
                      className={cn(
                        'size-2 rounded-full',
                        health?.database === 'connected' ? 'bg-success' : 'bg-warning'
                      )}
                    />
                    {loading ? 'Checking…' : health?.database === 'connected' ? 'Neon PG Connected' : health?.database ?? 'Local'}
                  </span>
                }
              />
              <SettingsRow
                title="Workspace summary"
                desc="Real counts pulled directly from your connected database."
                control={
                  <span className="tabular font-mono text-xs font-medium text-foreground">
                    {projects.length} projects · {runs.length} runs
                  </span>
                }
              />
              <SettingsRow
                title="Reset workspace preferences"
                desc="Restores default viewports, AI toggle, Safe Mode guards, and Light theme."
                control={
                  <Button type="button" variant="outline" onClick={resetAllPreferences} className="h-8 rounded-lg text-xs">
                    <RotateCcw className="size-3.5" /> Reset defaults
                  </Button>
                }
              />
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                {([
                  { id: 'light', label: 'Light', hint: 'Crisp #F7F8FA daylight studio', icon: Sun },
                  { id: 'dark', label: 'True Black', hint: 'Pure #000000 OLED obsidian', icon: Moon },
                  { id: 'system', label: 'System', hint: 'Follow Windows appearance', icon: Monitor },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTheme(opt.id as Theme);
                      toast.success(`Theme switched to ${opt.label}`);
                    }}
                    className={cn(
                      'flex cursor-pointer flex-col gap-2 rounded-xl border p-4 text-left transition-all',
                      theme === opt.id
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'border-border-strong/65 bg-secondary/35 hover:border-foreground/30 hover:bg-secondary/60'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <opt.icon className={cn('size-4', theme === opt.id ? 'text-primary' : 'text-foreground')} />
                      {theme === opt.id && <CheckCircle2 className="size-4 text-primary" />}
                    </div>
                    <div>
                      <p className="text-[13px] font-semibold text-foreground">{opt.label}</p>
                      <p className="text-[11px] text-muted-foreground">{opt.hint}</p>
                    </div>
                  </button>
                ))}
              </div>
              <div className="border-t border-border/70 pt-4">
                <SettingsRow
                  title="Brand identity palette"
                  desc="Locked to Probe Electric Indigo (#4E5BFF) and Signal Lime (#C9F26F) accents with Geist typography."
                  control={
                    <div className="flex items-center gap-1.5">
                      <span className="size-5 rounded-md bg-primary border border-border" title="Electric Indigo #4E5BFF" />
                      <span className="size-5 rounded-md bg-[#C9F26F] border border-border" title="Signal Lime #C9F26F" />
                      <span className="size-5 rounded-md bg-[#000000] border border-border-strong" title="True Black #000000" />
                    </div>
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'features' && (
            <div className="divide-y divide-border/70">
              {[
                { key: 'liveBugToasts' as const, title: 'Live bug toast notifications', desc: 'Pop compact alerts whenever a swarm bot catches a crash or dead button.' },
                { key: 'autoExpandRoast' as const, title: 'Probe Verdict summary', desc: 'Show the evidence-backed verdict headline and hotspot pills in Code Review.' },
                { key: 'includeUnifiedDiffs' as const, title: 'Generate unified .patch diffs', desc: 'Attach downloadable diff patches whenever deterministic AST fixes are safe.' },
                { key: 'showShortcutHints' as const, title: 'Keyboard shortcut hints', desc: 'Display compact key labels (Ctrl+K, J/K/C/X) across the workspace.' },
              ].map((item) => (
                <SettingsRow
                  key={item.key}
                  title={item.title}
                  desc={item.desc}
                  control={
                    <Switch
                      checked={prefs[item.key]}
                      onCheckedChange={(v) => updatePref(item.key, v, `Updated ${item.title.toLowerCase()}`)}
                    />
                  }
                />
              ))}
            </div>
          )}

          {activeTab === 'shortcuts' && (
            <div className="space-y-4">
              {(['Global', 'Desktop (Probe.exe)', 'Code Review Triage'] as const).map((group) => (
                <div key={group} className="space-y-2">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {group}
                  </p>
                  <div className="divide-y divide-border/70 rounded-xl border border-border-strong/65 bg-secondary/25">
                    {SHORTCUTS.filter((s) => s.group === group).map((s) => (
                      <div key={s.keys} className="flex items-center justify-between gap-4 px-4 py-2.5">
                        <span className="text-[12.5px] text-foreground">{s.label}</span>
                        <kbd className="shrink-0 rounded-md border border-border-strong/80 bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground shadow-sm">
                          {s.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'ai' && (
            <div className="space-y-6">
              <ByokProviderPanel />

              <div className="divide-y divide-border/70 border-t border-border/70 pt-3">
                <div className="flex items-center justify-between gap-4 pb-3">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Hosted Demo Providers (Capped)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void refetchHealth();
                      toast.success('Refreshed provider readiness');
                    }}
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/70 bg-secondary/60 px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    <RefreshCw className={cn('size-3', healthChecking && 'animate-spin')} />
                    Re-check
                  </button>
                </div>

                <SettingsRow
                  title="NVIDIA NIM Vision"
                  desc="integrate.api.nvidia.com (server env NVIDIA_API_KEY)"
                  control={
                    <span className={cn('rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold', health?.ai.nvidiaConfigured ? 'bg-success/12 text-success' : 'bg-secondary text-muted-foreground')}>
                      {health?.ai.nvidiaConfigured ? 'Ready' : 'Not set'}
                    </span>
                  }
                />
                <SettingsRow
                  title="OpenRouter Vision"
                  desc="Nemotron VL & Qwen VL fallback route (OPENROUTER_API_KEY)"
                  control={
                    <span className={cn('rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold', health?.ai.openRouterConfigured ? 'bg-success/12 text-success' : 'bg-secondary text-muted-foreground')}>
                      {health?.ai.openRouterConfigured ? 'Ready' : 'Not set'}
                    </span>
                  }
                />
                <SettingsRow
                  title="Preferred routing provider"
                  desc="Fallback order for screenshot and code critiques."
                  control={
                    <select
                      value={prefs.preferredAiProvider}
                      onChange={(e) =>
                        updatePref('preferredAiProvider', e.target.value as 'auto' | 'openrouter' | 'nvidia', 'Saved AI provider preference')
                      }
                      className="h-8 rounded-lg border border-border-strong/75 bg-background px-2.5 text-xs font-medium text-foreground"
                    >
                      <option value="auto">Auto (NIM → OpenRouter)</option>
                      <option value="nvidia">NVIDIA NIM</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>
                  }
                />
                <SettingsRow
                  title="AI visual critic by default"
                  desc="Requires real screenshot evidence and confidence ≥ 75%."
                  control={
                    <Switch
                      checked={prefs.aiSuggestions}
                      onCheckedChange={(v) => updatePref('aiSuggestions', v, 'Updated AI critic default')}
                    />
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'codereview' && (
            <div className="divide-y divide-border/70">
              <SettingsRow
                title="Automatic secret redaction"
                desc="Skips .env* and private keys and masks tokens before any finding or AI call leaves the machine."
                control={
                  <Switch
                    checked={prefs.redactSecrets}
                    onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')}
                  />
                }
              />
              <SettingsRow
                title="Generate unified .patch fixes"
                desc="Produces downloadable diff files for deterministic AST fixes."
                control={
                  <Switch
                    checked={prefs.includeUnifiedDiffs}
                    onCheckedChange={(v) => updatePref('includeUnifiedDiffs', v, 'Updated patch diff generation')}
                  />
                }
              />
              <SettingsRow
                title="Verdict roast headline"
                desc="Display the concise risk summary above findings in Code Review reports."
                control={
                  <Switch
                    checked={prefs.autoExpandRoast}
                    onCheckedChange={(v) => updatePref('autoExpandRoast', v, 'Updated verdict summary preference')}
                  />
                }
              />
              <SettingsRow
                title="Open Code Review studio"
                desc="Audit a local folder, GitHub repo/PR tarball, or pasted TypeScript snippet."
                control={
                  <Link
                    href="/app?mode=code"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-95"
                  >
                    Open studio
                  </Link>
                }
              />
            </div>
          )}

          {activeTab === 'agents' && (
            <div className="divide-y divide-border/70">
              <SettingsRow
                title="Default fixed time budget"
                desc="How long agents autonomously sweep viewports, scrolls, and leak checks before stopping."
                control={
                  <div className="flex items-center gap-1 rounded-lg border border-border-strong/75 bg-secondary p-0.5 text-xs">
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
                          'cursor-pointer rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors',
                          agentsConfig.timeBudgetMinutes === m
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'text-foreground/75 hover:text-foreground'
                        )}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                }
              />
              <SettingsRow
                title="Default execution target"
                desc="Run agents on the hosted cloud swarm or generate zero-tunnel local CLI commands."
                control={
                  <select
                    value={agentsConfig.executionTarget}
                    onChange={(e) => {
                      const target = e.target.value === 'local' ? 'local' : 'cloud';
                      setAgentsConfig({ ...agentsConfig, executionTarget: target });
                      toast.success(`Default target set to ${target}`);
                    }}
                    className="h-8 rounded-lg border border-border-strong/75 bg-background px-2.5 text-xs font-medium text-foreground"
                  >
                    <option value="cloud">Cloud Swarm</option>
                    <option value="local">Local CLI</option>
                  </select>
                }
              />
              <SettingsRow
                title="Passive security audit"
                desc="Check CSP/HSTS/COOP headers, weak cookies, leaked secrets, and reverse tabnabbing."
                control={
                  <Switch
                    checked={agentsConfig.runSecurityAudit}
                    onCheckedChange={(v) => {
                      setAgentsConfig({ ...agentsConfig, runSecurityAudit: v });
                      toast.success(v ? 'Security audit enabled' : 'Security audit paused');
                    }}
                  />
                }
              />
              <SettingsRow
                title="Full Agents & Playbooks control room"
                desc="Toggle individual bots (1/6–6/6) and edit safe Site Brain search queries."
                control={
                  <Link
                    href="/app/agents"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong/75 bg-secondary/70 px-3 text-xs font-semibold text-foreground hover:bg-secondary"
                  >
                    Configure bots <ChevronRight className="size-3.5" />
                  </Link>
                }
              />
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="divide-y divide-border/70">
              <SettingsRow
                title="Strict Safe Mode on public URLs"
                desc="Blocks DELETE/PUT/PATCH mutations, payments, logouts, and private IP SSRF ranges."
                control={
                  <Switch
                    checked={prefs.strictSafeMode}
                    onCheckedChange={(v) => updatePref('strictSafeMode', v, 'Updated Safe Mode guard')}
                  />
                }
              />
              <SettingsRow
                title="Automatic secret redaction"
                desc="Masks tokens/keys and skips .env files during local and GitHub reviews."
                control={
                  <Switch
                    checked={prefs.redactSecrets}
                    onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')}
                  />
                }
              />
              <SettingsRow
                title="Persist screenshot artifacts (30-day TTL)"
                desc="Expired screenshots purge automatically from Neon PostgreSQL."
                control={
                  <Switch
                    checked={prefs.storeScreenshots}
                    onCheckedChange={(v) => updatePref('storeScreenshots', v, 'Updated screenshot retention')}
                  />
                }
              />
            </div>
          )}

          {activeTab === 'storage' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-border-strong/70 bg-secondary/35 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-foreground tabular">
                    {formatBytes(storageStats.totalBytes)} used in browser storage
                  </span>
                  <button
                    type="button"
                    onClick={() => setStorageStats(measureLocalStorage())}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground hover:bg-secondary"
                  >
                    <RefreshCw className="size-3" /> Refresh
                  </button>
                </div>

                {/* Segmented storage bar inspired by r3 Device Storage — 100% real localStorage bytes */}
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-secondary">
                  {storageStats.totalBytes > 0 && (
                    <>
                      <div className="bg-primary" style={{ width: `${(storageStats.reviewHistory / storageStats.totalBytes) * 100}%` }} />
                      <div className="bg-success" style={{ width: `${(storageStats.configs / storageStats.totalBytes) * 100}%` }} />
                      <div className="bg-warning" style={{ width: `${(storageStats.triage / storageStats.totalBytes) * 100}%` }} />
                      <div className="bg-foreground/30" style={{ width: `${((storageStats.drafts + storageStats.other) / storageStats.totalBytes) * 100}%` }} />
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10.5px] text-muted-foreground tabular">
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />Review history · {formatBytes(storageStats.reviewHistory)}</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-success" />Configs · {formatBytes(storageStats.configs)}</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-warning" />Triage · {formatBytes(storageStats.triage)}</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-foreground/30" />Drafts/Other · {formatBytes(storageStats.drafts + storageStats.other)}</span>
                </div>
              </div>

              <div className="divide-y divide-border/70">
                <SettingsRow
                  title="Clear Code Review history cache"
                  desc="Removes locally cached recent review reports (does not touch Neon PG scans)."
                  control={
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => clearByPrefix((k) => k.includes('code-review-history'), 'review history')}
                      className="h-8 rounded-lg border-destructive/30 text-xs text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="size-3.5" /> Clear history
                    </Button>
                  }
                />
                <SettingsRow
                  title="Clear entered drafts"
                  desc="Wipes saved Target Bay input drafts stored in browser memory."
                  control={
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => clearByPrefix((k) => k.includes('draft'), 'draft')}
                      className="h-8 rounded-lg text-xs"
                    >
                      Clear drafts
                    </Button>
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'devices' && (
            <div className="space-y-5">
              <WorkspaceSyncPanel />
              <div className="divide-y divide-border/70 border-t border-border/70 pt-2">
                <SettingsRow
                  title="Active runtime"
                  desc={isDesktop ? 'Probe Windows Desktop app with native IPC & offline AST engine.' : 'Web workspace running in your browser.'}
                  control={
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                      <span className="size-1.5 rounded-full bg-success" />
                      {isDesktop ? 'Desktop v0.1.0' : 'Web'}
                    </span>
                  }
                />
                <SettingsRow
                  title="Localhost CLI runner"
                  desc="Scan localhost:3000 behind firewalls with zero tunnels and local repo source mapping."
                  control={
                    <Link
                      href="/app/cli"
                      className="inline-flex h-8 items-center rounded-lg border border-border-strong/75 px-3 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      Open CLI docs
                    </Link>
                  }
                />
                <SettingsRow
                  title="Windows desktop installer"
                  desc="Packaged NSIS executable at apps/desktop/dist-win/Probe-Setup-0.1.0.exe."
                  control={<span className="font-mono text-[11px] text-muted-foreground">x64 NSIS</span>}
                />
              </div>
            </div>
          )}

          {activeTab === 'spending' && (
            <div className="space-y-5">
              <div>
                <p className="text-xs text-muted-foreground">Estimated usage cost (last 30 days)</p>
                <p className="tabular mt-1 text-[34px] font-semibold tracking-tight text-foreground">
                  ${usage.estimatedCostUsd.toFixed(2)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {usage.totalRuns30d} runs · {usage.totalTokens.toLocaleString()} tokens · {usage.totalComputeSec}s compute
                </p>
              </div>
              <div className="space-y-3 border-t border-border/70 pt-4">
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
                    <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          m.pct >= 90 ? 'bg-destructive' : m.pct >= 70 ? 'bg-warning' : 'bg-primary'
                        )}
                        style={{ width: `${m.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-border/70 pt-4">
                <span className="text-xs text-muted-foreground">Cycle resets {usage.resetDateLabel}</span>
                <Link href="/app/billing" className="text-xs font-semibold text-primary hover:underline">
                  Full usage &amp; quota matrix →
                </Link>
              </div>
            </div>
          )}

          {activeTab === 'billing' && (
            <div className="divide-y divide-border/70">
              <SettingsRow
                title={`${activePlan.name} plan`}
                desc={activePlan.tagline}
                control={
                  <Link
                    href="/app/billing"
                    className="inline-flex h-8 items-center rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-95"
                  >
                    {activePlan.id === 'free' ? 'Upgrade plan' : 'Manage plan'}
                  </Link>
                }
              />
              <Link
                href="/app/billing"
                className="flex items-center justify-between py-3.5 hover:text-primary transition-colors"
              >
                <span className="text-[13.5px] font-medium text-foreground">Compare tiers (Free · Pro $19 · Team $49)</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
              <SettingsRow
                title="Estimated 30-day workspace spend"
                desc="Calculated from real runs and logged AI tokens."
                control={<span className="tabular font-mono text-xs font-semibold text-foreground">${usage.estimatedCostUsd.toFixed(2)}</span>}
              />
            </div>
          )}

          {activeTab === 'account' && (
            <div className="divide-y divide-border/70">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    {displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{displayName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {displayEmail} · {session?.mode === 'guest' ? 'Local guest' : 'Synced workspace profile'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/auth"
                    className="inline-flex h-8 items-center rounded-lg border border-border-strong/75 px-3 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    Switch profile
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-destructive/30 px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 transition-colors"
                  >
                    <LogOut className="size-3.5" /> Sign out
                  </button>
                </div>
              </div>

              <div className="grid gap-4 py-5 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">Logged runs</p>
                  <p className="tabular mt-0.5 font-mono text-lg font-bold text-foreground">
                    {health?.usage?.totalRunsLogged ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Total AI tokens</p>
                  <p className="tabular mt-0.5 font-mono text-lg font-bold text-foreground">
                    {(health?.usage?.totalInputTokens ?? 0) + (health?.usage?.totalOutputTokens ?? 0)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Est. COGS (USD)</p>
                  <p className="tabular mt-0.5 font-mono text-lg font-bold text-primary">
                    ${(health?.estimatedCostUsd ?? 0).toFixed(4)}
                  </p>
                </div>
              </div>

              <SettingsRow
                title="Automatic Browser ↔ Desktop sync"
                desc="Signing in with the same email in Chrome and Probe.exe automatically mirrors runs, screenshots, drafts, and configs — zero pairing codes required."
                control={
                  <Link href="/app/settings?tab=devices" className="text-xs font-semibold text-primary hover:underline">
                    View sync status →
                  </Link>
                }
              />
            </div>
          )}

          {activeTab === 'export' && (
            <div className="divide-y divide-border/70">
              <SettingsRow
                title="Workspace JSON bundle"
                desc={`Exports all ${projects.length} project(s) and ${runs.length} run summaries in portable JSON.`}
                control={
                  <Button type="button" onClick={exportJson} disabled={exporting} className="h-8 rounded-lg bg-primary text-xs font-semibold text-primary-foreground hover:opacity-95">
                    <Download className="size-3.5" /> Export JSON
                  </Button>
                }
              />
              <SettingsRow
                title="Audit history CSV"
                desc="Tabular export of run IDs, URLs, execution modes, statuses, scores, and timestamps."
                control={
                  <Button type="button" variant="outline" onClick={exportCsv} disabled={exporting} className="h-8 rounded-lg text-xs font-semibold">
                    <Download className="size-3.5" /> Export CSV
                  </Button>
                }
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Loading settings…</div>}>
      <SettingsInner />
    </Suspense>
  );
}
