'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ExternalLink,
  FolderKanban,
  Globe,
  LayoutGrid,
  List,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Terminal,
} from 'lucide-react';

import { ProbeMark } from '@/components/probe/logo';
import { formatDate, stripScheme } from '@/lib/probe/format';
import type { WorkspaceProject, WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

type ScopeFilter = 'all' | 'cloud' | 'cli';

export default function ProjectsPage() {
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [runs, setRuns] = useState<WorkspaceRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [view, setView] = useState<'cards' | 'table'>('cards');

  useEffect(() => {
    Promise.all([
      fetch('/api/projects').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/runs').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([pData, rData]: [{ projects?: WorkspaceProject[] } | null, { runs?: WorkspaceRun[] } | null]) => {
        if (pData?.projects) setProjects(pData.projects);
        if (rData?.runs) setRuns(rData.runs);
      })
      .finally(() => setLoading(false));
  }, []);

  const enriched = useMemo(() => {
    return projects.map((p) => {
      const projectRuns = runs.filter((r) => r.projectId === p.id);
      const scored = projectRuns.filter((r) => r.overallScore !== null);
      const latest = projectRuns[0] ?? null;
      const latestScore = scored[0]?.overallScore ?? null;
      const prevScore = scored[1]?.overallScore ?? null;
      const trend = latestScore !== null && prevScore !== null ? latestScore - prevScore : null;
      const isCli =
        latest?.executionMode === 'local_cli' || /localhost|127\.0\.0\.1/i.test(p.targetUrl);
      const failedCount = projectRuns.filter((r) => r.status === 'failed').length;
      return { ...p, projectRuns, latest, latestScore, trend, isCli, failedCount };
    });
  }, [projects, runs]);

  const visible = useMemo(() => {
    return enriched.filter((p) => {
      if (scope === 'cli' && !p.isCli) return false;
      if (scope === 'cloud' && p.isCli) return false;
      if (query.trim() && !`${p.name} ${p.targetUrl}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
      return true;
    });
  }, [enriched, scope, query]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-foreground">Sites &amp; Projects</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Tracked web apps and localhost repositories persisted in Neon PostgreSQL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-xs">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'cloud', label: 'Safe Cloud' },
                { id: 'cli', label: 'Local CLI' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={cn(
                  'cursor-pointer rounded-md px-3 py-1 transition-colors',
                  scope === tab.id ? 'bg-card font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Link
            href="/app/new-scan"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90"
          >
            <Plus className="size-3.5" /> New Scan
          </Link>
        </div>
      </div>

      {/* Filter & View Mode Bar */}
      <div className="flex items-center gap-2">
        <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-card px-3 text-xs sm:max-w-xs">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects or URLs..."
            className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
          />
        </div>

        <div className="ml-auto inline-flex rounded-lg border border-border bg-secondary p-0.5">
          <button
            type="button"
            onClick={() => setView('cards')}
            aria-label="Card view"
            className={cn(
              'flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
              view === 'cards' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView('table')}
            aria-label="Table view"
            className={cn(
              'flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
              view === 'table' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <List className="size-3.5" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-20 text-center text-xs text-muted-foreground">Loading projects from Neon PostgreSQL...</div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center space-y-3">
          <FolderKanban className="mx-auto size-8 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">
            {projects.length === 0 ? 'No projects tracked yet' : 'No projects match this filter'}
          </h3>
          <p className="mx-auto max-w-sm text-xs text-muted-foreground">
            {projects.length === 0
              ? 'Run your first Safe Cloud inspection or upload a Localhost CLI scan to populate monitored projects here.'
              : 'Clear your filter search or switch back to All.'}
          </p>
          {projects.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setScope('all');
              }}
              className="inline-flex h-8 cursor-pointer items-center rounded-md border border-border px-3 text-xs font-medium hover:bg-secondary"
            >
              Reset Filters
            </button>
          ) : (
            <Link
              href="/app/new-scan"
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
            >
              <Plus className="size-3.5" /> Inspect First URL
            </Link>
          )}
        </div>
      ) : view === 'cards' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((p) => {
            const reportHref = p.latest
              ? `/app/reports/${encodeURIComponent(p.latest.id)}`
              : `/app/new-scan?url=${encodeURIComponent(p.targetUrl)}`;
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-soft hover:border-primary/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-foreground">
                        {p.isCli ? <Terminal className="size-4" /> : <ProbeMark size={16} accentDot />}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-foreground">{p.name}</h3>
                        <a
                          href={p.targetUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-full items-center gap-1 truncate font-mono text-[11px] text-muted-foreground hover:text-primary"
                        >
                          <span className="truncate">{stripScheme(p.targetUrl)}</span>
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      </div>
                    </div>

                    <span
                      className={cn(
                        'tabular shrink-0 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold',
                        p.latestScore === null
                          ? 'border-border bg-secondary text-muted-foreground'
                          : p.latestScore >= 85
                            ? 'border-success/30 bg-success/10 text-success'
                            : p.latestScore >= 65
                              ? 'border-warning/30 bg-warning/10 text-warning'
                              : 'border-destructive/30 bg-destructive/10 text-destructive'
                      )}
                    >
                      {p.latestScore === null ? (p.latest?.status ?? 'Pending') : `${p.latestScore}/100`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-secondary/50 p-2.5 text-center font-mono text-[11px]">
                    <div>
                      <p className="text-foreground font-semibold">{p.projectRuns.length}</p>
                      <p className="text-muted-foreground">Runs</p>
                    </div>
                    <div>
                      <p className="flex items-center justify-center gap-0.5 font-semibold">
                        {p.trend === null ? (
                          <span className="text-muted-foreground">Baseline</span>
                        ) : p.trend > 0 ? (
                          <span className="text-success inline-flex items-center">
                            <ArrowUpRight className="size-3" />+{p.trend}
                          </span>
                        ) : p.trend < 0 ? (
                          <span className="text-destructive inline-flex items-center">
                            <ArrowDownRight className="size-3" />{p.trend}
                          </span>
                        ) : (
                          <span className="text-muted-foreground inline-flex items-center">
                            <Minus className="size-3" /> 0
                          </span>
                        )}
                      </p>
                      <p className="text-muted-foreground">Trend</p>
                    </div>
                    <div>
                      <p className="text-foreground font-semibold">{formatDate(p.latest?.startedAt ?? p.createdAt)}</p>
                      <p className="text-muted-foreground">Last Run</p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <Link
                    href={reportHref}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md border border-border bg-background text-xs font-medium hover:bg-secondary"
                  >
                    Latest Report <ArrowRight className="size-3" />
                  </Link>
                  <Link
                    href={`/app/history?project=${encodeURIComponent(p.id)}`}
                    className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-secondary"
                  >
                    History
                  </Link>
                  <Link
                    href={p.isCli ? '/app/cli' : `/app/new-scan?url=${encodeURIComponent(p.targetUrl)}`}
                    className="inline-flex h-8 items-center justify-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:opacity-90"
                  >
                    <RefreshCw className="size-3" /> Re-scan
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-soft">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-secondary/50 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Mode</th>
                <th className="px-4 py-3 font-medium">Latest Score</th>
                <th className="px-4 py-3 font-medium">Trend</th>
                <th className="px-4 py-3 font-medium">Runs</th>
                <th className="px-4 py-3 font-medium">Last Audited</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((p) => (
                <tr key={p.id} className="hover:bg-secondary/40 transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-foreground">{p.name}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{stripScheme(p.targetUrl)}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                      {p.isCli ? <Terminal className="size-3" /> : <Globe className="size-3" />}
                      {p.isCli ? 'Local CLI' : 'Safe Cloud'}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular font-mono font-semibold">
                    {p.latestScore === null ? '—' : `${p.latestScore}/100`}
                  </td>
                  <td className="px-4 py-3 tabular font-mono">
                    {p.trend === null ? 'Baseline' : p.trend > 0 ? `+${p.trend}` : p.trend}
                  </td>
                  <td className="px-4 py-3 tabular font-mono">{p.projectRuns.length}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatDate(p.latest?.startedAt ?? p.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <Link
                      href={`/app/history?project=${encodeURIComponent(p.id)}`}
                      className="font-medium text-muted-foreground hover:text-foreground"
                    >
                      History
                    </Link>
                    <Link
                      href={p.isCli ? '/app/cli' : `/app/new-scan?url=${encodeURIComponent(p.targetUrl)}`}
                      className="font-medium text-primary hover:underline"
                    >
                      Re-scan
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
