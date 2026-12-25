'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Download,
  FileCode2,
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
  | 'general'
  | 'appearance'
  | 'features'
  | 'shortcuts'
  | 'account'
  | 'billing'
  | 'ai'
  | 'codereview'
  | 'privacy'
  | 'devices'
  | 'storage'
  | 'export';

interface NavTab {
  id: TabId;
  group: 'Account' | 'Workspace' | 'Engine' | 'Data & Privacy';
  label: string;
  desc: string;
  keywords: string;
  icon: typeof Laptop;
  aliases?: string[];
}

const GROUPS: NavTab['group'][] = ['Account', 'Workspace', 'Engine', 'Data & Privacy'];

const TABS: NavTab[] = [
  { id: 'account', group: 'Account', label: 'Account', desc: 'Your local operator profile and active session.', keywords: 'profile email sign out', icon: KeyRound },
  { id: 'billing', group: 'Account', label: 'Plan & billing', desc: 'Active workspace tier and usage summary.', keywords: 'plan quota price spending', icon: CreditCard, aliases: ['spending'] },
  { id: 'general', group: 'Workspace', label: 'General', desc: 'Database status, tracked workspace counts, and reset.', keywords: 'database neon reset health', icon: Laptop, aliases: ['overview', 'workspace'] },
  { id: 'appearance', group: 'Workspace', label: 'Appearance', desc: 'Choose Light daylight, True Black, or Windows system theme.', keywords: 'theme dark light black system', icon: Sun },
  { id: 'features', group: 'Workspace', label: 'Features', desc: 'Optional live alerts, verdict headlines, diffs, and hints.', keywords: 'toast alert roast diff hint', icon: SlidersHorizontal },
  { id: 'shortcuts', group: 'Workspace', label: 'Keyboard shortcuts', desc: 'Fast navigation and finding triage hotkeys.', keywords: 'hotkey keybind ctrl k j x c', icon: Keyboard },
  { id: 'ai', group: 'Engine', label: 'AI engines', desc: 'Bring your own API key across 20+ providers or use hosted fallback.', keywords: 'nvidia openrouter byok key model', icon: Sparkles },
  { id: 'codereview', group: 'Engine', label: 'Code review', desc: 'Static AST checks, secret redaction, and patch export defaults.', keywords: 'ast github tarball patch', icon: FileCode2 },
  { id: 'devices', group: 'Engine', label: 'Devices & sync', desc: 'Automatic Chrome ↔ Probe.exe sync and local CLI runner.', keywords: 'desktop exe sync cli windows', icon: Monitor, aliases: ['sync'] },
  { id: 'privacy', group: 'Data & Privacy', label: 'Privacy & safety', desc: 'Safe Mode mutation blockers, SSRF guard, and retention.', keywords: 'safe mode ssrf redact secret', icon: ShieldCheck },
  { id: 'storage', group: 'Data & Privacy', label: 'Local storage', desc: 'Browser cache usage across drafts, review history, and configs.', keywords: 'cache disk bytes clear', icon: HardDrive },
  { id: 'export', group: 'Data & Privacy', label: 'Data & export', desc: 'Export your workspace runs and projects as JSON or CSV.', keywords: 'backup json csv download', icon: Download },
];

const SHORTCUTS = [
  { keys: 'Ctrl + K', label: 'Open Command Palette' },
  { keys: 'Ctrl + 1', label: 'Switch to Live Scan (Target Bay)' },
  { keys: 'Ctrl + 2', label: 'Switch to Code Review' },
  { keys: 'Ctrl + B / [', label: 'Toggle sidebar' },
  { keys: 'Ctrl + Shift + P', label: 'Summon Probe Desktop globally' },
  { keys: 'J / K', label: 'Next / previous Code Review finding' },
  { keys: 'C', label: 'Copy Fix Prompt for selected finding' },
  { keys: 'X', label: 'Toggle Mark Fixed in Code Review' },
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
    // ignore
  }
  return b;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveTab(raw: string | null): TabId {
  const v = (raw ?? 'general').toLowerCase();
  const exact = TABS.find((t) => t.id === v);
  if (exact) return exact.id;
  const alias = TABS.find((t) => t.aliases?.includes(v));
  return alias?.id ?? 'general';
}

function Row({
  title,
  desc,
  control,
}: {
  title: string;
  desc?: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between first:pt-0 last:pb-0">
      <div className="min-w-0 max-w-lg space-y-0.5">
        <p className="text-[13.5px] font-medium text-foreground">{title}</p>
        {desc && <p className="text-[12px] leading-relaxed text-muted-foreground">{desc}</p>}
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
  const [session] = useOperatorSession();
  const [selectedTier] = useSelectedPlan();

  const activeTab = resolveTab(searchParams?.get('tab') ?? null);
  const tabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0]!;

  const [query, setQuery] = useState('');
  const [exporting, setExporting] = useState(false);
  const [storageStats, setStorageStats] = useState<StorageBreakdown>({
    totalBytes: 0,
    reviewHistory: 0,
    drafts: 0,
    configs: 0,
    triage: 0,
    other: 0,
  });

  const { data: projects = [], isLoading: pLoading } = useWorkspaceProjects();
  const { data: runs = [], isLoading: rLoading } = useWorkspaceRuns();
  const { data: health = null, refetch: refetchHealth, isFetching: healthChecking } = useWorkspaceHealth();

  const isDesktop = typeof window !== 'undefined' && Boolean(window.probeDesktop?.isDesktop);
  const activePlan = getPlanSpec(selectedTier);
  const usage = useMemo(() => computeWorkspaceUsage(runs, health, activePlan), [runs, health, activePlan]);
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
    router.replace(next === 'general' ? '/app/settings' : `/app/settings?tab=${next}`);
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

  return (
    <div className="flex min-h-screen w-full flex-col bg-card text-foreground md:h-screen md:flex-row md:overflow-hidden">
      {/* Single Calm Left Settings Rail (full screen, zero double sidebar) */}
      <aside className="flex shrink-0 flex-col border-b border-border/70 bg-background/70 px-3.5 py-4 md:w-[248px] md:border-r md:border-b-0">
        <div className="mb-3 flex items-center justify-between px-1.5">
          <Link
            href="/app"
            className="inline-flex items-center gap-2 text-[13px] font-medium text-foreground/80 hover:text-primary transition-colors"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to app</span>
          </Link>
          <ProbeMark size={16} className="text-primary" />
        </div>

        <div className="mb-4 flex h-8 items-center gap-2 rounded-lg border border-border bg-card px-2.5 text-xs focus-within:border-primary">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label="Search settings"
            className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
          />
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto pr-0.5">
          {GROUPS.map((group) => {
            const items = visibleTabs.filter((t) => t.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="space-y-0.5">
                <p className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">
                  {group}
                </p>
                {items.map((t) => {
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectTab(t.id)}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors',
                        active
                          ? 'bg-primary/10 font-medium text-primary'
                          : 'text-foreground/75 hover:bg-secondary/70 hover:text-foreground'
                      )}
                    >
                      <t.icon className="size-4 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
          {visibleTabs.length === 0 && (
            <p className="px-2 py-6 text-center text-xs text-muted-foreground">
              No matching settings
            </p>
          )}
        </nav>

        <div className="mt-4 hidden md:flex items-center gap-2.5 border-t border-border/60 pt-3 px-1.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
            {displayName.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[12px] font-medium text-foreground leading-tight">{displayName}</p>
            <p className="truncate text-[11px] text-muted-foreground">{displayEmail}</p>
          </div>
        </div>
      </aside>

      {/* Spacious Open Canvas Right Panel — Calm Hairline Rows, Zero Bento Clutter */}
      <section aria-label={tabMeta.label} className="flex-1 overflow-y-auto px-6 py-8 sm:px-10 md:px-16 md:py-12">
        <div className="mx-auto w-full max-w-[700px] space-y-6">
          <header className="border-b border-border/70 pb-4">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-foreground">
              {tabMeta.label}
            </h1>
            <p className="mt-1 text-[13px] text-muted-foreground">{tabMeta.desc}</p>
          </header>

          {activeTab === 'general' && (
            <div className="divide-y divide-border/70">
              <Row
                title="Database engine"
                desc="Persists scans, projects, and browser ↔ desktop synced state."
                control={
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-foreground">
                    <span className={cn('size-2 rounded-full', health?.database === 'connected' ? 'bg-success' : 'bg-warning')} />
                    {loading ? 'Checking…' : health?.database === 'connected' ? 'Neon PG connected' : health?.database ?? 'Local'}
                  </span>
                }
              />
              <Row
                title="Tracked sites"
                desc="Active web applications and localhost targets in this workspace."
                control={<span className="tabular font-mono text-xs text-muted-foreground">{projects.length}</span>}
              />
              <Row
                title="Stored runs"
                desc="Completed and live scans saved in database history."
                control={<span className="tabular font-mono text-xs text-muted-foreground">{runs.length}</span>}
              />
              <Row
                title="Reset workspace preferences"
                desc="Restores default viewports, Safe Mode guards, AI routing, and Light theme."
                control={
                  <Button type="button" variant="outline" onClick={resetAllPreferences} className="h-8 rounded-full text-xs">
                    <RotateCcw className="size-3.5" /> Reset
                  </Button>
                }
              />
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div className="grid gap-3 sm:grid-cols-3">
                {([
                  { id: 'light', label: 'Light', hint: 'Crisp daylight', icon: Sun },
                  { id: 'dark', label: 'True Black', hint: 'Pure #000000 OLED', icon: Moon },
                  { id: 'system', label: 'System', hint: 'Match Windows', icon: Monitor },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTheme(opt.id as Theme);
                      toast.success(`Theme switched to ${opt.label}`);
                    }}
                    className={cn(
                      'flex cursor-pointer flex-col gap-2 rounded-xl border p-4 text-left transition-colors',
                      theme === opt.id
                        ? 'border-primary bg-primary/8'
                        : 'border-border/80 bg-background/50 hover:bg-secondary/50'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <opt.icon className={cn('size-4', theme === opt.id ? 'text-primary' : 'text-foreground')} />
                      {theme === opt.id && <CheckCircle2 className="size-4 text-primary" />}
                    </div>
                    <div>
                      <p className="text-[13px] font-medium text-foreground">{opt.label}</p>
                      <p className="text-[11px] text-muted-foreground">{opt.hint}</p>
                    </div>
                  </button>
                ))}
              </div>
              <div className="divide-y divide-border/70 border-t border-border/70 pt-2">
                <Row
                  title="Probe brand system"
                  desc="Electric Indigo (#4E5BFF), Signal Lime (#C9F26F), and Geist Sans/Mono."
                  control={
                    <div className="flex items-center gap-1.5">
                      <span className="size-4 rounded-full bg-primary border border-border" />
                      <span className="size-4 rounded-full bg-[#C9F26F] border border-border" />
                      <span className="size-4 rounded-full bg-[#000000] border border-border-strong" />
                    </div>
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'features' && (
            <div className="divide-y divide-border/70">
              {[
                { key: 'liveBugToasts' as const, title: 'Live bug toast notifications', desc: 'Show compact alerts when a bot catches a crash or dead button.' },
                { key: 'autoExpandRoast' as const, title: 'Probe verdict summary', desc: 'Show the concise verdict headline and hotspot pills in Code Review.' },
                { key: 'includeUnifiedDiffs' as const, title: 'Generate unified .patch diffs', desc: 'Attach downloadable diff fixes whenever deterministic AST patches are safe.' },
                { key: 'showShortcutHints' as const, title: 'Keyboard shortcut hints', desc: 'Display inline shortcut hints (Ctrl+K, J/K/C/X) across Probe.' },
              ].map((item) => (
                <Row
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
            <div className="divide-y divide-border/70">
              {SHORTCUTS.map((s) => (
                <div key={s.keys} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                  <span className="text-[13px] text-foreground">{s.label}</span>
                  <kbd className="rounded-md border border-border bg-secondary/70 px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                    {s.keys}
                  </kbd>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'ai' && (
            <div className="space-y-6">
              <ByokProviderPanel />
              <div className="divide-y divide-border/70 border-t border-border/70 pt-3">
                <div className="flex items-center justify-between gap-4 pb-3">
                  <span className="text-xs font-medium text-muted-foreground">Hosted demo fallback (capped)</span>
                  <button
                    type="button"
                    onClick={() => {
                      void refetchHealth();
                      toast.success('Refreshed provider status');
                    }}
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-secondary"
                  >
                    <RefreshCw className={cn('size-3', healthChecking && 'animate-spin')} />
                    Re-check
                  </button>
                </div>
                <Row
                  title="NVIDIA NIM Vision"
                  desc="integrate.api.nvidia.com (server env NVIDIA_API_KEY)"
                  control={
                    <span className={cn('rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium', health?.ai.nvidiaConfigured ? 'bg-success/10 text-success' : 'bg-secondary text-muted-foreground')}>
                      {health?.ai.nvidiaConfigured ? 'Ready' : 'Not set'}
                    </span>
                  }
                />
                <Row
                  title="OpenRouter Vision"
                  desc="Nemotron VL & Qwen VL fallback route (OPENROUTER_API_KEY)"
                  control={
                    <span className={cn('rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium', health?.ai.openRouterConfigured ? 'bg-success/10 text-success' : 'bg-secondary text-muted-foreground')}>
                      {health?.ai.openRouterConfigured ? 'Ready' : 'Not set'}
                    </span>
                  }
                />
                <Row
                  title="Preferred routing"
                  desc="Priority order for screenshot & code critiques."
                  control={
                    <select
                      value={prefs.preferredAiProvider}
                      onChange={(e) => updatePref('preferredAiProvider', e.target.value as 'auto' | 'openrouter' | 'nvidia', 'Saved AI provider preference')}
                      className="h-8 rounded-full border border-border bg-background px-3 text-xs text-foreground"
                    >
                      <option value="auto">Auto (NIM → OpenRouter)</option>
                      <option value="nvidia">NVIDIA NIM</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>
                  }
                />
                <Row
                  title="AI visual critic by default"
                  desc="Requires real screenshot evidence and confidence ≥ 75%."
                  control={<Switch checked={prefs.aiSuggestions} onCheckedChange={(v) => updatePref('aiSuggestions', v, 'Updated AI critic toggle')} />}
                />
              </div>
            </div>
          )}

          {activeTab === 'codereview' && (
            <div className="divide-y divide-border/70">
              <Row
                title="Automatic secret redaction"
                desc="Skips .env* and private keys and masks tokens before reports or AI calls."
                control={<Switch checked={prefs.redactSecrets} onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')} />}
              />
              <Row
                title="Generate unified .patch diffs"
                desc="Creates downloadable unified diff files for deterministic AST fixes."
                control={<Switch checked={prefs.includeUnifiedDiffs} onCheckedChange={(v) => updatePref('includeUnifiedDiffs', v, 'Updated patch diff setting')} />}
              />
              <Row
                title="Open Code Review studio"
                desc="Audit local folders, GitHub repo/PR tarballs, or pasted snippets."
                control={
                  <Link href="/app?mode=code" className="inline-flex h-8 items-center rounded-full border border-border px-3.5 text-xs font-medium text-foreground hover:bg-secondary">
                    Open studio
                  </Link>
                }
              />
            </div>
          )}

          {activeTab === 'devices' && (
            <div className="space-y-6">
              <WorkspaceSyncPanel />
              <div className="divide-y divide-border/70 border-t border-border/70 pt-2">
                <Row
                  title="Active runtime"
                  desc={isDesktop ? 'Probe Windows Desktop app (native IPC ready)' : 'Browser web workspace'}
                  control={
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-medium">
                      <span className="size-1.5 rounded-full bg-success" />
                      {isDesktop ? 'Desktop v0.1.0' : 'Web'}
                    </span>
                  }
                />
                <Row
                  title="Windows Desktop installer (v0.1.0)"
                  desc="Download Probe-Setup-0.1.0.exe (81.4 MB) for native localhost scans and local repo auditing. If SmartScreen prompts, click More info → Run anyway."
                  control={
                    <a
                      href="/api/download/windows"
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-95"
                    >
                      <Download className="size-3.5" /> Download .exe
                    </a>
                  }
                />
                <Row
                  title="Local CLI runner"
                  desc="Scan localhost behind firewalls with zero public tunnels."
                  control={
                    <Link href="/app/cli" className="inline-flex h-8 items-center rounded-full border border-border px-3.5 text-xs font-medium text-foreground hover:bg-secondary">
                      Open CLI docs
                    </Link>
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="divide-y divide-border/70">
              <Row
                title="Strict Safe Mode on public URLs"
                desc="Blocks DELETE/PUT/PATCH mutations, checkout flows, and private IP ranges."
                control={<Switch checked={prefs.strictSafeMode} onCheckedChange={(v) => updatePref('strictSafeMode', v, 'Updated Safe Mode')} />}
              />
              <Row
                title="Automatic secret redaction"
                desc="Masks API keys and skips .env files during repository audits."
                control={<Switch checked={prefs.redactSecrets} onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')} />}
              />
              <Row
                title="Persist screenshots (30-day TTL)"
                desc="Expired screenshot evidence purges automatically from Neon PG."
                control={<Switch checked={prefs.storeScreenshots} onCheckedChange={(v) => updatePref('storeScreenshots', v, 'Updated screenshot retention')} />}
              />
            </div>
          )}

          {activeTab === 'storage' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-medium text-foreground tabular">
                    {formatBytes(storageStats.totalBytes)} measured
                  </span>
                  <button
                    type="button"
                    onClick={() => setStorageStats(measureLocalStorage())}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 text-[11px] font-medium hover:bg-secondary"
                  >
                    <RefreshCw className="size-3" /> Refresh
                  </button>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-secondary">
                  {storageStats.totalBytes > 0 && (
                    <>
                      <div className="bg-primary" style={{ width: `${(storageStats.reviewHistory / storageStats.totalBytes) * 100}%` }} />
                      <div className="bg-success" style={{ width: `${(storageStats.configs / storageStats.totalBytes) * 100}%` }} />
                      <div className="bg-warning" style={{ width: `${(storageStats.triage / storageStats.totalBytes) * 100}%` }} />
                      <div className="bg-foreground/30" style={{ width: `${((storageStats.drafts + storageStats.other) / storageStats.totalBytes) * 100}%` }} />
                    </>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground tabular">
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />Reviews · {formatBytes(storageStats.reviewHistory)}</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-success" />Configs · {formatBytes(storageStats.configs)}</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-warning" />Triage · {formatBytes(storageStats.triage)}</span>
                  <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-foreground/30" />Drafts/Other · {formatBytes(storageStats.drafts + storageStats.other)}</span>
                </div>
              </div>

              <div className="divide-y divide-border/70 border-t border-border/70 pt-2">
                <Row
                  title="Clear Code Review history cache"
                  desc="Removes locally cached recent review reports."
                  control={
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => clearByPrefix((k) => k.includes('code-review-history'), 'review history')}
                      className="h-8 rounded-full border-destructive/30 text-xs text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="size-3.5" /> Clear
                    </Button>
                  }
                />
                <Row
                  title="Clear entered drafts"
                  desc="Clears saved Target Bay input drafts."
                  control={
                    <Button type="button" variant="outline" onClick={() => clearByPrefix((k) => k.includes('draft'), 'draft')} className="h-8 rounded-full text-xs">
                      Clear
                    </Button>
                  }
                />
              </div>
            </div>
          )}

          {activeTab === 'billing' && (
            <div className="divide-y divide-border/70">
              <Row
                title={`${activePlan.name} plan (Preview)`}
                desc={activePlan.tagline}
                control={
                  <Link href="/app/billing" className="inline-flex h-8 items-center rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-95">
                    View plans
                  </Link>
                }
              />
              <Row
                title="Recorded runs (30d)"
                desc="Cloud browser and local CLI audits recorded in Neon PG."
                control={<span className="tabular font-mono text-xs text-foreground">{usage.cloudRuns30d} cloud · {usage.cliRuns30d} CLI</span>}
              />
              <Row
                title="Estimated 30-day spend"
                desc="Computed from logged runs and AI token usage."
                control={<span className="tabular font-mono text-xs text-foreground">${usage.estimatedCostUsd.toFixed(4)}</span>}
              />
              <Link href="/app/billing" className="flex items-center justify-between py-4 hover:text-primary transition-colors">
                <span className="text-[13.5px] font-medium text-foreground">Compare plans (Free · Pro $5 · Team $10)</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </div>
          )}

          {activeTab === 'account' && (
            <div className="divide-y divide-border/70">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                    {displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{displayName}</p>
                    <p className="truncate text-xs text-muted-foreground">{displayEmail}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link href="/auth" className="inline-flex h-8 items-center rounded-full border border-border px-3.5 text-xs font-medium text-foreground hover:bg-secondary">
                    Switch profile
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-destructive/30 px-3.5 text-xs font-medium text-destructive hover:bg-destructive/10"
                  >
                    <LogOut className="size-3.5" /> Sign out
                  </button>
                </div>
              </div>
              <Row
                title="Automatic Browser ↔ Desktop sync"
                desc="Using the same email in Chrome and Probe.exe mirrors runs, drafts, and configs automatically."
                control={
                  <Link href="/app/settings?tab=devices" className="text-xs font-medium text-primary hover:underline">
                    View sync →
                  </Link>
                }
              />
            </div>
          )}

          {activeTab === 'export' && (
            <div className="divide-y divide-border/70">
              <Row
                title="Workspace JSON bundle"
                desc={`All ${projects.length} project(s) and ${runs.length} run summaries.`}
                control={
                  <Button type="button" onClick={exportJson} disabled={exporting} className="h-8 rounded-full bg-foreground text-xs text-background hover:opacity-90">
                    <Download className="size-3.5" /> Export JSON
                  </Button>
                }
              />
              <Row
                title="Audit history CSV"
                desc="Tabular export of IDs, URLs, modes, statuses, scores, and dates."
                control={
                  <Button type="button" variant="outline" onClick={exportCsv} disabled={exporting} className="h-8 rounded-full text-xs">
                    <Download className="size-3.5" /> Export CSV
                  </Button>
                }
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-card text-xs text-muted-foreground">Loading settings…</div>}>
      <SettingsInner />
    </Suspense>
  );
}
