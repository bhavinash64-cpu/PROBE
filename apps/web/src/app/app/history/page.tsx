'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  GitCompareArrows,
  Globe,
  History,
  Lock,
  Minus,
  Play,
  Plus,
  Search,
  Terminal,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { Checkbox } from '@/components/ui/checkbox';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { copyTextReliable } from '@/lib/probe/clipboard';
import { formatDateTime, formatDuration, stripScheme } from '@/lib/probe/format';
import {
  useWorkspaceInvalidate,
  useWorkspaceProjects,
  useWorkspaceRuns,
} from '@/lib/probe/queries';
import { useVaultState } from '@/lib/probe/vault';
import type { WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

const CAT_LABEL: Record<string, string> = {
  reliability: 'Reliability',
  ui_ux: 'UI / UX',
  performance: 'Performance',
  security: 'Security',
  seo_a11y: 'SEO & A11y',
};

function DeltaBadge({ before, after }: { before: number | null; after: number | null }) {
  if (before === null || after === null) {
    return <span className="text-xs text-muted-foreground">Not Tested</span>;
  }
  const diff = after - before;
  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
        <Minus className="size-3" /> 0 pts
      </span>
    );
  }
  const better = diff > 0;
  const Icon = diff > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={cn('tabular inline-flex items-center gap-0.5 font-mono text-xs font-semibold', better ? 'text-success' : 'text-destructive')}>
      <Icon className="size-3" />
      {diff > 0 ? `+${diff}` : diff} pts
    </span>
  );
}

function runDuration(r: WorkspaceRun): string {
  if (!r.completedAt) return '—';
  const sec = Math.max(1, Math.round((Date.parse(r.completedAt) - Date.parse(r.startedAt)) / 1000));
  return formatDuration(sec);
}

function HistoryInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: runs = [], isLoading: rLoading } = useWorkspaceRuns();
  const { data: projects = [], isLoading: pLoading } = useWorkspaceProjects();
  const invalidateWorkspace = useWorkspaceInvalidate();
  const { vault, hasPin, archiveRun, unarchiveRun, lockRun, purgeRun } = useVaultState();
  const loading = rLoading || pLoading;
  const [search, setSearch] = useState('');
  const [viewFilter, setViewFilter] = useState<'active' | 'archived'>('active');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'running' | 'failed'>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [diffDetail, setDiffDetail] = useState<{
    categoryDeltas?: Array<{ category: string; before: number | null; after: number | null; delta: number | null }>;
    resolvedIssues: Array<{ id: string; title: string; severity: string }>;
    regressedIssues: Array<{ id: string; title: string; severity: string }>;
    persistingCount: number;
    screenshotPairs?: Array<{ viewport: 'desktop' | 'tablet' | 'mobile'; beforeUrl: string | null; afterUrl: string | null }>;
  } | null>(null);
  const [diffViewport, setDiffViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [sliderPos, setSliderPos] = useState(50);

  const projectFilter = searchParams?.get('project') ?? 'all';
  const openCompareParam = searchParams?.get('tab') === 'compare';

  // Auto-open Before/After Compare when opened via sidebar Compare tab (?tab=compare)
  useEffect(() => {
    if (!openCompareParam || loading) return;
    const completed = runs.filter((r) => r.status === 'completed');
    if (completed.length >= 2) {
      // Prefer two completed runs on the same target URL for meaningful diff
      const byUrl = new Map<string, WorkspaceRun[]>();
      for (const r of completed) {
        const key = stripScheme(r.targetUrl).replace(/\/$/, '').toLowerCase();
        const arr = byUrl.get(key) ?? [];
        arr.push(r);
        byUrl.set(key, arr);
      }
      const samePair = Array.from(byUrl.values()).find((arr) => arr.length >= 2);
      const pair = samePair ? samePair.slice(0, 2) : completed.slice(0, 2);
      setSelected(pair.map((r) => r.id));
      setComparing(true);
    } else {
      toast.info('Run at least 2 completed audits to compare before/after scores.');
    }
  }, [openCompareParam, loading, runs]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const lockedSet = new Set(vault.lockedRunIds);
    const archivedSet = new Set(vault.archivedRunIds);
    return runs.filter((r) => {
      if (lockedSet.has(r.id)) return false;
      const isArchived = archivedSet.has(r.id);
      if (viewFilter === 'active' && isArchived) return false;
      if (viewFilter === 'archived' && !isArchived) return false;
      if (projectFilter !== 'all' && r.projectId !== projectFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q && !`${r.id} ${r.targetUrl} ${r.executionMode}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [runs, vault.lockedRunIds, vault.archivedRunIds, viewFilter, projectFilter, statusFilter, search]);

  function toggleSelect(id: string) {
    setSelected((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 2 ? [cur[1] ?? id, id] : [...cur, id]
    );
  }

  async function handleDeleteRun(id: string) {
    const res = await fetch(`/api/runs/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) {
      toast.error('Failed to remove audit run');
      return;
    }
    purgeRun(id);
    await invalidateWorkspace();
    setSelected((cur) => cur.filter((x) => x !== id));
    toast.success('Run deleted');
  }

  const pair = selected
    .map((id) => runs.find((r) => r.id === id))
    .filter((r): r is WorkspaceRun => r !== undefined)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const [older, newer] = pair;
  const olderId = older?.id ?? '';
  const newerId = newer?.id ?? '';

  useEffect(() => {
    if (!comparing || !olderId || !newerId) {
      setDiffDetail(null);
      setCompareError(null);
      setCompareLoading(false);
      return;
    }
    let active = true;
    setCompareLoading(true);
    setCompareError(null);
    fetch(`/api/runs/compare?before=${encodeURIComponent(olderId)}&after=${encodeURIComponent(newerId)}`)
      .then(async (r) => {
        const d = (await r.json().catch(() => null)) as {
          comparison?: Omit<NonNullable<typeof diffDetail>, 'screenshotPairs'>;
          screenshotPairs?: NonNullable<typeof diffDetail>['screenshotPairs'];
          message?: string;
        } | null;
        if (!active) return;
        if (!r.ok || !d?.comparison) {
          setCompareError(d?.message ?? 'Detailed category delta unavailable for one of these runs.');
          setDiffDetail(null);
          return;
        }
        const pairs = d.screenshotPairs ?? [];
        setDiffDetail({ ...d.comparison, screenshotPairs: pairs });
        if (pairs.length > 0 && !pairs.some((p) => p.viewport === diffViewport)) {
          setDiffViewport(pairs[0]!.viewport);
        }
        setSliderPos(50);
      })
      .catch(() => {
        if (active) setCompareError('Unable to reach comparison endpoint.');
      })
      .finally(() => {
        if (active) setCompareLoading(false);
      });
    return () => {
      active = false;
    };
  }, [comparing, olderId, newerId]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-foreground">Scan History</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Persisted audits from Neon PostgreSQL. Select any two completed runs for Before/After comparison.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={selected.length !== 2}
            onClick={() => setComparing(true)}
            className={cn(
              'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-opacity',
              selected.length === 2
                ? 'bg-primary text-primary-foreground hover:opacity-90'
                : 'border border-border bg-card text-muted-foreground opacity-60 cursor-not-allowed'
            )}
          >
            <GitCompareArrows className="size-3.5" />
            Compare {selected.length > 0 ? `(${selected.length}/2)` : 'Runs'}
          </button>

          <Link
            href="/app/new-scan"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-secondary"
          >
            <Plus className="size-3.5" /> New Scan
          </Link>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-card px-3 text-xs sm:w-64">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search site or run ID..."
            className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
          />
        </div>

        <div className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-xs">
          {(['active', 'archived'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setViewFilter(v)}
              className={cn(
                'cursor-pointer rounded-md px-3 py-1 capitalize transition-colors',
                viewFilter === v ? 'bg-card font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {v === 'archived' ? `Archived (${vault.archivedRunIds.length})` : 'Active'}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-xs">
          {(['all', 'completed', 'running', 'failed'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={cn(
                'cursor-pointer rounded-md px-3 py-1 capitalize transition-colors',
                statusFilter === s ? 'bg-card font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {s}
            </button>
          ))}
        </div>

        {projects.length > 0 && (
          <select
            value={projectFilter}
            onChange={(e) => {
              const v = e.target.value;
              router.replace(v === 'all' ? '/app/history' : `/app/history?project=${encodeURIComponent(v)}`);
            }}
            aria-label="Filter by site"
            className="h-9 rounded-md border border-input bg-card px-3 text-xs text-foreground outline-hidden"
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}

        {/* Inline SVG Score Trend Sparkline */}
        {(() => {
          const scored = visible
            .filter((r): r is WorkspaceRun & { overallScore: number } => r.overallScore !== null)
            .slice(0, 12)
            .reverse();
          if (scored.length < 2) return null;
          const w = 104;
          const h = 24;
          const pts = scored
            .map((r, i) => {
              const x = (i / Math.max(scored.length - 1, 1)) * (w - 4) + 2;
              const y = h - 3 - (Math.max(0, Math.min(100, r.overallScore)) / 100) * (h - 6);
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(' ');
          const latest = scored[scored.length - 1]!.overallScore;
          return (
            <div className="ml-auto hidden sm:inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-[11px]">
              <span className="font-mono text-muted-foreground">Trend</span>
              <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="Score trend sparkline">
                <polyline
                  fill="none"
                  stroke={latest >= 85 ? '#027A48' : latest >= 65 ? '#B54708' : '#D92D20'}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={pts}
                />
              </svg>
              <span className="font-mono font-semibold text-foreground">{latest}</span>
            </div>
          );
        })()}
      </div>

      {/* Audit Table */}
      {loading ? (
        <div className="py-20 text-center text-xs text-muted-foreground">Loading scan history...</div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center space-y-3">
          <History className="mx-auto size-8 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">No scans match these filters</h3>
          <p className="text-xs text-muted-foreground">Run a Safe Mode cloud scan or upload a Local CLI inspection.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-soft">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-secondary/50 text-muted-foreground">
              <tr>
                <th className="w-9 px-2.5 py-2.5" aria-label="Select for comparison" />
                <th className="px-3 py-2.5 font-medium">Site</th>
                <th className="hidden sm:table-cell px-3 py-2.5 font-medium">Mode</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Score</th>
                <th className="hidden xl:table-cell px-3 py-2.5 font-medium">Duration</th>
                <th className="hidden lg:table-cell px-3 py-2.5 font-medium">Timestamp</th>
                <th className="px-3 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((r) => {
                const isCli = r.executionMode === 'local_cli';
                const checked = selected.includes(r.id);
                return (
                  <ContextMenu key={r.id}>
                    <ContextMenuTrigger asChild>
                      <tr className="hover:bg-secondary/40 transition-colors">
                        <td className="px-2 py-2">
                          <div className="inline-flex min-h-9 min-w-9 items-center justify-center md:min-h-0 md:min-w-0">
                            <Checkbox
                              checked={checked}
                              disabled={r.status !== 'completed'}
                              onCheckedChange={() => toggleSelect(r.id)}
                              aria-label={`Select run ${r.id}`}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-2.5 max-w-[190px] lg:max-w-[240px]">
                          <Link href={`/app/reports/${encodeURIComponent(r.id)}`} className="block truncate font-semibold text-foreground hover:text-primary">
                            {stripScheme(r.targetUrl)}
                          </Link>
                          <p className="truncate font-mono text-[10.5px] text-muted-foreground">{r.id}</p>
                        </td>
                        <td className="hidden sm:table-cell px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10.5px]">
                            {isCli ? <Terminal className="size-3" /> : <Globe className="size-3" />}
                            {isCli ? 'CLI' : 'Cloud'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 capitalize font-mono whitespace-nowrap">
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[10.5px]',
                              r.status === 'completed'
                                ? 'bg-success/10 text-success'
                                : r.status === 'running'
                                  ? 'bg-primary/10 text-primary'
                                  : r.status === 'failed'
                                    ? 'bg-destructive/10 text-destructive'
                                    : 'bg-secondary text-muted-foreground'
                            )}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 tabular font-mono font-semibold whitespace-nowrap">
                          <span
                            className={cn(
                              r.overallScore === null
                                ? 'text-muted-foreground'
                                : r.overallScore >= 85
                                  ? 'text-success'
                                  : r.overallScore >= 65
                                    ? 'text-warning'
                                    : 'text-destructive'
                            )}
                          >
                            {r.overallScore === null ? '—' : `${r.overallScore}/100`}
                          </span>
                        </td>
                        <td className="hidden xl:table-cell px-3 py-2.5 tabular font-mono text-muted-foreground whitespace-nowrap">{runDuration(r)}</td>
                        <td className="hidden lg:table-cell px-3 py-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                          {formatDateTime(r.startedAt)}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              href={`/app/reports/${encodeURIComponent(r.id)}`}
                              className="inline-flex h-10 md:h-7 items-center gap-1 rounded border border-border bg-background px-3 md:px-2.5 font-medium text-foreground hover:bg-secondary"
                            >
                              Open <ChevronRight className="size-3" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                if (viewFilter === 'archived') {
                                  unarchiveRun(r.id);
                                  toast.success('Restored run to Active');
                                } else {
                                  archiveRun(r.id);
                                  toast.success('Archived run');
                                }
                              }}
                              title={viewFilter === 'archived' ? 'Restore from archive' : 'Archive run'}
                              aria-label={viewFilter === 'archived' ? `Restore ${r.id}` : `Archive ${r.id}`}
                              className="inline-flex size-10 md:size-7 cursor-pointer items-center justify-center rounded border border-border text-muted-foreground hover:text-primary"
                            >
                              {viewFilter === 'archived' ? (
                                <ArchiveRestore className="size-3.5" />
                              ) : (
                                <Archive className="size-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRun(r.id)}
                              aria-label={`Delete run ${r.id}`}
                              className="inline-flex size-10 md:size-7 cursor-pointer items-center justify-center rounded border border-border text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    </ContextMenuTrigger>
                    <ContextMenuContent className="w-52">
                      <ContextMenuItem onSelect={() => router.push(`/app/reports/${encodeURIComponent(r.id)}`)}>
                        <ChevronRight className="mr-2 size-3.5" /> Open Report
                      </ContextMenuItem>
                      {!isCli && (
                        <ContextMenuItem onSelect={() => router.push(`/app/live?url=${encodeURIComponent(r.targetUrl)}`)}>
                          <Play className="mr-2 size-3.5 text-primary" /> Re-run 6-Agent Swarm
                        </ContextMenuItem>
                      )}
                      <ContextMenuItem
                        onSelect={async () => {
                          const shareUrl = `${window.location.origin}/r/${encodeURIComponent(r.id)}`;
                          const ok = await copyTextReliable(shareUrl);
                          if (ok) toast.success('Copied shareable scorecard URL');
                          else toast.error('Copy failed');
                        }}
                      >
                        <Copy className="mr-2 size-3.5" /> Copy Share Link
                      </ContextMenuItem>
                      {r.status === 'completed' && (
                        <ContextMenuItem onSelect={() => toggleSelect(r.id)}>
                          <GitCompareArrows className="mr-2 size-3.5" />
                          {checked ? 'Remove from Compare' : 'Select for Compare'}
                        </ContextMenuItem>
                      )}
                      <ContextMenuItem
                        onSelect={() => {
                          if (!hasPin) {
                            toast.info('Open Locker Folder in the sidebar to create a passcode first.');
                            return;
                          }
                          lockRun(r.id);
                          toast.success('Moved into Locker Folder');
                        }}
                      >
                        <Lock className="mr-2 size-3.5 text-primary" /> Move to Locker
                      </ContextMenuItem>
                      <ContextMenuItem
                        onSelect={() => {
                          if (viewFilter === 'archived') {
                            unarchiveRun(r.id);
                            toast.success('Restored run');
                          } else {
                            archiveRun(r.id);
                            toast.success('Archived run');
                          }
                        }}
                      >
                        {viewFilter === 'archived' ? (
                          <>
                            <ArchiveRestore className="mr-2 size-3.5" /> Restore from Archive
                          </>
                        ) : (
                          <>
                            <Archive className="mr-2 size-3.5" /> Archive Run
                          </>
                        )}
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem className="text-destructive focus:text-destructive" onSelect={() => void handleDeleteRun(r.id)}>
                        <Trash2 className="mr-2 size-3.5" /> Delete Run
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Before / After Comparison Dialog */}
      <Dialog open={comparing} onOpenChange={setComparing}>
        <DialogContent className="max-w-3xl max-h-[86vh] overflow-y-auto bg-card p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Before &amp; After Run Comparison</DialogTitle>
            <DialogDescription className="text-xs">
              Real score delta, category shifts, resolved findings, and new regressions across the two selected completed runs.
            </DialogDescription>
          </DialogHeader>
          {older && newer ? (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-secondary/40 p-3.5">
                  <p className="text-[11px] font-medium uppercase text-muted-foreground">Before</p>
                  <p className="mt-1 truncate font-mono text-xs text-foreground">{stripScheme(older.targetUrl)}</p>
                  <p className="tabular mt-2 font-mono text-2xl font-semibold">
                    {older.overallScore === null ? 'Not Tested' : `${older.overallScore}/100`}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">{formatDateTime(older.startedAt)}</p>
                </div>
                <div className="rounded-lg border border-border bg-secondary/40 p-3.5">
                  <p className="text-[11px] font-medium uppercase text-muted-foreground">After</p>
                  <p className="mt-1 truncate font-mono text-xs text-foreground">{stripScheme(newer.targetUrl)}</p>
                  <p className="tabular mt-2 font-mono text-2xl font-semibold">
                    {newer.overallScore === null ? 'Not Tested' : `${newer.overallScore}/100`}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">{formatDateTime(newer.startedAt)}</p>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/60 px-4 py-3">
                <span className="text-xs font-semibold text-foreground">Net Score Change</span>
                <DeltaBadge before={older.overallScore} after={newer.overallScore} />
              </div>

              {compareLoading ? (
                <div className="rounded-lg border border-border bg-background p-4 text-center text-xs text-muted-foreground">
                  Loading category breakdown &amp; issue diffs...
                </div>
              ) : compareError ? (
                <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
                  {compareError}
                </div>
              ) : null}

              {diffDetail?.categoryDeltas && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {diffDetail.categoryDeltas.map((cd) => (
                    <div key={cd.category} className="rounded-lg border border-border bg-background p-2.5 text-xs">
                      <p className="font-medium text-muted-foreground truncate">
                        {CAT_LABEL[cd.category] ?? cd.category}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-foreground">
                        {cd.before ?? 'N/T'} → {cd.after ?? 'N/T'}
                      </p>
                      <div className="mt-0.5">
                        <DeltaBadge before={cd.before} after={cd.after} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {diffDetail && (
                <div className="space-y-3 rounded-lg border border-border bg-background p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                    <span className="text-success font-semibold">✓ {diffDetail.resolvedIssues.length} Resolved</span>
                    <span className="text-destructive font-semibold">! {diffDetail.regressedIssues.length} Regressed</span>
                    <span className="text-muted-foreground">{diffDetail.persistingCount} Unchanged</span>
                  </div>
                  {diffDetail.resolvedIssues.length > 0 && (
                    <div className="border-t border-border pt-2">
                      <p className="font-semibold text-success">Resolved Findings:</p>
                      <ul className="mt-1 space-y-1 text-muted-foreground">
                        {diffDetail.resolvedIssues.slice(0, 6).map((iss) => (
                          <li key={iss.id} className="truncate">• {iss.title}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {diffDetail.regressedIssues.length > 0 && (
                    <div className="border-t border-border pt-2">
                      <p className="font-semibold text-destructive">New Regressions:</p>
                      <ul className="mt-1 space-y-1 text-muted-foreground">
                        {diffDetail.regressedIssues.slice(0, 6).map((iss) => (
                          <li key={iss.id} className="truncate">• {iss.title}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {diffDetail?.screenshotPairs && diffDetail.screenshotPairs.length > 0 && (() => {
                const activePair =
                  diffDetail.screenshotPairs.find((p) => p.viewport === diffViewport) ?? diffDetail.screenshotPairs[0]!;
                return (
                  <div className="space-y-2.5 rounded-lg border border-border bg-background p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-foreground">Visual Screenshot Diff</p>
                        <p className="text-[11px] text-muted-foreground">
                          Drag slider to compare Before (left) vs After (right) layout captures.
                        </p>
                      </div>
                      <div className="flex items-center gap-1 rounded-md border border-border bg-secondary p-0.5">
                        {diffDetail.screenshotPairs.map((pair) => (
                          <button
                            key={pair.viewport}
                            type="button"
                            onClick={() => setDiffViewport(pair.viewport)}
                            className={cn(
                              'cursor-pointer rounded px-2.5 py-1 text-[11px] font-medium capitalize transition-colors',
                              activePair.viewport === pair.viewport
                                ? 'bg-card text-foreground shadow-2xs'
                                : 'text-muted-foreground hover:text-foreground'
                            )}
                          >
                            {pair.viewport}
                          </button>
                        ))}
                      </div>
                    </div>

                    {activePair.beforeUrl && activePair.afterUrl ? (
                      <div className="space-y-2">
                        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-border bg-secondary/40 select-none">
                          <img
                            src={activePair.afterUrl}
                            alt={`After ${activePair.viewport} capture`}
                            className="h-full w-full object-contain object-top"
                          />
                          <div
                            className="absolute inset-0 overflow-hidden"
                            style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                          >
                            <img
                              src={activePair.beforeUrl}
                              alt={`Before ${activePair.viewport} capture`}
                              className="h-full w-full object-contain object-top"
                            />
                          </div>
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary shadow-[0_0_0_1px_rgba(255,255,255,0.6)]"
                            style={{ left: `${sliderPos}%` }}
                          >
                            <div className="absolute top-1/2 -left-3 -translate-y-1/2 rounded-full border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-sm">
                              ↔
                            </div>
                          </div>
                          <span className="pointer-events-none absolute top-2 left-2 rounded bg-background/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground border border-border">
                            BEFORE
                          </span>
                          <span className="pointer-events-none absolute top-2 right-2 rounded bg-primary/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary-foreground">
                            AFTER
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-[11px] text-muted-foreground">Before</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={sliderPos}
                            onChange={(e) => setSliderPos(Number(e.target.value))}
                            aria-label="Before and after visual comparison slider"
                            className="w-full accent-primary cursor-pointer"
                          />
                          <span className="font-mono text-[11px] text-muted-foreground">After</span>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3 text-[11px]">
                        <div className="rounded border border-border bg-secondary/30 p-2 text-center">
                          <p className="mb-1.5 font-mono font-semibold text-muted-foreground">BEFORE</p>
                          {activePair.beforeUrl ? (
                            <img src={activePair.beforeUrl} alt="Before capture" className="mx-auto max-h-48 rounded object-contain" />
                          ) : (
                            <p className="py-10 text-muted-foreground">No screenshot saved for Before run</p>
                          )}
                        </div>
                        <div className="rounded border border-border bg-secondary/30 p-2 text-center">
                          <p className="mb-1.5 font-mono font-semibold text-muted-foreground">AFTER</p>
                          {activePair.afterUrl ? (
                            <img src={activePair.afterUrl} alt="After capture" className="mx-auto max-h-48 rounded object-contain" />
                          ) : (
                            <p className="py-10 text-muted-foreground">No screenshot saved for After run</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="flex justify-end gap-2">
                <Link
                  href={`/app/reports/${encodeURIComponent(newer.id)}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
                >
                  Open Newer Report <ChevronRight className="size-3.5" />
                </Link>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Loading scan history...</div>}>
      <HistoryInner />
    </Suspense>
  );
}
