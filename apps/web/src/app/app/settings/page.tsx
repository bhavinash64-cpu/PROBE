'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Download,
  KeyRound,
  Laptop,
  Monitor,
  Moon,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { toast } from 'sonner';

import { useTheme, type Theme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { DEFAULT_PREFERENCES, usePreferences } from '@/lib/probe/preferences';
import {
  useWorkspaceHealth,
  useWorkspaceProjects,
  useWorkspaceRuns,
} from '@/lib/probe/queries';
import { cn } from '@/lib/utils';

type TabId = 'workspace' | 'ai' | 'appearance' | 'privacy' | 'account' | 'export';

const TABS: Array<{ id: TabId; label: string; desc: string; icon: typeof Laptop }> = [
  { id: 'workspace', label: 'Workspace & Health', desc: 'Database status and saved workspace state.', icon: Laptop },
  { id: 'ai', label: 'AI Engines', desc: 'NVIDIA NIM & OpenRouter visual critique routing.', icon: Sparkles },
  { id: 'appearance', label: 'Appearance', desc: 'Light-first and obsidian dark color themes.', icon: Monitor },
  { id: 'privacy', label: 'Privacy & Safe Mode', desc: 'Read-only guards, redaction, and retention controls.', icon: ShieldCheck },
  { id: 'account', label: 'Account & Tokens', desc: 'Operator session, usage COGS, and env key readiness.', icon: KeyRound },
  { id: 'export', label: 'Export', desc: 'Download portable JSON & CSV audit bundles.', icon: Download },
];

function SettingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = usePreferences();

  const rawTab = (searchParams?.get('tab') ?? 'workspace') as TabId;
  const activeTab: TabId = TABS.some((t) => t.id === rawTab) ? rawTab : 'workspace';
  const tabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0]!;

  const [query, setQuery] = useState('');
  const { data: projects = [], isLoading: pLoading } = useWorkspaceProjects();
  const { data: runs = [], isLoading: rLoading } = useWorkspaceRuns();
  const { data: health = null } = useWorkspaceHealth();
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

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h2 className="text-[22px] font-semibold tracking-tight text-foreground">Settings</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Configure workspace preferences, AI provider routing, Safe Mode rules, and data exports.
        </p>
      </div>

      <div className="grid min-h-[480px] overflow-hidden rounded-xl border border-border bg-card shadow-soft sm:grid-cols-[230px_minmax(0,1fr)]">
        {/* Left Sub-Navigation */}
        <nav className="border-b border-border bg-secondary/35 p-3 space-y-3 sm:border-r sm:border-b-0">
          <div className="flex h-8 items-center gap-2 rounded-md border border-input bg-background px-2.5 text-xs">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find setting..."
              className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
            />
          </div>

          <div className="space-y-1">
            {visibleTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTab(t.id)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-xs transition-colors',
                  activeTab === t.id
                    ? 'bg-card font-semibold text-foreground shadow-soft'
                    : 'text-muted-foreground hover:bg-card/60 hover:text-foreground'
                )}
              >
                <t.icon className={cn('size-4 shrink-0', activeTab === t.id && 'text-primary')} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </nav>

        {/* Right Detail Panel */}
        <div className="p-6 space-y-5">
          <div className="border-b border-border pb-3">
            <h3 className="text-base font-semibold text-foreground">{tabMeta.label}</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">{tabMeta.desc}</p>
          </div>

          {activeTab === 'workspace' && (
            <div className="space-y-4">
              <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background text-sm">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-foreground">Database Engine</span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                    <span
                      className={cn(
                        'size-2 rounded-full',
                        health?.database === 'connected' ? 'bg-success' : 'bg-warning'
                      )}
                    />
                    {loading ? 'Checking...' : health?.database === 'connected' ? 'Neon PostgreSQL Connected' : health?.database ?? 'Unknown'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-foreground">Tracked Projects</span>
                  <span className="tabular font-mono text-xs font-semibold text-foreground">{projects.length}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-foreground">Stored Runs</span>
                  <span className="tabular font-mono text-xs font-semibold text-foreground">{runs.length}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">Reset All UI Preferences</p>
                  <p className="text-xs text-muted-foreground">Restores default viewports, AI toggle, Safe Mode options, and Light theme.</p>
                </div>
                <Button type="button" variant="outline" onClick={resetAllPreferences} className="h-8 text-xs">
                  <RotateCcw className="size-3.5" /> Reset Defaults
                </Button>
              </div>
            </div>
          )}

          {activeTab === 'ai' && (
            <div className="space-y-4">
              <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background text-sm">
                <div className="flex items-center justify-between px-4 py-3.5">
                  <div>
                    <p className="font-medium text-foreground">NVIDIA NIM Vision</p>
                    <p className="text-xs text-muted-foreground">integrate.api.nvidia.com (NVIDIA_API_KEY)</p>
                  </div>
                  <span
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold',
                      health?.ai.nvidiaConfigured
                        ? 'border-success/30 bg-success/10 text-success'
                        : 'border-border bg-secondary text-muted-foreground'
                    )}
                  >
                    {health?.ai.nvidiaConfigured ? 'Configured' : 'Key Not Set'}
                  </span>
                </div>

                <div className="flex items-center justify-between px-4 py-3.5">
                  <div>
                    <p className="font-medium text-foreground">OpenRouter Vision</p>
                    <p className="text-xs text-muted-foreground">NVIDIA Nemotron VL &amp; Qwen VL route (OPENROUTER_API_KEY)</p>
                  </div>
                  <span
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold',
                      health?.ai.openRouterConfigured
                        ? 'border-success/30 bg-success/10 text-success'
                        : 'border-border bg-secondary text-muted-foreground'
                    )}
                  >
                    {health?.ai.openRouterConfigured ? 'Configured' : 'Key Not Set'}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background p-4 space-y-2">
                <label htmlFor="pref-provider" className="block text-xs font-semibold text-foreground">
                  Preferred Vision Provider Route
                </label>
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
                  className="h-9 w-full max-w-xs rounded-md border border-input bg-card px-3 text-xs text-foreground"
                >
                  <option value="auto">Auto (NVIDIA NIM → OpenRouter)</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="nvidia">NVIDIA NIM</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">Enable AI Visual Critic by default</p>
                  <p className="text-xs text-muted-foreground">All observations require screenshot evidence and confidence &gt;= 75%.</p>
                </div>
                <Switch
                  checked={prefs.aiSuggestions}
                  onCheckedChange={(v) => updatePref('aiSuggestions', v, 'Updated default AI critic toggle')}
                />
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-4">
              <div className="grid gap-3 xl:grid-cols-3">
                {(
                  [
                    { id: 'light', label: 'Light', hint: 'Precision #F7F8FA daylight workspace', icon: Sun },
                    { id: 'dark', label: 'Dark', hint: 'Obsidian #0B0F17 low-glare theme', icon: Moon },
                    { id: 'system', label: 'System', hint: 'Match OS appearance automatically', icon: Monitor },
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
                      'flex cursor-pointer flex-col gap-1.5 rounded-lg border p-3.5 text-left transition-colors',
                      theme === opt.id ? 'border-primary bg-primary/5' : 'border-border bg-background hover:bg-secondary/50'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <opt.icon className={cn('size-4', theme === opt.id && 'text-primary')} />
                      {theme === opt.id && <CheckCircle2 className="size-4 text-primary" />}
                    </div>
                    <p className="text-sm font-medium text-foreground">{opt.label}</p>
                    <p className="text-xs text-muted-foreground">{opt.hint}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">Strict Safe Mode on Public URLs</p>
                  <p className="text-xs text-muted-foreground">Blocks DELETE/PUT/PATCH mutations, payments, logouts, and private DNS ranges.</p>
                </div>
                <Switch
                  checked={prefs.strictSafeMode}
                  onCheckedChange={(v) => updatePref('strictSafeMode', v, 'Updated Safe Mode guard')}
                />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">Automatic Secret Redaction</p>
                  <p className="text-xs text-muted-foreground">Masks matched tokens/keys and excludes .env files during CLI repo scans.</p>
                </div>
                <Switch
                  checked={prefs.redactSecrets}
                  onCheckedChange={(v) => updatePref('redactSecrets', v, 'Updated secret redaction')}
                />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">Persist Screenshot Artifacts (30-day TTL)</p>
                  <p className="text-xs text-muted-foreground">Expired artifacts are automatically purged from Neon PostgreSQL.</p>
                </div>
                <Switch
                  checked={prefs.storeScreenshots}
                  onCheckedChange={(v) => updatePref('storeScreenshots', v, 'Updated screenshot retention')}
                />
              </div>
            </div>
          )}

          {activeTab === 'account' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-background p-4 space-y-2 text-xs">
                <p className="text-sm font-semibold text-foreground">Operator Session &amp; API Credentials</p>
                <p className="text-muted-foreground">
                  Provider credentials (<code className="font-mono text-[11px]">DATABASE_URL</code>, <code className="font-mono text-[11px]">NVIDIA_API_KEY</code>, <code className="font-mono text-[11px]">OPENROUTER_API_KEY</code>) stay strictly server-side in <code className="font-mono text-[11px]">.env.local</code> and are never exposed to client JS.
                </p>
                <div className="pt-2">
                  <Link href="/app/cli" className="font-medium text-primary hover:underline">
                    Manage CLI Device Pairing (PROBE-XXXX) →
                  </Link>
                </div>
              </div>

              <div className="grid gap-3 xl:grid-cols-3">
                <div className="min-w-0 rounded-lg border border-border bg-background p-4">
                  <p className="text-xs text-muted-foreground">Logged Worker Runs</p>
                  <p className="tabular mt-1 font-mono text-lg xl:text-xl font-semibold text-foreground truncate">
                    {health?.usage?.totalRunsLogged ?? 0}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-4">
                  <p className="text-xs text-muted-foreground">Total AI Tokens</p>
                  <p className="tabular mt-1 font-mono text-lg xl:text-xl font-semibold text-foreground truncate">
                    {(health?.usage?.totalInputTokens ?? 0) + (health?.usage?.totalOutputTokens ?? 0)}
                  </p>
                </div>
                <div className="min-w-0 rounded-lg border border-border bg-background p-4">
                  <p className="text-xs text-muted-foreground">Estimated COGS (USD)</p>
                  <p className="tabular mt-1 font-mono text-lg xl:text-xl font-semibold text-primary truncate">
                    ${(health?.estimatedCostUsd ?? 0).toFixed(4)}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-foreground">Workspace Beta Envelope</p>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {runs.length} / 100 runs recorded
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${Math.min(100, runs.length)}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Cloud scan endpoint limits: 20 req/min (<code className="font-mono text-[10px]">POST /api/runs</code>) · 30 req/min (<code className="font-mono text-[10px]">POST /api/cli/telemetry</code>) · 15 req/min GitHub review · max 3 concurrent browsers.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'export' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-background p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-foreground">Full Workspace JSON Bundle</p>
                  <p className="text-xs text-muted-foreground">Includes all {projects.length} project(s) and {runs.length} audit run summaries.</p>
                </div>
                <Button type="button" onClick={exportJson} disabled={exporting} className="h-9 bg-primary text-xs text-primary-foreground">
                  <Download className="size-3.5" /> Export JSON
                </Button>
              </div>

              <div className="rounded-lg border border-border bg-background p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-foreground">Audit History Spreadsheet (CSV)</p>
                  <p className="text-xs text-muted-foreground">Tabular CSV export of run IDs, URLs, modes, statuses, scores, and timestamps.</p>
                </div>
                <Button type="button" variant="outline" onClick={exportCsv} disabled={exporting} className="h-9 text-xs">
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
    <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Loading settings...</div>}>
      <SettingsInner />
    </Suspense>
  );
}
