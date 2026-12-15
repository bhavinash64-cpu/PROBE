'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import type { AuditReport, Category, Issue, Severity } from '@probe/schemas';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  Check,
  ChevronRight,
  ClipboardCopy,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  SearchX,
  Share2,
} from 'lucide-react';
import { toast } from 'sonner';

import { Panel, ScoreRing, TONE_TEXT } from '@/components/probe/primitives';
import { formatDateTime, scoreTone, stripScheme } from '@/lib/probe/format';
import { cn } from '@/lib/utils';

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, polish: 2 };

const SEVERITY_BADGE: Record<Severity, string> = {
  critical: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  polish: 'border-border bg-surface text-muted-foreground',
};

const CATEGORY_TITLES: Record<Category, string> = {
  reliability: 'Reliability',
  ui_ux: 'UI / UX',
  performance: 'Performance',
  security: 'Security',
  seo_a11y: 'SEO & A11y',
};

function ReportInner() {
  const params = useParams<{ scanId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const scanId = decodeURIComponent(params?.scanId ?? '');

  const [report, setReport] = useState<AuditReport | null>(null);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [runTarget, setRunTarget] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const q = searchParams?.get('q') ?? '';
  const sev = (searchParams?.get('sev') ?? '') as Severity | '';
  const cat = (searchParams?.get('cat') ?? '') as Category | '';

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/runs/${encodeURIComponent(scanId)}/report`)
      .then(async (res) => {
        if (res.ok) {
          const data = (await res.json()) as { report?: AuditReport };
          if (active && data.report) {
            setReport(data.report);
            setSelectedId(data.report.issues[0]?.id ?? null);
            setLoading(false);
            return;
          }
        }
        const metaRes = await fetch(`/api/runs/${encodeURIComponent(scanId)}`);
        if (metaRes.ok && active) {
          const meta = (await metaRes.json()) as { run?: { status?: string; targetUrl?: string } };
          setRunStatus(meta.run?.status ?? null);
          setRunTarget(meta.run?.targetUrl ?? null);
        }
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scanId]);

  const setFilter = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams?.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    router.replace(
      qs ? `/app/reports/${encodeURIComponent(scanId)}?${qs}` : `/app/reports/${encodeURIComponent(scanId)}`,
      { scroll: false }
    );
  };

  const filteredIssues = useMemo(() => {
    if (!report) return [];
    const needle = q.trim().toLowerCase();
    return [...report.issues]
      .filter((i) => {
        if (sev && i.severity !== sev) return false;
        if (cat && i.category !== cat) return false;
        if (needle && !`${i.title} ${i.description} ${i.url}`.toLowerCase().includes(needle)) return false;
        return true;
      })
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  }, [report, q, sev, cat]);

  const selectedIssue: Issue | null =
    filteredIssues.find((i) => i.id === selectedId) ?? filteredIssues[0] ?? null;

  if (loading) {
    return <div className="py-24 text-center text-xs text-muted-foreground">Loading report from Neon PostgreSQL...</div>;
  }

  if (!report) {
    return (
      <div className="mx-auto max-w-xl p-6 sm:p-10">
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface/50 px-6 py-16 text-center">
          <div className="flex size-11 items-center justify-center rounded-2xl border border-border bg-background shadow-soft">
            <SearchX className="size-5 text-muted-foreground" />
          </div>
          <h1 className="mt-4 text-base font-semibold">
            {runStatus ? `Run is currently ${runStatus}` : 'Report not found'}
          </h1>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            {runTarget
              ? `No finished report artifact exists yet for ${stripScheme(runTarget)}.`
              : 'No matching report exists in Neon PostgreSQL for this run ID.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              href="/app/history"
              className="rounded-full border border-border bg-background px-4 py-1.5 text-xs font-medium hover:bg-surface"
            >
              Back to history
            </Link>
            <Link
              href="/app/new-scan"
              className="rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-background hover:opacity-90"
            >
              Start new audit
            </Link>
          </div>
        </div>
      </div>
    );
  }

  function downloadJson() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `probe-report-${report.runId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 sm:p-8">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-label="Breadcrumb">
        <Link href="/app/history" className="hover:text-foreground">Run history</Link>
        <ChevronRight className="size-3" />
        <span className="truncate font-mono text-foreground">{report.runId}</span>
      </nav>

      {/* Score Summary Card (r2 clean geometry) */}
      <Panel className="rounded-2xl p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <ScoreRing score={report.overallScore} />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium capitalize">
                {report.executionMode.replace('_', ' ')}
              </span>
              <span className="rounded-full border border-border px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                {formatDateTime(report.startedAt)}
              </span>
              {report.scoreCapApplied ? (
                <span className="rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-0.5 text-[11px] text-destructive">
                  {report.scoreCapApplied}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{stripScheme(report.targetUrl)}</h1>
              <a
                href={report.targetUrl}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:text-foreground"
                aria-label="Open target URL"
              >
                <ExternalLink className="size-4" />
              </a>
            </div>
            <p className="text-sm text-muted-foreground">{report.summary ?? 'Verified Probe audit report.'}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(window.location.href);
                toast.success('Report URL copied');
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium hover:bg-surface"
            >
              <Share2 className="size-3.5" /> Share
            </button>
            <button
              type="button"
              onClick={downloadJson}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium hover:bg-surface"
            >
              <Download className="size-3.5" /> JSON
            </button>
            <Link
              href={`/app/new-scan?url=${encodeURIComponent(report.targetUrl)}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-xs font-medium text-background hover:opacity-90"
            >
              <RefreshCw className="size-3.5" /> Re-scan
            </Link>
          </div>
        </div>
      </Panel>

      {/* 5 Category Breakdown Tiles */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {report.categoryScores.map((c) => {
          const active = cat === c.category;
          return (
            <button
              key={c.category}
              type="button"
              onClick={() => setFilter({ cat: active ? '' : c.category })}
              className={cn(
                'cursor-pointer rounded-2xl border p-4 text-left transition-colors',
                active ? 'border-foreground bg-accent' : 'border-border bg-card hover:bg-surface'
              )}
            >
              <p className="text-xs font-medium text-muted-foreground">{CATEGORY_TITLES[c.category]}</p>
              <p className={cn('tabular mt-2 text-2xl font-semibold', c.score === null ? 'text-muted-foreground' : TONE_TEXT[scoreTone(c.score)])}>
                {c.score === null ? 'Not tested' : c.score}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{c.status}</p>
            </button>
          );
        })}
      </div>

      {/* Captured Viewport Screenshots Gallery (from Neon Artifacts) */}
      {report.artifacts.length > 0 ? (
        <div className="space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Captured Viewport Evidence
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {report.artifacts.map((art) => (
              <div key={art.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
                <div className="flex items-center justify-between border-b border-border bg-surface px-3.5 py-2 text-xs">
                  <span className="font-medium capitalize">{art.viewport ?? 'viewport'}</span>
                  <span className="font-mono text-[10.5px] text-muted-foreground">{art.id.slice(0, 16)}</span>
                </div>
                <a href={art.storageKey} target="_blank" rel="noreferrer" className="block bg-surface/40 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={art.storageKey}
                    alt={`${art.viewport ?? 'Viewport'} capture for ${report.targetUrl}`}
                    className="h-44 w-full rounded-lg border border-border object-cover object-top"
                  />
                </a>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-xs sm:max-w-xs">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setFilter({ q: e.target.value })}
            placeholder="Filter findings..."
            className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
          />
        </div>

        <div className="inline-flex rounded-full border border-border bg-surface p-0.5 text-xs">
          {(['', 'critical', 'warning', 'polish'] as const).map((s) => (
            <button
              key={s || 'all'}
              type="button"
              onClick={() => setFilter({ sev: s })}
              className={cn(
                'cursor-pointer rounded-full px-3 py-1 capitalize transition-colors',
                sev === s ? 'bg-background font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {s || 'All severities'}
            </button>
          ))}
        </div>
      </div>

      {/* Two-Column Split Evidence & Issue Inspector */}
      {report.issues.length === 0 ? (
        <Panel className="rounded-2xl p-10 text-center">
          <Check className="mx-auto size-8 text-success" />
          <h2 className="mt-3 text-base font-semibold">Zero issues detected</h2>
          <p className="mt-1 text-xs text-muted-foreground">Every tested Playwright and security check passed cleanly.</p>
        </Panel>
      ) : filteredIssues.length === 0 ? (
        <Panel className="rounded-2xl p-10 text-center">
          <SearchX className="mx-auto size-7 text-muted-foreground" />
          <h2 className="mt-3 text-sm font-semibold">No findings match these filters</h2>
          <button
            type="button"
            onClick={() => setFilter({ q: '', sev: '', cat: '' })}
            className="mt-4 cursor-pointer rounded-full border border-border px-4 py-1.5 text-xs font-medium hover:bg-surface"
          >
            Clear filters
          </button>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* Issue List */}
          <div className="space-y-2">
            {filteredIssues.map((iss) => {
              const active = selectedIssue?.id === iss.id;
              return (
                <button
                  key={iss.id}
                  type="button"
                  onClick={() => setSelectedId(iss.id)}
                  className={cn(
                    'w-full cursor-pointer rounded-2xl border p-4 text-left transition-colors',
                    active ? 'border-foreground bg-accent/50' : 'border-border bg-card hover:bg-surface'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn('rounded-full border px-2 py-0.5 text-[10.5px] font-medium uppercase', SEVERITY_BADGE[iss.severity])}>
                        {iss.severity}
                      </span>
                      <span className="text-xs text-muted-foreground">{CATEGORY_TITLES[iss.category]}</span>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {Math.round(iss.confidence * 100)}% conf
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-semibold leading-snug">{iss.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{iss.description}</p>
                </button>
              );
            })}
          </div>

          {/* Right Split Evidence Inspector */}
          {selectedIssue ? (
            <aside className="h-fit space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft lg:sticky lg:top-6">
              <div className="flex items-center justify-between gap-2">
                <span className={cn('rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium uppercase', SEVERITY_BADGE[selectedIssue.severity])}>
                  {selectedIssue.severity}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {selectedIssue.source === 'deterministic' ? 'Deterministic' : 'AI grounded'}
                </span>
              </div>

              <div>
                <h2 className="text-base font-semibold">{selectedIssue.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{selectedIssue.description}</p>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Evidence</p>
                <div className="space-y-2">
                  {selectedIssue.evidence.map((ev, idx) => (
                    <div key={idx} className="rounded-xl border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed">
                      <p className="font-semibold text-foreground">{ev.type}</p>
                      <p className="mt-0.5 text-muted-foreground break-words">{ev.summary}</p>
                      {ev.selector ? <p className="mt-1 text-foreground">Selector: {ev.selector}</p> : null}
                      {ev.requestUrl ? <p className="mt-1 text-muted-foreground break-all">URL: {ev.requestUrl}</p> : null}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Suggested Fix</p>
                <p className="text-xs leading-relaxed text-foreground">{selectedIssue.suggestedFix}</p>
              </div>

              {selectedIssue.sourceLocation ? (
                <div className="rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[11px]">
                  <span className="text-muted-foreground">Source hint: </span>
                  <span className="text-foreground">
                    {selectedIssue.sourceLocation.filePath}
                    {selectedIssue.sourceLocation.startLine ? `:${selectedIssue.sourceLocation.startLine}` : ''}
                  </span>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(selectedIssue.copyFixPrompt);
                  toast.success('Fix prompt copied for Cursor / Claude / Antigravity');
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground py-2 text-xs font-medium text-background hover:opacity-90"
              >
                <ClipboardCopy className="size-3.5" /> Copy Fix Prompt
              </button>
            </aside>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Loading report...</div>}>
      <ReportInner />
    </Suspense>
  );
}
