'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Download,
  Gauge,
  KeyRound,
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
} from 'lucide-react';
import { toast } from 'sonner';

import { useTheme, type Theme } from '@/components/theme-provider';
import { ByokProviderPanel } from '@/components/probe/byok-panel';
import { WorkspaceSyncPanel } from '@/components/probe/sync-panel';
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
  | 'workspace'
  | 'devices'
  | 'ai'
  | 'features'
  | 'spending'
  | 'billing'
  | 'appearance'
  | 'privacy'
  | 'account'
  | 'export';

const TABS: Array<{ id: TabId; label: string; desc: string; icon: typeof Laptop }> = [
  { id: 'workspace', label: 'General', desc: 'Workspace status, database connection, and defaults.', icon: Laptop },
  { id: 'devices', label: 'Devices & CLI', desc: 'Desktop app runtime, local CLI pairing, and connected hosts.', icon: Monitor },
  { id: 'ai', label: 'AI engines', desc: 'NVIDIA NIM & OpenRouter vision routing.', icon: Sparkles },
  { id: 'features', label: 'Features', desc: 'Optional live alerts, roast cards, diffs, and keyboard hints.', icon: SlidersHorizontal },
  { id: 'spending', label: 'Spending & usage', desc: 'Real compute, tokens, and monthly quota meters.', icon: Gauge },
  { id: 'billing', label: 'Plan & billing', desc: 'Active tier, upgrade preview, and rate limits.', icon: CreditCard },
  { id: 'appearance', label: 'Appearance', desc: 'Light, dark, and system themes.', icon: Sun },
  { id: 'privacy', label: 'Privacy & safety', desc: 'Safe Mode guards, secret redaction, and retention.', icon: ShieldCheck },
  { id: 'account', label: 'Account', desc: 'Active operator profile, usage, and session control.', icon: KeyRound },
  { id: 'export', label: 'Data & export', desc: 'Download portable JSON & CSV workspace bundles.', icon: Download },
];

function SettingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = usePreferences();
  const [session] = useOperatorSession();
  const [selectedTier] = useSelectedPlan();

  const rawTab = (searchParams?.get('tab') ?? 'workspace') as TabId;
  const activeTab: TabId = TABS.some((t) => t.id === rawTab) ? rawTab : 'workspace';
  const tabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0]!;

  const [query, setQuery] = useState('');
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
  const [exporting, setExporting] = useState(false);

  const visibleTabs = TABS.filter(
    (t) => !query.trim() || `${t.label} ${t.desc}`.toLowerCase().includes(query.trim().toLowerCase())
  );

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
    <div className="mx-auto max-w-4xl py-2 space-y-6">
      <div>
        <h2 className="text-[22px] font-semibold tracking-tight text-foreground">Settings</h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          Quiet workspace defaults, AI routing, Safe Mode rules, and your local operator profile.
        </p>
      </div>

      <div className="grid min-h-[500px] overflow-hidden rounded-2xl border border-border/80 bg-card sm:grid-cols-[216px_minmax(0,1fr)]">
        {/* Left Sub-Navigation */}
        <nav className="border-b border-border/70 bg-background/60 p-3 space-y-2.5 sm:border-r sm:border-b-0">
          <div className="flex h-8 items-center gap-2 rounded-lg bg-secondary/70 px-2.5 text-xs">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
            />
          </div>

          <div className="space-y-0.5">
            {visibleTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTab(t.id)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors',
                  activeTab === t.id
                    ? 'bg-secondary font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                )}
              >
                <t.icon className="size-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </nav>

        {/* Right Detail Panel — Hairline-separated calm rows */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="border-b border-border/70 pb-4">
            <h3 className="text-[16px] font-semibold tracking-tight text-foreground">{tabMeta.label}</h3>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{tabMeta.desc}</p>
          </div>

          {activeTab === 'workspace' && (
            <div className="divide-y divide-border/70 text-sm">
              <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
                <div>
                  <p className="font-medium text-foreground">Database engine</p>
                  <p className="text-xs text-muted-foreground">Persists runs, projects, and reports</p>
                </div>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                  <span
                    className={cn(
                      'size-2 rounded-full',
                      health?.database === 'connected' ? 'bg-success' : 'bg-warning'
                    )}
                  />
                  {loading ? 'Checking…' : health?.database === 'connected' ? 'Neon PG connected' : health?.database ?? 'Local'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 py-3.5">
                <span className="font-medium text-foreground">Tracked projects</span>
                <span className="tabular font-mono text-xs text-muted-foreground">{projects.length}</span>
              </div>
              <div className="flex items-center justify-between gap-4 py-3.5">
                <span className="font-medium text-foreground">Stored runs</span>
                <span className="tabular font-mono text-xs text-muted-foreground">{runs.length}</span>
              </div>
              <div className="flex items-center justify-between gap-4 py-4">
                <div>
                  <p className="font-medium text-foreground">Reset preferences</p>
                  <p className="text-xs text-muted-foreground">Restores default viewports, AI toggle, Safe Mode, and Light theme.</p>
                </div>
                <Button type="button" variant="outline" onClick={resetAllPreferences} className="h-8 rounded-full text-xs">
                  <RotateCcw className="size-3.5" /> Reset
                </Button>
              </div>
            </div>
          )}

          {activeTab === 'devices' && (
            <div className="space-y-5 text-sm">
              <WorkspaceSyncPanel />
              <div className="divide-y divide-border/70">
              <div className="flex items-center justify-between gap-4 pb-4">
                <div>
                  <p className="font-medium text-foreground">This runtime</p>
                  <p className="text-xs text-muted-foreground">
                    {isDesktop
                      ? 'Probe Windows Desktop app (native IPC & offline AST engine ready)'
                      : 'Web workspace running on your browser'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                  <span className="size-1.5 rounded-full bg-success" />
                  {isDesktop ? 'Desktop v0.1.0' : 'Web'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 py-4">
                <div>
                  <p className="font-medium text-foreground">Local CLI &amp; device pairing</p>
                  <p className="text-xs text-muted-foreground">
                    Audit <code className="font-mono text-[11px]">localhost:3000</code> behind firewalls with zero tunnels and optional repo mapping.
                  </p>
                </div>
                <Link
                  href="/app/cli"
                  className="inline-flex h-8 shrink-0 items-center rounded-full border border-border px-3 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
                >
                  Open CLI setup
                </Link>
              </div>
              <div className="flex items-center justify-between gap-4 py-4">
                <div>
                  <p className="font-medium text-foreground">Standalone Desktop app</p>
                  <p className="text-xs text-muted-foreground">
                    Installer built at <code className="font-mono text-[11px]">apps/desktop/dist-win/Probe-Setup-0.1.0.exe</code>.
                  </p>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">x64 NSIS</span>
              </div>
              </div>
            </div>
          )}

          {activeTab === 'features' && (
            <div className="divide-y divide-border/70 text-sm">
              {[
                {
                  key: 'liveBugToasts' as const,
                  title: 'Live bug toast notifications',
                  desc: 'Pop compact alerts when one of the 6 swarm bots hits a crash or dead button.',
                },
                {
                  key: 'autoExpandRoast' as const,
                  title: 'Probe Verdict roast summary',
                  desc: 'Display the blunt evidence-backed roast headline and top hotspot pills in Code Review.',
                },
                {
                  key: 'includeUnifiedDiffs' as const,
                  title: 'Generate unified .patch diffs',
                  desc: 'Attach downloadable unified diff fixes whenever deterministic AST patches are safe.',
                },
                {
                  key: 'showShortcutHints' as const,
                  title: 'Keyboard shortcut hints',
                  desc: 'Show inline key hints (Ctrl+K, [, J/K/X/C, Space, N) across the workspace.',
                },
              ].map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
                  <div>
                    <p className="font-medium text-foreground">{item.title}</p>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <Switch
                    checked={prefs[item.key]}
                    onCheckedChange={(v) => updatePref(item.key, v, `Updated ${item.title.toLowerCase()}`)}
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'ai' && (
            <div className="space-y-6 text-sm">
              <ByokProviderPanel />

              <div className="divide-y divide-border/70 border-t border-border/70 pt-2">
                <div className="flex items-center justify-between gap-4 pb-3 pt-2">
                  <span className="text-xs font-medium text-muted-foreground">Hosted demo providers (capped)</span>
                  <button
                    type="button"
                    onClick={() => {
                      void refetchHealth();
                      toast.success('Refreshed provider readiness');
                    }}
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-secondary transition-colors"
                  >
                    <RefreshCw className={cn('size-3', healthChecking && 'animate-spin')} />
                    Check again
                  </button>
                </div>
              <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
                <div>
                  <p className="font-medium text-foreground">NVIDIA NIM Vision</p>
                  <p className="text-xs text-muted-foreground">integrate.api.nvidia.com (NVIDIA_API_KEY)</p>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium',
                    health?.ai.nvidiaConfigured
                      ? 'bg-success/10 text-success'
                      : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {health?.ai.nvidiaConfigured ? 'Ready' : 'Not set'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <p className="font-medium text-foreground">OpenRouter Vision</p>
                  <p className="text-xs text-muted-foreground">Nemotron VL &amp; Qwen VL fallback route (OPENROUTER_API_KEY)</p>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium',
                    health?.ai.openRouterConfigured
                      ? 'bg-success/10 text-success'
                      : 'bg-secondary text-muted-foreground'
                  )}
                >
                  {health?.ai.openRouterConfigured ? 'Ready' : 'Not set'}
                </span>
              </div>
              </div>

              <div className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <label htmlFor="pref-provider" className="font-medium text-foreground">
                    Preferred provider
                  </label>
                  <p className="text-xs text-muted-foreground">Routing priority for screenshot &amp; code critique</p>
                </div>
                <select
                  id="pref-provider"
                  value={prefs.preferredAiProvider}
                  onChange={(e) =>
                    updatePref(
                      'preferredAiProvider',
                      e.target.value as 'auto' | 'openrouter' | 'nvidia',
                      'Saved AI provider preference'
                    )
                  }
                  className="h-9 rounded-lg border border-border bg-background px-3 text-xs text-foreground"
                >
                  <option value="auto">Auto (NVIDIA NIM → OpenRouter)</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="nvidia">NVIDIA NIM</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-4 py-4">
                <div>
                  <p className="font-medium text-foreground">AI visual critic by default</p>
                  <p className="text-xs text-muted-foreground">Requires screenshot evidence and confidence ≥ 75%.</p>
                </div>
                <Switch
                  checked={prefs.aiSuggestions}
                  onCheckedChange={(v) => updatePref('aiSuggestions', v, 'Updated default AI critic toggle')}
                />
              </div>
            </div>
          )}

          {activeTab === 'spending' && (
            <div className="space-y-5 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Total estimated spend (last 30 days)</p>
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
                          m.pct >= 90 ? 'bg-destructive' : m.pct >= 70 ? 'bg-warning' : 'bg-foreground'
                        )}
                        style={{ width: `${m.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-border/70 pt-4">
                <span className="text-xs text-muted-foreground">Cycle resets {usage.resetDateLabel}</span>
                <Link href="/app/billing" className="text-xs font-medium text-primary hover:underline">
                  Full usage &amp; CSV export →
                </Link>
              </div>
            </div>
          )}

          {activeTab === 'billing' && (
            <div className="divide-y divide-border/70 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                <div>
                  <p className="font-medium text-foreground">
                    {activePlan.name} plan{' '}
                    <span className="ml-1 rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                      Preview
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {activePlan.tagline}
                  </p>
                </div>
                <Link
                  href="/app/billing"
                  className="inline-flex h-8 items-center rounded-full bg-foreground px-4 text-xs font-medium text-background hover:opacity-90 transition-opacity"
                >
                  {activePlan.id === 'free' ? 'Upgrade plan' : 'Manage plan'}
                </Link>
              </div>
              <Link
                href="/app/billing"
                className="flex items-center justify-between py-3.5 hover:text-primary transition-colors"
              >
                <span className="font-medium text-foreground">Compare plans (Free · Pro $19 · Team $49)</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
              <Link
                href="/auth"
                className="flex items-center justify-between py-3.5 hover:text-primary transition-colors"
              >
                <span className="font-medium text-foreground">Already have a plan? Switch account</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
              <div className="flex items-center justify-between py-3.5">
                <span className="font-medium text-foreground">This workspace spent</span>
                <span className="tabular font-mono text-xs text-muted-foreground">
                  Estimated ${usage.estimatedCostUsd.toFixed(2)} (30d)
                </span>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  { id: 'light', label: 'Light', hint: 'Clean daylight canvas', icon: Sun },
                  { id: 'dark', label: 'Dark', hint: 'Low-glare obsidian', icon: Moon },
                  { id: 'system', label: 'System', hint: 'Match Windows theme', icon: Monitor },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setTheme(opt.id as Theme);
                    toast.success(`Theme switched to ${opt.label}`);
                  }}
                  className={cn(
                    'flex cursor-pointer flex-col gap-1.5 rounded-xl border p-4 text-left transition-colors',
                    theme === opt.id
                      ? 'border-foreground/40 bg-secondary/70'
                      : 'border-border/70 bg-background/40 hover:bg-secondary/40'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <opt.icon className="size-4 text-foreground" />
                    {theme === opt.id && <CheckCircle2 className="size-4 text-primary" />}
                  </div>
                  <p className="text-[13px] font-medium text-foreground">{opt.label}</p>
                  <p className="text-[11px] text-muted-foreground">{opt.hint}</p>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="divide-y divide-border/70 text-sm">
              <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
                <div>
                  <p className="font-medium text-foreground">Strict Safe Mode on public URLs</p>
                  <p className="text-xs text-muted-foreground">Blocks DELETE/PUT/PATCH mutations, payments, logouts, and private IPs.</p>
                </div>
                <Switch
                  checked={prefs.strictSafeMode}
                  onCheckedChange={(v) => updatePref('strictSafeMode', v, 'Updated Safe Mode guard')}
                />
              </div>
              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <p className="font-medium text-foreground">Automatic secret redaction</p>
                  <p className="text-xs text-muted-foreground">Masks tokens/keys and skips .env files during CLI repository reviews.</p>
                </div>
                <Switch
                  checked={prefs.redactSecrets}
                  onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')}
                />
              </div>
              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <p className="font-medium text-foreground">Persist screenshot artifacts (30-day TTL)</p>
                  <p className="text-xs text-muted-foreground">Expired screenshots purge automatically from Neon PostgreSQL.</p>
                </div>
                <Switch
                  checked={prefs.storeScreenshots}
                  onCheckedChange={(v) => updatePref('storeScreenshots', v, 'Updated screenshot retention')}
                />
              </div>
            </div>
          )}

          {activeTab === 'account' && (
            <div className="divide-y divide-border/70 text-sm">
              {/* Active Session Row */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background">
                    {displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{displayName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {displayEmail} · {session?.mode === 'guest' ? 'Local guest' : 'Local profile'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/auth"
                    className="inline-flex h-8 items-center rounded-full border border-border px-3 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
                  >
                    Switch profile
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-destructive/30 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors"
                  >
                    <LogOut className="size-3.5" /> Sign out
                  </button>
                </div>
              </div>

              {/* Usage Numbers */}
              <div className="grid gap-4 py-5 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">Logged runs</p>
                  <p className="tabular mt-0.5 font-mono text-lg font-semibold text-foreground">
                    {health?.usage?.totalRunsLogged ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Total AI tokens</p>
                  <p className="tabular mt-0.5 font-mono text-lg font-semibold text-foreground">
                    {(health?.usage?.totalInputTokens ?? 0) + (health?.usage?.totalOutputTokens ?? 0)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Est. COGS (USD)</p>
                  <p className="tabular mt-0.5 font-mono text-lg font-semibold text-primary">
                    ${(health?.estimatedCostUsd ?? 0).toFixed(4)}
                  </p>
                </div>
              </div>

              {/* Local CLI & Keys */}
              <div className="space-y-1.5 py-4 text-xs text-muted-foreground leading-relaxed">
                <p className="font-medium text-foreground">Server-side credentials</p>
                <p>
                  <code className="font-mono text-[11px]">DATABASE_URL</code>,{' '}
                  <code className="font-mono text-[11px]">NVIDIA_API_KEY</code>, and{' '}
                  <code className="font-mono text-[11px]">OPENROUTER_API_KEY</code> stay in{' '}
                  <code className="font-mono text-[11px]">.env.local</code> and are never exposed to client code.
                  Cloud OAuth &amp; Stripe billing will connect in a later release.
                </p>
                <div className="pt-1.5">
                  <Link href="/app/cli" className="font-medium text-primary hover:underline">
                    Manage CLI device pairing (PROBE-XXXX) →
                  </Link>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'export' && (
            <div className="divide-y divide-border/70 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0">
                <div>
                  <p className="font-medium text-foreground">Workspace JSON bundle</p>
                  <p className="text-xs text-muted-foreground">Includes all {projects.length} project(s) and {runs.length} run summaries.</p>
                </div>
                <Button type="button" onClick={exportJson} disabled={exporting} className="h-8 rounded-full bg-foreground text-xs text-background hover:opacity-90">
                  <Download className="size-3.5" /> Export JSON
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
                <div>
                  <p className="font-medium text-foreground">Audit history CSV</p>
                  <p className="text-xs text-muted-foreground">Tabular export of run IDs, URLs, modes, statuses, scores, and dates.</p>
                </div>
                <Button type="button" variant="outline" onClick={exportCsv} disabled={exporting} className="h-8 rounded-full text-xs">
                  <Download className="size-3.5" /> Export CSV
                </Button>
              </div>
            </div>
          )}
        </div>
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
