'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import type { AuditReport, Category, Issue, Severity } from '@probe/schemas';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Layers,
  RefreshCw,
  Search,
  SearchX,
  Share2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';

import { AnnotatedScreenshot } from '@/components/probe/annotated-screenshot';
import { Panel, ScoreRing, TONE_TEXT } from '@/components/probe/primitives';
import { copyTextReliable } from '@/lib/probe/clipboard';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatDateTime, scoreTone, stripScheme } from '@/lib/probe/format';
import { usePreferences } from '@/lib/probe/preferences';
import { cn } from '@/lib/utils';

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, polish: 2 };

const SEVERITY_BADGE: Record<Severity, string> = {
  critical: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  polish: 'border-border bg-secondary text-muted-foreground',
};

const CATEGORY_META: Record<Category, { label: string; weight: string }> = {
  reliability: { label: 'Reliability', weight: '30%' },
  ui_ux: { label: 'UI / UX', weight: '25%' },
  performance: { label: 'Performance', weight: '20%' },
  security: { label: 'Security', weight: '15%' },
  seo_a11y: { label: 'SEO & A11y', weight: '10%' },
};

type FindingsTab = 'confirmed' | 'ai' | 'coverage';

function buildMarkdownReport(report: AuditReport): string {
  const lines: string[] = [
    `# Probe Audit Report — ${report.targetUrl}`,
    ``,
    `- **Run ID:** ${report.runId}`,
    `- **Mode:** ${report.executionMode}`,
    `- **Started:** ${report.startedAt}`,
    `- **Overall Score:** ${report.overallScore !== null ? `${report.overallScore}/100` : 'Not Tested'}`,
  ];
  if (report.scoreCapApplied) {
    lines.push(`- **Score Cap Warning:** ${report.scoreCapApplied}`);
  }
  if (report.siteIntelligence) {
    lines.push(`- **Site Archetype:** ${report.siteIntelligence.label} (${Math.round(report.siteIntelligence.confidence * 100)}%)`);
    if (report.siteIntelligence.emptyInitialReason) {
      lines.push(`- **Initial Screen Note:** ${report.siteIntelligence.emptyInitialReason}`);
    }
    if (report.siteIntelligence.searchTriggered) {
      lines.push(`- **Playbook Search:** "${report.siteIntelligence.searchQuery}" (${report.siteIntelligence.searchResultCount ?? 0} results)`);
    }
  }
  if (report.visualDepth) {
    lines.push(`- **Logo Audit:** ${report.visualDepth.logo.found ? `${report.visualDepth.logo.width}×${report.visualDepth.logo.height}px (${report.visualDepth.logo.issues.length} issue(s))` : 'Not detected'}`);
    lines.push(`- **Typography:** H1=${report.visualDepth.typography.h1SizePx ?? 'n/a'}px · Body=${report.visualDepth.typography.bodySizePx ?? 'n/a'}px · Min=${report.visualDepth.typography.minTextSizePx ?? 'n/a'}px · Contrast fails=${report.visualDepth.typography.lowContrastCount} · iOS zoom traps=${report.visualDepth.typography.mobileSmallInputs}`);
  }
  lines.push('', '## Category Breakdown', '');
  for (const c of report.categoryScores) {
    lines.push(`- **${CATEGORY_META[c.category].label} (${CATEGORY_META[c.category].weight}):** ${c.score === null ? 'Not Tested' : `${c.score}/100`} (${c.status})`);
  }
  lines.push('', `## Findings (${report.issues.length})`, '');
  for (const iss of report.issues) {
    lines.push(`### [${iss.severity.toUpperCase()}] ${iss.title}`);
    lines.push(`- **Category:** ${iss.category} · **Source:** ${iss.source} · **Confidence:** ${Math.round(iss.confidence * 100)}%`);
    lines.push(`- **Description:** ${iss.description}`);
    if (iss.sourceLocation) {
      lines.push(`- **Source Hint:** ${iss.sourceLocation.filePath}:${iss.sourceLocation.startLine ?? 1}`);
    }
    lines.push(`- **Suggested Fix:** ${iss.suggestedFix}`, '');
  }
  return lines.join('\n');
}

function buildBatchFixPrompt(report: AuditReport): string {
  const ordered = [...report.issues].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const lines: string[] = [
    `Fix the verified issues discovered by Probe on ${report.targetUrl} (Overall Score: ${report.overallScore ?? 'Not Tested'}/100):`,
    ``,
  ];
  for (const [idx, iss] of ordered.slice(0, 12).entries()) {
    lines.push(
      `${idx + 1}. [${iss.severity.toUpperCase()}] ${iss.title}`,
      `   - Evidence: ${iss.description}`,
      ...(iss.sourceLocation ? [`   - Source Hint: ${iss.sourceLocation.filePath}${iss.sourceLocation.startLine ? `:${iss.sourceLocation.startLine}` : ''}`] : []),
      `   - Recommended Fix: ${iss.suggestedFix}`,
      ``
    );
  }
  lines.push('Preserve existing tests/types and re-run Probe verification after applying these fixes.');
  return lines.join('\n');
}

function ReportInner() {
  const params = useParams<{ scanId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [prefs] = usePreferences();
  const scanId = decodeURIComponent(params?.scanId ?? '');

  const [report, setReport] = useState<AuditReport | null>(null);
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [runTarget, setRunTarget] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FindingsTab>('confirmed');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [resolvedIds, setResolvedIds] = useState<string[]>([]);
  const [shareOpen, setShareOpen] = useState(false);

  const triageKey = `probe-triage-${scanId}`;
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(triageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) setResolvedIds(parsed);
      }
    } catch { /* ignore */ }
  }, [triageKey]);

  function toggleResolved(issueId: string) {
    setResolvedIds((cur) => {
      const next = cur.includes(issueId) ? cur.filter((x) => x !== issueId) : [...cur, issueId];
      try {
        window.localStorage.setItem(triageKey, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
  }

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

  const confirmedCount = useMemo(
    () => report?.issues.filter((i) => i.source === 'deterministic').length ?? 0,
    [report]
  );
  const aiCount = useMemo(
    () => report?.issues.filter((i) => i.source === 'ai_grounded').length ?? 0,
    [report]
  );
  const severityCounts = useMemo(() => {
    const counts = { critical: 0, warning: 0, polish: 0 };
    for (const iss of report?.issues ?? []) {
      counts[iss.severity]++;
    }
    return counts;
  }, [report]);
  const securityPosture = useMemo(() => {
    if (!report) return null;
    const secCat = report.categoryScores.find((c) => c.category === 'security');
    if (!secCat || secCat.score === null || secCat.status === 'not_tested') {
      return { label: 'Security: Paused', className: 'border-border bg-secondary text-muted-foreground' };
    }
    if (report.issues.some((i) => i.category === 'security' && i.severity === 'critical')) {
      return { label: `Security: At Risk (${secCat.score})`, className: 'border-destructive/30 bg-destructive/10 text-destructive' };
    }
    if (secCat.score < 85) {
      return { label: `Security: Needs Hardening (${secCat.score})`, className: 'border-warning/30 bg-warning/10 text-warning' };
    }
    return { label: `Security: Hardened (${secCat.score})`, className: 'border-success/30 bg-success/10 text-success' };
  }, [report]);

  const tabIssues = useMemo(() => {
    if (!report || tab === 'coverage') return [];
    const targetSource = tab === 'confirmed' ? 'deterministic' : 'ai_grounded';
    const needle = q.trim().toLowerCase();
    return [...report.issues]
      .filter((i) => {
        if (i.source !== targetSource) return false;
        if (sev && i.severity !== sev) return false;
        if (cat && i.category !== cat) return false;
        if (needle && !`${i.title} ${i.description} ${i.url}`.toLowerCase().includes(needle)) return false;
        return true;
      })
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  }, [report, tab, q, sev, cat]);

  const selectedIssue: Issue | null =
    tabIssues.find((i) => i.id === selectedId) ?? tabIssues[0] ?? null;

  // Projected score when resolved findings are fixed (exact real category weights + cap rule)
  const projectedScore = useMemo(() => {
    if (!report || resolvedIds.length === 0) return report?.overallScore ?? null;
    const remaining = report.issues.filter((i) => !resolvedIds.includes(i.id));
    const measuredCats = report.categoryScores.filter((c) => c.score !== null && c.status !== 'not_tested');
    const weightSum = measuredCats.reduce((acc, c) => acc + c.weight, 0);
    if (weightSum <= 0) return report.overallScore;
    let total = 0;
    for (const c of measuredCats) {
      let s = 100;
      for (const iss of remaining) {
        if (iss.category !== c.category) continue;
        s -= iss.severity === 'critical' ? 25 : iss.severity === 'warning' ? 10 : 3;
      }
      total += Math.max(0, Math.min(100, s)) * (c.weight / weightSum);
    }
    let next = Math.round(total);
    const hasCrit = remaining.some((i) => (i.category === 'security' || i.category === 'reliability') && i.severity === 'critical');
    if (hasCrit && next > 59) next = 59;
    return next;
  }, [report, resolvedIds]);

  // Keyboard triage: J/K step through findings, C copies Fix Prompt, X marks resolved
  useEffect(() => {
    if (tabIssues.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        const idx = Math.max(0, tabIssues.findIndex((i) => i.id === selectedIssue?.id));
        const nextIdx = key === 'j' ? Math.min(tabIssues.length - 1, idx + 1) : Math.max(0, idx - 1);
        setSelectedId(tabIssues[nextIdx]!.id);
      } else if (key === 'c' && selectedIssue) {
        void navigator.clipboard.writeText(selectedIssue.copyFixPrompt);
        toast.success('Copied Copy-Fix Prompt');
      } else if (key === 'x' && selectedIssue) {
        toggleResolved(selectedIssue.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabIssues, selectedIssue]);

  if (loading) {
    return <div className="py-24 text-center text-sm text-muted-foreground">Loading audit diagnostics from Neon PostgreSQL...</div>;
  }

  if (!report) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <div className="rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center shadow-soft space-y-3">
          <SearchX className="mx-auto size-8 text-muted-foreground" />
          <h2 className="text-base font-semibold">
            {runStatus ? `Run status: ${runStatus}` : 'Audit Report Not Found'}
          </h2>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {runTarget
              ? `No finished report artifact exists yet for ${stripScheme(runTarget)}.`
              : 'This scan ID does not match a persisted report in Neon PostgreSQL.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link
              href="/app/history"
              className="inline-flex h-9 items-center rounded-md border border-border bg-background px-4 text-xs font-medium hover:bg-secondary"
            >
              Back to Scan History
            </Link>
            <Link
              href="/app/new-scan"
              className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
            >
              Configure New Scan
            </Link>
          </div>
        </div>
      </div>
    );
  }

  function downloadFile(filename: string, mime: string, body: string) {
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function matchingArtifactForIssue(iss: Issue) {
    if (!report?.artifacts.length) return null;
    if (iss.viewport) {
      const exact = report.artifacts.find((a) => a.viewport === iss.viewport);
      if (exact) return exact;
    }
    return report.artifacts[0] ?? null;
  }

  const selectedArtifact = selectedIssue ? matchingArtifactForIssue(selectedIssue) : null;

  return (
    <div className="space-y-6">
      {/* Critical Score Cap Banner */}
      {report.scoreCapApplied && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive"
        >
          <ShieldAlert className="size-4 shrink-0" />
          <span>
            <strong className="font-semibold">Score Cap Triggered:</strong> {report.scoreCapApplied}
          </span>
        </div>
      )}

      {/* Report Summary Header Card */}
      <Panel className="rounded-xl p-5 sm:p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
          <ScoreRing score={report.overallScore} />

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-[11px] font-medium capitalize text-foreground">
                {report.executionMode.replace('_', ' ')}
              </span>
              <span className="rounded-md border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                {report.runId}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {formatDateTime(report.startedAt)}
              </span>
              {securityPosture && (
                <span className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold', securityPosture.className)}>
                  {securityPosture.label}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <h2 className="truncate text-[22px] font-semibold tracking-tight text-foreground">
                {stripScheme(report.targetUrl)}
              </h2>
              <a
                href={report.targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open inspected URL"
                className="text-muted-foreground hover:text-foreground"
              >
                <ExternalLink className="size-4" />
              </a>
            </div>
            <p className="text-sm text-muted-foreground">
              {report.summary ?? `${confirmedCount} confirmed deterministic finding(s) · ${aiCount} AI visual critique item(s)`}
            </p>
            {report.issues.length > 0 && (
              <div className="space-y-1.5 pt-1 max-w-md">
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  {severityCounts.critical > 0 && (
                    <div
                      className="bg-destructive transition-all"
                      style={{ width: `${(severityCounts.critical / report.issues.length) * 100}%` }}
                    />
                  )}
                  {severityCounts.warning > 0 && (
                    <div
                      className="bg-warning transition-all"
                      style={{ width: `${(severityCounts.warning / report.issues.length) * 100}%` }}
                    />
                  )}
                  {severityCounts.polish > 0 && (
                    <div
                      className="bg-muted-foreground/50 transition-all"
                      style={{ width: `${(severityCounts.polish / report.issues.length) * 100}%` }}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground tabular">
                  <span className={severityCounts.critical > 0 ? 'text-destructive font-semibold' : ''}>
                    {severityCounts.critical} critical
                  </span>
                  <span className={severityCounts.warning > 0 ? 'text-warning font-semibold' : ''}>
                    {severityCounts.warning} warning
                  </span>
                  <span>{severityCounts.polish} polish</span>
                </div>
              </div>
            )}
            {resolvedIds.length > 0 && projectedScore !== null && report.overallScore !== null && (
              <div className="inline-flex items-center gap-2 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-success">
                <span>{resolvedIds.length} marked fixed</span>
                <span>→</span>
                <span>
                  Projected: {report.overallScore} → {projectedScore}/100
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {report.issues.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextReliable(buildBatchFixPrompt(report));
                  if (ok) {
                    toast.success(`Copied fix prompt for all ${Math.min(report.issues.length, 12)} prioritized issue(s)`);
                  } else {
                    toast.error('Clipboard copy blocked — select text manually');
                  }
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary"
              >
                <ClipboardCopy className="size-3.5 text-primary" /> Copy All Fixes
              </button>
            )}
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary"
            >
              <Share2 className="size-3.5" /> Share &amp; Badge
            </button>
            <button
              type="button"
              onClick={() => downloadFile(`probe-report-${report.runId}.json`, 'application/json', JSON.stringify(report, null, 2))}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary"
            >
              <Download className="size-3.5" /> JSON
            </button>
            <button
              type="button"
              onClick={() => downloadFile(`probe-report-${report.runId}.md`, 'text/markdown', buildMarkdownReport(report))}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary"
            >
              <FileText className="size-3.5" /> Markdown
            </button>
            <Link
              href={`/app/new-scan?url=${encodeURIComponent(report.targetUrl)}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              <RefreshCw className="size-3.5" /> Re-scan
            </Link>
          </div>
        </div>
      </Panel>

      {/* 5 Weighted Category Score Cards (Never shows unmeasured as 0) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {report.categoryScores.map((c) => {
          const meta = CATEGORY_META[c.category];
          const active = cat === c.category;
          const isUntested = c.score === null || c.status === 'not_tested';
          return (
            <button
              key={c.category}
              type="button"
              onClick={() => setFilter({ cat: active ? '' : c.category })}
              className={cn(
                'cursor-pointer rounded-xl border p-4 text-left transition-colors',
                active ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary/50'
              )}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">{meta.label}</span>
                <span className="font-mono text-[11px] text-muted-foreground">{meta.weight}</span>
              </div>
              <p
                className={cn(
                  'tabular mt-2 text-2xl font-semibold',
                  isUntested ? 'text-muted-foreground text-lg' : TONE_TEXT[scoreTone(c.score)]
                )}
              >
                {isUntested ? 'Not Tested' : `${c.score}/100`}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground capitalize">
                {isUntested ? 'No signal collected' : c.status}
              </p>
            </button>
          );
        })}
      </div>

      {/* Deep Soak & Runtime Telemetry Strip (only shown when measured) */}
      {report.deepSoakMetrics && (
        <section
          aria-label="Deep soak runtime telemetry"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border bg-card px-4 py-3 text-[11px] font-mono text-muted-foreground shadow-soft"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-foreground">
            Deep Telemetry
          </span>
          <span>
            Assertions: <strong className="tabular text-foreground">{report.deepSoakMetrics.assertionsExecuted}</strong>
          </span>
          {report.deepSoakMetrics.heapDeltaMb !== null && (
            <span>
              JS Heap Δ:{' '}
              <strong className={cn('tabular', report.deepSoakMetrics.heapDeltaMb >= 25 ? 'text-warning' : 'text-foreground')}>
                {report.deepSoakMetrics.heapDeltaMb >= 0 ? '+' : ''}
                {report.deepSoakMetrics.heapDeltaMb} MB
              </strong>
            </span>
          )}
          {report.deepSoakMetrics.domNodesDelta !== null && (
            <span>
              DOM Δ:{' '}
              <strong className={cn('tabular', report.deepSoakMetrics.domNodesDelta >= 1200 ? 'text-warning' : 'text-foreground')}>
                {report.deepSoakMetrics.domNodesDelta >= 0 ? '+' : ''}
                {report.deepSoakMetrics.domNodesDelta}
              </strong>
            </span>
          )}
          <span>
            Broken links:{' '}
            <strong className={cn('tabular', report.deepSoakMetrics.brokenInternalLinks.length > 0 ? 'text-destructive' : 'text-success')}>
              {report.deepSoakMetrics.brokenInternalLinks.length}
            </strong>
          </span>
          <span>
            Polling storms:{' '}
            <strong className={cn('tabular', report.deepSoakMetrics.duplicateApiCalls.length > 0 ? 'text-warning' : 'text-foreground')}>
              {report.deepSoakMetrics.duplicateApiCalls.length}
            </strong>
          </span>
          <span>
            Unlabeled inputs:{' '}
            <strong className={cn('tabular', report.deepSoakMetrics.unlabeledInputs > 0 ? 'text-warning' : 'text-foreground')}>
              {report.deepSoakMetrics.unlabeledInputs}
            </strong>
          </span>
          <span>
            Dup IDs:{' '}
            <strong className={cn('tabular', report.deepSoakMetrics.duplicateIds > 0 ? 'text-warning' : 'text-foreground')}>
              {report.deepSoakMetrics.duplicateIds}
            </strong>
          </span>
          <span>
            Stuck spinners:{' '}
            <strong className={cn('tabular', report.deepSoakMetrics.stuckSpinners > 0 ? 'text-warning' : 'text-foreground')}>
              {report.deepSoakMetrics.stuckSpinners}
            </strong>
          </span>
          {report.deepSoakMetrics.missingMainLandmark && (
            <span className="text-warning">Missing &lt;main&gt;</span>
          )}
          {(report.deepSoakMetrics.reverseTabnabbingLinks ?? 0) > 0 && (
            <span>
              Tabnabbing:{' '}
              <strong className="tabular text-warning">{report.deepSoakMetrics.reverseTabnabbingLinks}</strong>
            </span>
          )}
          {(report.deepSoakMetrics.insecureForms ?? 0) > 0 && (
            <span>
              HTTP forms:{' '}
              <strong className="tabular text-destructive">{report.deepSoakMetrics.insecureForms}</strong>
            </span>
          )}
          {report.deepSoakMetrics.missingHtmlLang && (
            <span className="text-warning">No &lt;html lang&gt;</span>
          )}
          {report.deepSoakMetrics.missingViewportMeta && (
            <span className="text-warning">No viewport meta</span>
          )}
          {report.deepSoakMetrics.zoomDisabledMeta && (
            <span className="text-warning">Zoom disabled</span>
          )}
          {(report.deepSoakMetrics.buttonsMissingType ?? 0) > 0 && (
            <span>
              Form btn type:{' '}
              <strong className="tabular text-foreground">{report.deepSoakMetrics.buttonsMissingType}</strong>
            </span>
          )}
          {(report.deepSoakMetrics.giantInlineSvgs ?? 0) > 0 && (
            <span>
              Giant SVGs:{' '}
              <strong className="tabular text-warning">{report.deepSoakMetrics.giantInlineSvgs}</strong>
            </span>
          )}
          {(report.deepSoakMetrics.nonLazyBelowFoldImages ?? 0) >= 3 && (
            <span>
              Non-lazy imgs:{' '}
              <strong className="tabular text-foreground">{report.deepSoakMetrics.nonLazyBelowFoldImages}</strong>
            </span>
          )}
          {(report.deepSoakMetrics.oversizedStickyHeaderPx ?? 0) > 0 && (
            <span>
              Sticky hdr:{' '}
              <strong className="tabular text-warning">{report.deepSoakMetrics.oversizedStickyHeaderPx}px</strong>
            </span>
          )}
          {(report.deepSoakMetrics.redirectHops ?? 0) >= 3 && (
            <span>
              Redirects:{' '}
              <strong className="tabular text-warning">{report.deepSoakMetrics.redirectHops} hops</strong>
            </span>
          )}
          {(report.deepSoakMetrics.outlineNoneControls ?? 0) > 0 && (
            <span>
              No focus ring:{' '}
              <strong className="tabular text-warning">{report.deepSoakMetrics.outlineNoneControls}</strong>
            </span>
          )}
          {report.deepSoakMetrics.blockingOverlayDetected && (
            <span className="text-warning">Blocking overlay</span>
          )}
        </section>
      )}

      {/* Site Brain & Ultra-Core Visual Depth Panel */}
      {(report.siteIntelligence || report.visualDepth) && (
        <section
          aria-label="Site intelligence and visual depth audit"
          className="grid gap-3 lg:grid-cols-2"
        >
          {report.siteIntelligence && (
            <div className="rounded-xl border border-border bg-card p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Site Brain
                  </span>
                  <span className="text-xs font-semibold text-foreground">
                    {report.siteIntelligence.label}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-muted-foreground tabular">
                  {Math.round(report.siteIntelligence.confidence * 100)}% confidence
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {report.siteIntelligence.purpose}
              </p>
              {report.siteIntelligence.emptyInitialReason && (
                <p className="rounded-lg border border-warning/25 bg-warning/5 px-3 py-2 text-[11px] text-warning">
                  <strong className="font-semibold">Why initial screen was sparse:</strong>{' '}
                  {report.siteIntelligence.emptyInitialReason}
                </p>
              )}
              {report.siteIntelligence.searchTriggered && (
                <p className="font-mono text-[11px] text-success">
                  Playbook executed search &ldquo;{report.siteIntelligence.searchQuery}&rdquo; →{' '}
                  <strong className="tabular">{report.siteIntelligence.searchResultCount ?? 0}</strong> result item(s) inspected
                </p>
              )}
              {report.siteIntelligence.playbookSteps.length > 0 && (
                <ul className="space-y-1 pt-0.5 text-[11px] text-muted-foreground">
                  {report.siteIntelligence.playbookSteps.slice(0, 3).map((step, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="font-mono text-[10px] text-primary mt-0.5">0{i + 1}</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {report.visualDepth && (
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground">
                    Visual Depth
                  </span>
                  <span className="text-xs font-semibold text-foreground">
                    Logo, Typography &amp; Media Sizing
                  </span>
                </div>
                <span
                  className={cn(
                    'font-mono text-[10px] font-semibold',
                    report.visualDepth.logo.issues.length > 0 ? 'text-warning' : 'text-success'
                  )}
                >
                  Logo:{' '}
                  {report.visualDepth.logo.found
                    ? report.visualDepth.logo.issues.length > 0
                      ? `${report.visualDepth.logo.issues.length} issue(s)`
                      : 'OK'
                    : 'Not detected'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 font-mono text-[11px]">
                <div className="rounded-lg border border-border bg-secondary/40 px-2.5 py-2">
                  <div className="text-[10px] text-muted-foreground">Logo Box</div>
                  <div className="tabular font-semibold text-foreground">
                    {report.visualDepth.logo.found
                      ? `${report.visualDepth.logo.width}×${report.visualDepth.logo.height}`
                      : '—'}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-secondary/40 px-2.5 py-2">
                  <div className="text-[10px] text-muted-foreground">H1 / Body</div>
                  <div className="tabular font-semibold text-foreground">
                    {report.visualDepth.typography.h1SizePx ?? '—'} / {report.visualDepth.typography.bodySizePx ?? '—'}px
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-secondary/40 px-2.5 py-2">
                  <div className="text-[10px] text-muted-foreground">Min Text</div>
                  <div
                    className={cn(
                      'tabular font-semibold',
                      report.visualDepth.typography.tinyTextCount > 0 ? 'text-warning' : 'text-foreground'
                    )}
                  >
                    {report.visualDepth.typography.minTextSizePx ?? '—'}px
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-secondary/40 px-2.5 py-2">
                  <div className="text-[10px] text-muted-foreground">Fonts</div>
                  <div
                    className={cn(
                      'tabular font-semibold',
                      report.visualDepth.typography.fontFamilyCount >= 5 ? 'text-warning' : 'text-foreground'
                    )}
                  >
                    {report.visualDepth.typography.fontFamilyCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1.5 font-mono text-[11px] text-muted-foreground">
                <span>
                  Contrast fails:{' '}
                  <strong className={cn('tabular', report.visualDepth.typography.lowContrastCount > 0 ? 'text-warning' : 'text-success')}>
                    {report.visualDepth.typography.lowContrastCount}
                  </strong>
                </span>
                <span>
                  iOS zoom inputs:{' '}
                  <strong className={cn('tabular', report.visualDepth.typography.mobileSmallInputs > 0 ? 'text-warning' : 'text-success')}>
                    {report.visualDepth.typography.mobileSmallInputs}
                  </strong>
                </span>
                <span>
                  Image sizing:{' '}
                  <strong className={cn('tabular', report.visualDepth.imageIssues.length > 0 ? 'text-warning' : 'text-success')}>
                    {report.visualDepth.imageIssues.length}
                  </strong>
                </span>
                {report.visualDepth.typography.hierarchyInverted && (
                  <span className="text-warning font-semibold">Inverted H1/H2</span>
                )}
              </div>

              {report.visualDepth.typography.fontFamilies.length > 0 && (
                <p className="truncate font-mono text-[10px] text-muted-foreground">
                  Loaded: {report.visualDepth.typography.fontFamilies.join(' · ')}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Vibe-Coder Hidden Mistakes & Better Alternatives Panel */}
      {report.vibeAudit && (
        <section
          aria-label="Hidden mistakes and better alternatives"
          className="rounded-xl border border-border bg-card p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground">
                Hidden Mistakes
              </span>
              <span className="text-xs font-semibold text-foreground">
                Vibe-Coder Checks &amp; Better Alternatives
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-muted-foreground tabular">
              <span>
                Placeholders:{' '}
                <strong className={report.vibeAudit.leakedPlaceholders.length > 0 ? 'text-warning' : 'text-success'}>
                  {report.vibeAudit.leakedPlaceholders.length}
                </strong>
              </span>
              <span>
                Dead # links:{' '}
                <strong className={report.vibeAudit.emptyHashLinks > 0 ? 'text-warning' : 'text-success'}>
                  {report.vibeAudit.emptyHashLinks}
                </strong>
              </span>
              <span>
                Favicon:{' '}
                <strong className={report.vibeAudit.missingFavicon ? 'text-warning' : 'text-success'}>
                  {report.vibeAudit.missingFavicon ? 'Missing' : 'OK'}
                </strong>
              </span>
              <span>
                Scroll traps:{' '}
                <strong className={report.vibeAudit.nestedScrollTraps > 0 ? 'text-warning' : 'text-success'}>
                  {report.vibeAudit.nestedScrollTraps}
                </strong>
              </span>
              <span>
                Logs:{' '}
                <strong className={report.vibeAudit.consoleLogNoiseCount >= 5 ? 'text-warning' : 'text-foreground'}>
                  {report.vibeAudit.consoleLogNoiseCount}
                </strong>
              </span>
            </div>
          </div>

          {report.vibeAudit.leakedPlaceholders.length > 0 && (
            <div className="rounded-lg border border-warning/25 bg-warning/5 px-3 py-2 space-y-1 text-[11px]">
              <p className="font-semibold text-warning">Leaked placeholder / debug text found in live UI:</p>
              {report.vibeAudit.leakedPlaceholders.map((p, i) => (
                <p key={i} className="font-mono text-[10.5px] text-foreground/90">
                  [{p.token}] &ldquo;...{p.excerpt}...&rdquo;
                </p>
              ))}
            </div>
          )}

          {report.vibeAudit.betterAlternatives.length > 0 ? (
            <div className="grid gap-2 md:grid-cols-2">
              {report.vibeAudit.betterAlternatives.map((alt, i) => (
                <div key={i} className="rounded-lg border border-border bg-secondary/35 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                      {alt.area}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    <strong className="text-foreground">Found:</strong> {alt.current}
                  </p>
                  <p className="text-[11px] text-foreground/90">
                    <strong className="text-success">Better:</strong> {alt.recommended}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Zero placeholder leaks, dead hash links, or major vibe-coding traps detected on the entry view.
            </p>
          )}
        </section>
      )}

      {/* Findings Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div role="tablist" aria-label="Report views" className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-xs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'confirmed'}
            onClick={() => setTab('confirmed')}
            className={cn(
              'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 font-medium transition-colors',
              tab === 'confirmed' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <AlertTriangle className="size-3.5 text-warning" />
            Confirmed Glitches ({confirmedCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ai'}
            onClick={() => setTab('ai')}
            className={cn(
              'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 font-medium transition-colors',
              tab === 'ai' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Sparkles className="size-3.5 text-primary" />
            AI Visual Critique ({aiCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'coverage'}
            onClick={() => setTab('coverage')}
            className={cn(
              'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 font-medium transition-colors',
              tab === 'coverage' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Layers className="size-3.5" />
            Coverage Matrix ({report.artifacts.length} viewports)
          </button>
        </div>

        {tab !== 'coverage' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-8 w-56 items-center gap-2 rounded-md border border-input bg-card px-2.5 text-xs">
              <Search className="size-3.5 shrink-0 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setFilter({ q: e.target.value })}
                placeholder="Search findings..."
                className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
              />
            </div>

            <div className="inline-flex rounded-md border border-border bg-secondary p-0.5 text-xs">
              {(['', 'critical', 'warning', 'polish'] as const).map((s) => (
                <button
                  key={s || 'all'}
                  type="button"
                  onClick={() => setFilter({ sev: s })}
                  className={cn(
                    'cursor-pointer rounded px-2.5 py-1 capitalize transition-colors',
                    sev === s ? 'bg-card font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {s || 'All'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* TAB CONTENT: COVERAGE MATRIX OR SPLIT-PANEL INSPECTOR */}
      {tab === 'coverage' ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="border-b border-border px-5 py-3">
              <h3 className="text-sm font-semibold text-foreground">Category Coverage Matrix</h3>
            </div>
            <div className="divide-y divide-border text-xs">
              {report.categoryScores.map((c) => (
                <div key={c.category} className="grid grid-cols-1 gap-2 px-5 py-3.5 sm:grid-cols-4 sm:items-center">
                  <span className="font-medium text-foreground">{CATEGORY_META[c.category].label}</span>
                  <span className="font-mono text-muted-foreground">Weight {CATEGORY_META[c.category].weight}</span>
                  <span className="font-mono capitalize text-foreground">{c.score === null ? 'Not Tested' : c.status}</span>
                  <span className="text-muted-foreground">
                    {c.notes ?? (c.score === null ? 'Signal unavailable during run.' : 'Verified from runtime evidence.')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {report.artifacts.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Captured Viewport Artifacts (Annotated)</h3>
              <div className="grid gap-4 sm:grid-cols-3">
                {report.artifacts.map((art) => {
                  const vpIssues = report.issues.filter(
                    (i) => (i.viewport ?? 'desktop') === (art.viewport ?? 'desktop')
                  );
                  return (
                    <div key={art.id} className="overflow-hidden rounded-xl border border-border bg-card shadow-soft p-3">
                      <AnnotatedScreenshot
                        src={art.storageKey}
                        viewport={art.viewport ?? 'desktop'}
                        allViewportIssues={vpIssues}
                        onSelectIssue={(id) => {
                          setSelectedId(id);
                          setTab('confirmed');
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
              No viewport screenshot artifacts were uploaded for this audit.
            </div>
          )}
        </div>
      ) : tabIssues.length === 0 ? (
        <Panel className="rounded-xl p-10 text-center">
          <Check className="mx-auto size-7 text-success" />
          <h3 className="mt-3 text-base font-semibold text-foreground">
            {tab === 'ai' ? 'No AI visual critique items' : 'Zero confirmed glitches matching filters'}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground max-w-md mx-auto">
            {tab === 'ai'
              ? 'Either AI visual critique found no legible defects >= 75% confidence, or AI critique was disabled for this run.'
              : 'All deterministic assertions in this view passed, or clear your search/severity filters to inspect other findings.'}
          </p>
          {(q || sev || cat) && (
            <button
              type="button"
              onClick={() => setFilter({ q: '', sev: '', cat: '' })}
              className="mt-4 cursor-pointer rounded-md border border-border px-3.5 py-1.5 text-xs font-medium hover:bg-secondary"
            >
              Clear Filters
            </button>
          )}
        </Panel>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
          {/* LEFT: Findings List with Screenshot Thumbnails + Triage State */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1 text-[10.5px] font-mono text-muted-foreground">
              <span>{tabIssues.length} item(s) · {resolvedIds.filter((id) => tabIssues.some((t) => t.id === id)).length} resolved</span>
              {prefs.showShortcutHints && (
                <span className="hidden md:inline">J/K move · X mark fixed · C copy prompt</span>
              )}
            </div>
            {tabIssues.map((iss) => {
              const active = selectedIssue?.id === iss.id;
              const isResolved = resolvedIds.includes(iss.id);
              const thumb = matchingArtifactForIssue(iss);
              return (
                <button
                  key={iss.id}
                  type="button"
                  onClick={() => setSelectedId(iss.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-colors',
                    active ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary/50',
                    isResolved && 'opacity-60'
                  )}
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb.storageKey}
                      alt=""
                      className="hidden sm:block size-14 shrink-0 rounded-md border border-border object-cover object-top bg-secondary"
                    />
                  ) : null}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {isResolved && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-success/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-success">
                            <Check className="size-2.5" /> Fixed
                          </span>
                        )}
                        <span className={cn('rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase', SEVERITY_BADGE[iss.severity])}>
                          {iss.severity}
                        </span>
                        <span className="text-xs text-muted-foreground">{CATEGORY_META[iss.category].label}</span>
                        {iss.viewport && (
                          <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] capitalize text-muted-foreground">
                            {iss.viewport}
                          </span>
                        )}
                      </div>
                      <span className="tabular font-mono text-[11px] text-muted-foreground">
                        {Math.round(iss.confidence * 100)}% conf
                      </span>
                    </div>
                    <h3 className={cn('text-sm font-semibold text-foreground leading-snug', isResolved && 'line-through')}>{iss.title}</h3>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{iss.description}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* RIGHT: Selected Finding Split Evidence Inspector */}
          {selectedIssue ? (
            <aside className="h-fit space-y-4 rounded-xl border border-border bg-card p-5 shadow-soft lg:sticky lg:top-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={cn('rounded border px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase', SEVERITY_BADGE[selectedIssue.severity])}>
                    {selectedIssue.severity}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {Math.round(selectedIssue.confidence * 100)}% confidence
                  </span>
                </div>
                <span className="rounded border border-border bg-secondary px-2 py-0.5 font-mono text-[10.5px] text-foreground">
                  {selectedIssue.source === 'deterministic' ? 'Confirmed Deterministic' : 'AI Visual Critique'}
                </span>
              </div>

              <div>
                <h2 className="text-base font-semibold text-foreground">{selectedIssue.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{selectedIssue.description}</p>
              </div>

              {selectedArtifact && (
                <AnnotatedScreenshot
                  src={selectedArtifact.storageKey}
                  viewport={selectedArtifact.viewport ?? selectedIssue.viewport ?? 'desktop'}
                  selectedIssue={selectedIssue}
                  allViewportIssues={tabIssues.filter(
                    (i) => (i.viewport ?? 'desktop') === (selectedArtifact.viewport ?? selectedIssue.viewport ?? 'desktop')
                  )}
                  onSelectIssue={(id) => setSelectedId(id)}
                />
              )}

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Technical Evidence</p>
                {selectedIssue.evidence.map((ev, idx) => (
                  <div key={idx} className="space-y-1.5 rounded-lg border border-border bg-secondary/50 p-3 font-mono text-[11px]">
                    <p className="font-semibold text-foreground uppercase">{ev.type}</p>
                    <p className="text-muted-foreground break-words">{ev.summary}</p>
                    {ev.selector && (
                      <div className="rounded bg-background px-2 py-1 text-foreground">
                        <span className="text-muted-foreground">Selector: </span>
                        {ev.selector}
                      </div>
                    )}
                    {ev.requestUrl && (
                      <div className="rounded bg-background px-2 py-1 text-muted-foreground break-all">
                        <span className="text-foreground">Request URL: </span>
                        {ev.requestUrl}
                      </div>
                    )}
                    {ev.statusCode !== undefined && (
                      <div className="rounded bg-background px-2 py-1 text-foreground">
                        <span className="text-muted-foreground">HTTP Status: </span>
                        {ev.statusCode}
                      </div>
                    )}
                    {ev.stackTrace && (
                      <pre className="overflow-x-auto rounded bg-terminal p-2 text-[10.5px] text-terminal-foreground">
                        {ev.stackTrace}
                      </pre>
                    )}
                  </div>
                ))}
              </div>

              {selectedIssue.sourceLocation && (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/60 px-3 py-2 font-mono text-[11px]">
                  <FileCode2 className="size-3.5 shrink-0 text-primary" />
                  <span className="truncate text-foreground">
                    {selectedIssue.sourceLocation.filePath}
                    {selectedIssue.sourceLocation.startLine ? `:${selectedIssue.sourceLocation.startLine}` : ''}
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Suggested Fix</p>
                <p className="text-xs leading-relaxed text-foreground">{selectedIssue.suggestedFix}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleResolved(selectedIssue.id)}
                  className={cn(
                    'flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors',
                    resolvedIds.includes(selectedIssue.id)
                      ? 'border-success/40 bg-success/10 text-success'
                      : 'border-border bg-background text-foreground hover:bg-secondary'
                  )}
                >
                  <Check className="size-3.5" />
                  {resolvedIds.includes(selectedIssue.id) ? 'Fixed' : 'Mark Fixed'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextReliable(selectedIssue.copyFixPrompt);
                    if (ok) {
                      toast.success('Copied Copy-Fix Prompt for Cursor / Claude / Antigravity');
                    } else {
                      toast.error('Clipboard copy blocked — select prompt text manually');
                    }
                  }}
                  className="flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-primary text-xs font-medium text-primary-foreground hover:opacity-90"
                >
                  <ClipboardCopy className="size-3.5" /> Copy Fix Prompt
                </button>
              </div>
            </aside>
          ) : null}
        </div>
      )}

      {/* Share & README Badge Dialog */}
      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="max-w-lg bg-card p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Share Public Scorecard &amp; README Badge</DialogTitle>
            <DialogDescription className="text-xs">
              Publish this verified pre-flight scorecard cleanly or embed a live SVG badge in your GitHub README.
            </DialogDescription>
          </DialogHeader>
          {(() => {
            const origin = typeof window !== 'undefined' ? window.location.origin : 'https://probeqa.dev';
            const publicUrl = `${origin}/r/${encodeURIComponent(report.runId)}`;
            const badgeUrl = `${origin}/api/runs/${encodeURIComponent(report.runId)}/badge.svg`;
            const mdBadge = `[![Probe Score](${badgeUrl})](${publicUrl})`;
            return (
              <div className="space-y-4 pt-2">
                <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/40 px-4 py-3">
                  <span className="text-xs font-medium text-muted-foreground">Live SVG Preview</span>
                  <img
                    src={`/api/runs/${encodeURIComponent(report.runId)}/badge.svg`}
                    alt="Probe Score Badge"
                    className="h-6"
                  />
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Public Scorecard URL
                  </p>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={publicUrl}
                      className="h-9 flex-1 rounded-md border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextReliable(publicUrl);
                        if (ok) toast.success('Copied public scorecard URL');
                        else toast.error('Copy failed');
                      }}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-border bg-secondary px-3 text-xs font-medium hover:bg-tertiary"
                    >
                      <ClipboardCopy className="size-3.5" /> Copy
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    GitHub README Markdown Badge
                  </p>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={mdBadge}
                      className="h-9 flex-1 rounded-md border border-input bg-background px-2.5 font-mono text-xs text-foreground"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextReliable(mdBadge);
                        if (ok) toast.success('Copied GitHub README Markdown badge');
                        else toast.error('Copy failed');
                      }}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90"
                    >
                      <ClipboardCopy className="size-3.5" /> Copy Badge
                    </button>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <Link
                    href={`/r/${encodeURIComponent(report.runId)}`}
                    target="_blank"
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-xs font-medium hover:bg-secondary"
                  >
                    <ExternalLink className="size-3.5" /> Open Public Card
                  </Link>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Loading audit report...</div>}>
      <ReportInner />
    </Suspense>
  );
}
