'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Download,
  Gauge,
  Laptop,
  Monitor,
  Moon,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
} from 'lucide-react';

import type { R2Project, R2Run } from '@/components/probe/r2-shell';
import { useTheme, type Theme } from '@/components/theme-provider';
import { Switch } from '@/components/ui/switch';
import { DEFAULT_PREFERENCES, usePreferences } from '@/lib/probe/preferences';
import { cn } from '@/lib/utils';

type TabId = 'workspace' | 'devices' | 'ai' | 'usage' | 'appearance' | 'privacy';

const TABS: Array<{ id: TabId; label: string; icon: typeof Laptop }> = [
  { id: 'workspace', label: 'This workspace', icon: Laptop },
  { id: 'devices', label: 'CLI & Devices', icon: Terminal },
  { id: 'ai', label: 'AI engines', icon: Sparkles },
  { id: 'usage', label: 'Usage & spend', icon: Gauge },
  { id: 'appearance', label: 'Appearance', icon: Monitor },
  { id: 'privacy', label: 'Privacy', icon: ShieldCheck },
];

function SettingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = usePreferences();

  const rawTab = (searchParams?.get('tab') ?? 'appearance') as TabId;
  const activeTab: TabId = TABS.some((t) => t.id === rawTab) ? rawTab : 'appearance';

  const [query, setQuery] = useState('');
  const [projects, setProjects] = useState<R2Project[]>([]);
  const [runs, setRuns] = useState<R2Run[]>([]);
  const [health, setHealth] = useState<{ db: string; gemini: boolean; openRouter: boolean }>({
    db: 'checking',
    gemini: false,
    openRouter: false,
  });

  useEffect(() => {
    fetch('/api/projects')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { projects?: R2Project[] } | null) => {
        if (d?.projects) setProjects(d.projects);
      })
      .catch(() => {});
    fetch('/api/runs')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { runs?: R2Run[] } | null) => {
        if (d?.runs) setRuns(d.runs);
      })
      .catch(() => {});
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { database?: string; ai?: { geminiConfigured?: boolean; openRouterConfigured?: boolean } } | null) => {
        if (d) {
          setHealth({
            db: d.database ?? 'unknown',
            gemini: Boolean(d.ai?.geminiConfigured),
            openRouter: Boolean(d.ai?.openRouterConfigured),
          });
        }
      })
      .catch(() => {});
  }, []);

  const visibleTabs = TABS.filter(
    (t) => !query.trim() || t.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  function selectTab(next: TabId) {
    router.replace(next === 'appearance' ? '/app/settings' : `/app/settings?tab=${next}`);
  }

  return (
    <div className="mx-auto max-w-4xl p-6 sm:p-8">
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Workspace configuration, AI engines, theme, and privacy guarantees.
        </p>
      </div>

      {/* r2 Two-Pane Searchable Settings Surface (Screenshots 10460–10470, 10481) */}
      <div className="grid min-h-[460px] overflow-hidden rounded-2xl border border-border bg-card shadow-soft sm:grid-cols-[210px_minmax(0,1fr)]">
        <nav className="border-b border-border bg-sidebar p-3 space-y-3 sm:border-r sm:border-b-0">
          <div className="flex h-8 items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-xs text-muted-foreground">
            <Search className="size-3.5 shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings"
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
                    ? 'bg-sidebar-accent font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground'
                )}
              >
                <t.icon className="size-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </nav>

        <div className="p-6 space-y-5">
          {activeTab === 'workspace' && (
            <>
              <div>
                <h2 className="text-base font-semibold tracking-tight">This workspace</h2>
                <p className="text-xs text-muted-foreground">Live storage &amp; database health.</p>
              </div>
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background text-sm">
                <div className="flex items-center justify-between px-4 py-3.5">
                  <span>PostgreSQL</span>
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className={cn('size-1.5 rounded-full', health.db === 'connected' ? 'bg-success' : 'bg-warning')} />
                    {health.db === 'connected' ? 'Neon PG connected' : health.db}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3.5">
                  <span>Saved sites</span>
                  <span className="font-mono text-xs text-muted-foreground">{projects.length}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-3.5">
                  <span>Persisted runs</span>
                  <span className="font-mono text-xs text-muted-foreground">{runs.length}</span>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-border bg-background px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium">Reset local UI preferences</p>
                  <p className="text-xs text-muted-foreground">Restore default scan depth, device flags, and theme.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPrefs(DEFAULT_PREFERENCES)}
                  className="cursor-pointer rounded-full border border-border px-3.5 py-1.5 text-xs font-medium hover:bg-surface"
                >
                  Reset
                </button>
              </div>
            </>
          )}

          {activeTab === 'devices' && (
            <>
              <div>
                <h2 className="text-base font-semibold tracking-tight">CLI &amp; Devices</h2>
                <p className="text-xs text-muted-foreground">Run Playwright locally against localhost without tunnels.</p>
              </div>
              <div className="rounded-2xl border border-border bg-background p-4 space-y-3 text-sm">
                <p className="font-medium">Probe CLI</p>
                <code className="block rounded-xl bg-surface px-3 py-2 font-mono text-xs text-foreground">
                  npx @probe/cli scan http://localhost:3000 --upload
                </code>
                <Link href="/app/cli" className="inline-block text-xs font-medium underline underline-offset-4">
                  Open full CLI instructions →
                </Link>
              </div>
            </>
          )}

          {activeTab === 'ai' && (
            <>
              <div>
                <h2 className="text-base font-semibold tracking-tight">AI engines</h2>
                <p className="text-xs text-muted-foreground">Grounded visual &amp; diagnostic reasoning providers.</p>
              </div>
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background text-sm">
                <div className="flex items-center justify-between px-4 py-3.5">
                  <div>
                    <p className="font-medium">Google Gemini</p>
                    <p className="text-xs text-muted-foreground">gemini-2.5-flash · Vision Critic</p>
                  </div>
                  <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', health.gemini ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>
                    {health.gemini ? 'Ready' : 'Not set'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3.5">
                  <div>
                    <p className="font-medium">OpenRouter</p>
                    <p className="text-xs text-muted-foreground">Secondary multi-model route</p>
                  </div>
                  <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', health.openRouter ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>
                    {health.openRouter ? 'Ready' : 'Not set'}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-border bg-background px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium">Include AI visual suggestions by default</p>
                  <p className="text-xs text-muted-foreground">Always anchored to screenshots or DOM evidence.</p>
                </div>
                <Switch checked={prefs.aiSuggestions} onCheckedChange={(v) => setPrefs({ aiSuggestions: v })} />
              </div>
            </>
          )}

          {activeTab === 'usage' && (
            <>
              <div>
                <h2 className="text-base font-semibold tracking-tight">Usage &amp; spend</h2>
                <p className="text-xs text-muted-foreground">Estimated COGS across persisted runs.</p>
              </div>
              <div className="rounded-2xl border border-border bg-background p-5">
                <p className="text-xs text-muted-foreground">Estimated run spend</p>
                <p className="mt-1 text-4xl font-semibold tracking-tight tabular">${(runs.length * 0.015).toFixed(2)}</p>
                <p className="mt-1 text-xs text-muted-foreground">{runs.length} runs stored in Neon PostgreSQL</p>
              </div>
            </>
          )}

          {activeTab === 'appearance' && (
            <>
              <div>
                <h2 className="text-base font-semibold tracking-tight">Appearance</h2>
                <p className="text-xs text-muted-foreground">Calm warm-stone light and obsidian dark themes.</p>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-border bg-background px-4 py-3.5">
                <span className="text-sm font-medium">Theme</span>
                <div className="inline-flex rounded-full border border-border bg-surface p-0.5">
                  {(['system', 'light', 'dark'] as Theme[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTheme(m)}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs capitalize transition-colors',
                        theme === m ? 'bg-background font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {m === 'light' ? <Sun className="size-3" /> : m === 'dark' ? <Moon className="size-3" /> : <Monitor className="size-3" />}
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-border bg-background px-4 py-3.5">
                <div>
                  <p className="text-sm font-medium">Automatic secret redaction</p>
                  <p className="text-xs text-muted-foreground">Scrub sensitive keys &amp; auth headers before persisting artifacts.</p>
                </div>
                <Switch checked={prefs.redactSecrets} onCheckedChange={(v) => setPrefs({ redactSecrets: v })} />
              </div>
            </>
          )}

          {activeTab === 'privacy' && (
            <>
              <div>
                <h2 className="text-base font-semibold tracking-tight">Privacy &amp; Safe Mode</h2>
                <p className="text-xs text-muted-foreground">Core safety boundaries.</p>
              </div>
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background text-xs text-muted-foreground">
                <div className="px-4 py-3">✓ Cloud scans block private IPv4/IPv6, loopback, and cloud metadata SSRF ranges.</div>
                <div className="px-4 py-3">✓ Safe Mode avoids destructive actions and external form submissions.</div>
                <div className="px-4 py-3">✓ Localhost audits via CLI never expose local ports to the public internet.</div>
                <div className="px-4 py-3">✓ Source code is never uploaded in bulk; `--local-only` skips uploads entirely.</div>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-border bg-background px-4 py-3.5">
                <span className="text-xs font-medium">Export Neon workspace snapshot</span>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), projects, runs }, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `probe-export-${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-surface"
                >
                  <Download className="size-3.5" /> Download JSON
                </button>
              </div>
            </>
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
