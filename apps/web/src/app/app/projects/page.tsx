'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ExternalLink,
  FolderKanban,
  Globe,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Search,
  Terminal,
} from 'lucide-react';

import { ProbeMark } from '@/components/probe/logo';
import type { R2Project, R2Run } from '@/components/probe/r2-shell';
import { formatDate, stripScheme } from '@/lib/probe/format';
import { cn } from '@/lib/utils';

type ScopeFilter = 'all' | 'cloud' | 'cli';

export default function ProjectsPage() {
  const [projects, setProjects] = useState<R2Project[]>([]);
  const [runs, setRuns] = useState<R2Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [view, setView] = useState<'cards' | 'list'>('cards');

  useEffect(() => {
    Promise.all([
      fetch('/api/projects').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/runs').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([pData, rData]: [{ projects?: R2Project[] } | null, { runs?: R2Run[] } | null]) => {
        if (pData?.projects) setProjects(pData.projects);
        if (rData?.runs) setRuns(rData.runs);
      })
      .finally(() => setLoading(false));
  }, []);

  const enriched = projects.map((p) => {
    const projectRuns = runs.filter((r) => r.projectId === p.id);
    const latest = projectRuns[0] ?? null;
    const isCli = latest?.executionMode === 'local_cli' || /localhost|127\.0\.0\.1/i.test(p.targetUrl);
    return { ...p, projectRuns, latest, isCli };
  });

  const visible = enriched.filter((p) => {
    if (scope === 'cli' && !p.isCli) return false;
    if (scope === 'cloud' && p.isCli) return false;
    if (query.trim() && !`${p.name} ${p.targetUrl}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 sm:p-8">
      {/* Header row (r2 Screenshots 10441–10442 exact cadence) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Sites &amp; Projects</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Every audited web app or localhost target saved in Neon PostgreSQL.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full border border-border bg-surface p-0.5 text-xs">
            {(
              [
                { id: 'all', label: 'All sites' },
                { id: 'cloud', label: 'Cloud' },
                { id: 'cli', label: 'Local CLI' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={cn(
                  'cursor-pointer rounded-full px-3 py-1 transition-colors',
                  scope === tab.id ? 'bg-background font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Link
            href="/app/new-scan"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-xs font-medium text-background transition-opacity hover:opacity-90"
          >
            <Plus className="size-3.5" /> New audit
          </Link>
        </div>
      </div>

      {/* Filter & View Switcher Bar */}
      <div className="flex items-center gap-2">
        <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-xs sm:max-w-xs">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter sites..."
            className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
          />
        </div>
        <div className="ml-auto inline-flex rounded-full border border-border bg-surface p-0.5">
          <button
            type="button"
            onClick={() => setView('cards')}
            aria-label="Card grid"
            className={cn(
              'flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors',
              view === 'cards' ? 'bg-background text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView('list')}
            aria-label="List view"
            className={cn(
              'flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors',
              view === 'list' ? 'bg-background text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <List className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-20 text-center text-xs text-muted-foreground">Loading sites from Neon PostgreSQL...</div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/50 px-6 py-20 text-center">
          <div className="flex size-11 items-center justify-center rounded-2xl border border-border bg-background shadow-soft">
            <FolderKanban className="size-5 text-muted-foreground" />
          </div>
          <h2 className="mt-4 text-sm font-semibold">
            {projects.length === 0 ? 'No sites audited yet' : 'No sites match this filter'}
          </h2>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            {projects.length === 0
              ? 'Paste any public URL or run npx @probe/cli on localhost to save your first site here.'
              : 'Clear your search query or switch back to All sites.'}
          </p>
          <div className="mt-5 flex items-center gap-2">
            {projects.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setScope('all');
                }}
                className="cursor-pointer rounded-full border border-border bg-background px-4 py-1.5 text-xs font-medium hover:bg-surface"
              >
                Reset filters
              </button>
            ) : (
              <Link
                href="/app/new-scan"
                className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-background hover:opacity-90"
              >
                <Plus className="size-3.5" /> Audit a URL
              </Link>
            )}
          </div>
        </div>
      ) : view === 'cards' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((p) => {
            const score = p.latest?.overallScore ?? null;
            const reportHref = p.latest ? `/app/reports/${encodeURIComponent(p.latest.id)}` : `/app/new-scan?url=${encodeURIComponent(p.targetUrl)}`;
            return (
              <div
                key={p.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-colors hover:border-foreground/25"
              >
                {/* Clean r2 Screenshot-Style Viewport Header (Screenshot 10441) */}
                <Link href={reportHref} className="relative flex h-32 items-center justify-center border-b border-border bg-surface p-4">
                  <div className="flex h-full w-full flex-col justify-between rounded-xl border border-border bg-background p-3 shadow-soft">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
                        {p.isCli ? <Terminal className="size-3" /> : <Globe className="size-3" />}
                        {p.isCli ? 'CLI' : 'Safe Cloud'}
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold',
                          score === null
                            ? 'bg-muted text-muted-foreground'
                            : score >= 85
                              ? 'bg-success/15 text-success'
                              : 'bg-warning/15 text-warning'
                        )}
                      >
                        {score === null ? (p.latest?.status ?? 'Queued') : `${score}/100`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <ProbeMark size={18} className="text-foreground/75" />
                      <span className="truncate font-mono text-xs text-foreground">{stripScheme(p.targetUrl)}</span>
                    </div>
                  </div>
                </Link>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="truncate text-sm font-semibold">{p.name}</h2>
                      <a
                        href={p.targetUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${p.targetUrl}`}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <ExternalLink className="size-3.5" />
                      </a>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {p.projectRuns.length} {p.projectRuns.length === 1 ? 'run' : 'runs'} ·{' '}
                      {p.latest ? formatDate(p.latest.startedAt) : formatDate(p.createdAt)}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <Link
                      href={`/app/history?project=${encodeURIComponent(p.id)}`}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90"
                    >
                      History <ArrowRight className="size-3" />
                    </Link>
                    <Link
                      href={p.isCli ? '/app/cli' : `/app/new-scan?url=${encodeURIComponent(p.targetUrl)}`}
                      className="inline-flex items-center justify-center gap-1 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-surface"
                    >
                      <RefreshCw className="size-3" /> Re-scan
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {visible.map((p) => {
            const score = p.latest?.overallScore ?? null;
            return (
              <div key={p.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm hover:bg-surface/60 transition-colors">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">{stripScheme(p.targetUrl)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    {p.projectRuns.length} runs · {p.latest ? formatDate(p.latest.startedAt) : formatDate(p.createdAt)}
                  </span>
                  <span className={cn('font-mono text-xs font-semibold', score !== null && score >= 85 ? 'text-success' : 'text-foreground')}>
                    {score === null ? (p.latest?.status ?? '—') : `${score}/100`}
                  </span>
                  <Link
                    href={p.latest ? `/app/reports/${encodeURIComponent(p.latest.id)}` : `/app/new-scan?url=${encodeURIComponent(p.targetUrl)}`}
                    className="rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-surface"
                  >
                    Open
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
