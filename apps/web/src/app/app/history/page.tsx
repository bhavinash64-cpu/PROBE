'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  GitCompareArrows,
  Globe,
  History,
  Minus,
  Plus,
  Terminal,
} from 'lucide-react';

import type { R2Project, R2Run } from '@/components/probe/r2-shell';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import { cn } from '@/lib/utils';

function DeltaBadge({ before, after }: { before: number | null; after: number | null }) {
  if (before === null || after === null) {
    return <span className="text-xs text-muted-foreground">Not comparable</span>;
  }
  const diff = after - before;
  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <Minus className="size-3" /> 0 pts
      </span>
    );
  }
  const better = diff > 0;
  const Icon = diff > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={cn('inline-flex items-center gap-0.5 font-mono text-xs font-semibold', better ? 'text-success' : 'text-destructive')}>
      <Icon className="size-3" />
      {Math.abs(diff)} pts
    </span>
  );
}

function HistoryInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [runs, setRuns] = useState<R2Run[]>([]);
  const [projects, setProjects] = useState<R2Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [diffDetail, setDiffDetail] = useState<{
    resolvedIssues: Array<{ id: string; title: string; severity: string }>;
    regressedIssues: Array<{ id: string; title: string; severity: string }>;
    persistingCount: number;
  } | null>(null);

  const projectFilter = searchParams?.get('project') ?? 'all';
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'queued' | 'failed'>('all');

  useEffect(() => {
    Promise.all([
      fetch('/api/runs').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/projects').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([rData, pData]: [{ runs?: R2Run[] } | null, { projects?: R2Project[] } | null]) => {
        if (rData?.runs) setRuns(rData.runs);
        if (pData?.projects) setProjects(pData.projects);
      })
      .finally(() => setLoading(false));
  }, []);

  const visible = runs.filter((r) => {
    if (projectFilter !== 'all' && r.projectId !== projectFilter) return false;
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    return true;
  });

  function toggle(id: string) {
    setSelected((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 2 ? [cur[1] ?? id, id] : [...cur, id]
    );
  }

  const pair = selected
    .map((id) => runs.find((r) => r.id === id))
    .filter((r): r is R2Run => r !== undefined)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const [older, newer] = pair;
  const olderId = older?.id ?? '';
  const newerId = newer?.id ?? '';

  useEffect(() => {
    if (!comparing || !olderId || !newerId) {
      setDiffDetail(null);
      return;
    }
    fetch(`/api/runs/compare?before=${encodeURIComponent(olderId)}&after=${encodeURIComponent(newerId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { comparison?: typeof diffDetail } | null) => {
        setDiffDetail(d?.comparison ?? null);
      })
      .catch(() => setDiffDetail(null));
  }, [comparing, olderId, newerId]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 sm:p-8">
      {/* Header row (r2 Screenshot 10457 clean list/filter style) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Run history</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Persisted audits from Neon PostgreSQL. Check any two runs to compare score progress.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={selected.length !== 2}
            onClick={() => setComparing(true)}
            className={cn(
              'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-opacity',
              selected.length === 2
                ? 'bg-foreground text-background hover:opacity-90'
                : 'border border-border bg-card text-muted-foreground opacity-60 cursor-not-allowed'
            )}
          >
            <GitCompareArrows className="size-3.5" />
            Compare {selected.length > 0 ? `(${selected.length}/2)` : 'runs'}
          </button>

          <Link
            href="/app/new-scan"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-medium hover:bg-surface"
          >
            <Plus className="size-3.5" /> New audit
          </Link>
        </div>
      </div>

      {/* Clean Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full border border-border bg-surface p-0.5 text-xs">
          {(['all', 'completed', 'queued', 'failed'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={cn(
                'cursor-pointer rounded-full px-3 py-1 capitalize transition-colors',
                statusFilter === s ? 'bg-background font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {s}
            </button>
          ))}
        </div>

        {projects.length > 0 ? (
          <select
            value={projectFilter}
            onChange={(e) => {
              const v = e.target.value;
              router.replace(v === 'all' ? '/app/history' : `/app/history?project=${encodeURIComponent(v)}`);
            }}
            aria-label="Filter by site"
            className="h-8 rounded-full border border-border bg-card px-3 text-xs text-foreground outline-hidden"
          >
            <option value="all">All sites</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {/* Runs List */}
      {loading ? (
        <div className="py-20 text-center text-xs text-muted-foreground">Loading run history...</div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/50 px-6 py-20 text-center">
          <div className="flex size-11 items-center justify-center rounded-2xl border border-border bg-background shadow-soft">
            <History className="size-5 text-muted-foreground" />
          </div>
          <h2 className="mt-4 text-sm font-semibold">No runs recorded here yet</h2>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Launch a Safe Mode cloud scan or upload a Localhost CLI audit to view persisted results here.
          </p>
          <Link
            href="/app/new-scan"
            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-background hover:opacity-90"
          >
            <Plus className="size-3.5" /> Start an audit
          </Link>
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          {visible.map((r) => {
            const isCli = r.executionMode === 'local_cli';
            const checked = selected.includes(r.id);
            return (
              <div key={r.id} className="flex items-center gap-3 px-4 py-3.5 text-sm hover:bg-surface/60 transition-colors">
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => toggle(r.id)}
                  aria-label={`Select run ${r.id} for comparison`}
                />
                <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-muted-foreground">
                  {isCli ? <Terminal className="size-4" /> : <Globe className="size-4" />}
                </div>
                <Link href={`/app/reports/${encodeURIComponent(r.id)}`} className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">{stripScheme(r.targetUrl)}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {r.id} · {isCli ? 'Local CLI' : 'Safe Cloud'} · {formatDateTime(r.startedAt)}
                  </p>
                </Link>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] capitalize text-muted-foreground">
                    {r.status}
                  </span>
                  <span
                    className={cn(
                      'w-14 text-right font-mono text-xs font-semibold',
                      r.overallScore === null
                        ? 'text-muted-foreground'
                        : r.overallScore >= 85
                          ? 'text-success'
                          : 'text-warning'
                    )}
                  >
                    {r.overallScore === null ? '—' : `${r.overallScore}/100`}
                  </span>
                  <Link
                    href={`/app/reports/${encodeURIComponent(r.id)}`}
                    className="rounded-full p-1 text-muted-foreground hover:bg-surface hover:text-foreground"
                    aria-label="Open report"
                  >
                    <ChevronRight className="size-4" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Before/After Compare Dialog */}
      <Dialog open={comparing} onOpenChange={setComparing}>
        <DialogContent className="max-w-lg rounded-[22px] border border-border bg-background p-6 shadow-lift">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Run Comparison</DialogTitle>
            <DialogDescription className="text-xs">
              Before and after scorecard delta across selected persisted runs.
            </DialogDescription>
          </DialogHeader>
          {older && newer ? (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-border bg-card p-4">
                  <p className="text-[11px] font-medium text-muted-foreground">Before</p>
                  <p className="mt-1 truncate font-mono text-xs">{stripScheme(older.targetUrl)}</p>
                  <p className="mt-2 font-mono text-2xl font-semibold">
                    {older.overallScore === null ? '—' : `${older.overallScore}/100`}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{formatDateTime(older.startedAt)}</p>
                </div>
                <div className="rounded-2xl border border-border bg-card p-4">
                  <p className="text-[11px] font-medium text-muted-foreground">After</p>
                  <p className="mt-1 truncate font-mono text-xs">{stripScheme(newer.targetUrl)}</p>
                  <p className="mt-2 font-mono text-2xl font-semibold">
                    {newer.overallScore === null ? '—' : `${newer.overallScore}/100`}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{formatDateTime(newer.startedAt)}</p>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3">
                <span className="text-xs font-medium">Net Score Change</span>
                <DeltaBadge before={older.overallScore} after={newer.overallScore} />
              </div>

              {diffDetail ? (
                <div className="space-y-2 rounded-2xl border border-border bg-card p-4 text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="text-success">✓ {diffDetail.resolvedIssues.length} resolved</span>
                    <span className="text-destructive">! {diffDetail.regressedIssues.length} new regression(s)</span>
                    <span className="text-muted-foreground">{diffDetail.persistingCount} unchanged</span>
                  </div>
                  {diffDetail.resolvedIssues.length > 0 ? (
                    <div className="border-t border-border/60 pt-2">
                      <p className="font-semibold text-success">Resolved:</p>
                      <ul className="mt-1 space-y-0.5 text-muted-foreground">
                        {diffDetail.resolvedIssues.slice(0, 4).map((iss) => (
                          <li key={iss.id} className="truncate">• {iss.title}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {diffDetail.regressedIssues.length > 0 ? (
                    <div className="border-t border-border/60 pt-2">
                      <p className="font-semibold text-destructive">New Regressions:</p>
                      <ul className="mt-1 space-y-0.5 text-muted-foreground">
                        {diffDetail.regressedIssues.slice(0, 4).map((iss) => (
                          <li key={iss.id} className="truncate">• {iss.title}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex justify-end gap-2">
                <Link
                  href={`/app/reports/${encodeURIComponent(newer.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-background"
                >
                  Open newer report <ChevronRight className="size-3.5" />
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
    <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Loading run history...</div>}>
      <HistoryInner />
    </Suspense>
  );
}
