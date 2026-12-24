'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Crosshair,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';

import { copyTextReliable } from '@/lib/probe/clipboard';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import { useVaultState } from '@/lib/probe/vault';
import { cn } from '@/lib/utils';

type Severity = 'critical' | 'warning' | 'polish';

interface RecentFinding {
  runId: string;
  targetUrl: string;
  issue: {
    id: string;
    severity: Severity;
    category: string;
    title: string;
    description: string;
    timestamp: string;
  };
}

const RESOLVED_KEY = 'probe-fixes-resolved-v1';

const SEV_STYLE: Record<Severity, string> = {
  critical: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  polish: 'border-border bg-secondary text-muted-foreground',
};

const SEV_ORDER: Record<Severity, number> = { critical: 0, warning: 1, polish: 2 };

function buildFixPrompt(item: RecentFinding): string {
  return [
    `Fix this verified issue found by Probe:`,
    `- Title: ${item.issue.title}`,
    `- Severity: ${item.issue.severity.toUpperCase()}`,
    `- Category: ${item.issue.category}`,
    `- Target: ${item.targetUrl}`,
    `- Evidence: ${item.issue.description}`,
    ``,
    `Constraints: Fix the root cause cleanly without breaking existing behavior, keep types strict, and verify the issue no longer reproduces.`,
  ].join('\n');
}

export default function FixesInboxPage() {
  const { vault } = useVaultState();
  const [findings, setFindings] = useState<RecentFinding[]>([]);
  const [storage, setStorage] = useState<string>('loading');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sevFilter, setSevFilter] = useState<Severity | 'all'>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [showResolved, setShowResolved] = useState(false);
  const [resolvedKeys, setResolvedKeys] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RESOLVED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) setResolvedKeys(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  async function loadFindings() {
    setLoading(true);
    try {
      const res = await fetch('/api/findings/recent?limit=100');
      if (res.ok) {
        const data = (await res.json()) as { findings?: RecentFinding[]; storage?: string };
        setFindings(data.findings ?? []);
        setStorage(data.storage ?? 'neon_postgres');
      }
    } catch {
      toast.error('Failed to load findings');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadFindings();
  }, []);

  function toggleResolved(key: string) {
    setResolvedKeys((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        window.localStorage.setItem(RESOLVED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const visibleFindingsPool = useMemo(() => {
    const hiddenRuns = new Set([...vault.lockedRunIds, ...vault.archivedRunIds]);
    return findings.filter((f) => !hiddenRuns.has(f.runId));
  }, [findings, vault.lockedRunIds, vault.archivedRunIds]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const f of visibleFindingsPool) set.add(f.issue.category);
    return Array.from(set).sort();
  }, [visibleFindingsPool]);

  const counts = useMemo(() => {
    let open = 0;
    let critical = 0;
    let warning = 0;
    let resolved = 0;
    for (const f of visibleFindingsPool) {
      const key = `${f.runId}:${f.issue.id}`;
      if (resolvedKeys.includes(key)) {
        resolved++;
      } else {
        open++;
        if (f.issue.severity === 'critical') critical++;
        if (f.issue.severity === 'warning') warning++;
      }
    }
    return { open, critical, warning, resolved };
  }, [visibleFindingsPool, resolvedKeys]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...visibleFindingsPool]
      .filter((f) => {
        const key = `${f.runId}:${f.issue.id}`;
        const isRes = resolvedKeys.includes(key);
        if (!showResolved && isRes) return false;
        if (sevFilter !== 'all' && f.issue.severity !== sevFilter) return false;
        if (catFilter !== 'all' && f.issue.category !== catFilter) return false;
        if (
          q &&
          !`${f.issue.title} ${f.issue.description} ${f.targetUrl} ${f.issue.category}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => SEV_ORDER[a.issue.severity] - SEV_ORDER[b.issue.severity]);
  }, [visibleFindingsPool, resolvedKeys, showResolved, sevFilter, catFilter, query]);

  async function copyBatchPrompt() {
    if (visible.length === 0) return;
    const lines = [
      `Fix these ${Math.min(visible.length, 15)} prioritized issues discovered by Probe:`,
      '',
      ...visible.slice(0, 15).flatMap((item, idx) => [
        `${idx + 1}. [${item.issue.severity.toUpperCase()}] ${item.issue.title}`,
        `   - Target: ${item.targetUrl} (${item.issue.category})`,
        `   - Evidence: ${item.issue.description}`,
        '',
      ]),
      'Preserve existing tests and types, then re-run Probe to verify.',
    ];
    const ok = await copyTextReliable(lines.join('\n'));
    if (ok) toast.success(`Copied fix prompt for ${Math.min(visible.length, 15)} issue(s)`);
    else toast.error('Clipboard copy blocked');
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-foreground">
              Fixes Inbox
            </h1>
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
              {storage === 'neon_postgres' ? 'Neon PG' : storage === 'memory_dev' ? 'Memory' : '...'}
            </span>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Unified queue of verified glitches across all scanned sites. Copy fix prompts straight into Cursor, Antigravity, or Claude Code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadFindings()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} /> Refresh
          </button>
          <button
            type="button"
            disabled={visible.length === 0}
            onClick={copyBatchPrompt}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
          >
            <ClipboardCopy className="size-3.5" /> Copy Visible ({Math.min(visible.length, 15)})
          </button>
        </div>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Open Fixes</p>
          <p className="tabular mt-1 text-2xl font-semibold text-foreground">{counts.open}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-destructive">Critical</p>
          <p className="tabular mt-1 text-2xl font-semibold text-destructive">{counts.critical}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-warning">Warnings</p>
          <p className="tabular mt-1 text-2xl font-semibold text-warning">{counts.warning}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-success">Marked Fixed</p>
          <p className="tabular mt-1 text-2xl font-semibold text-success">{counts.resolved}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-8 w-56 items-center gap-2 rounded-md border border-border bg-card px-2.5 text-xs">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter glitches or sites..."
              className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
            />
          </div>

          <div className="inline-flex rounded-md border border-border bg-secondary p-0.5 text-xs">
            {(['all', 'critical', 'warning', 'polish'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSevFilter(s)}
                className={cn(
                  'cursor-pointer rounded px-2.5 py-1 capitalize transition-colors',
                  sevFilter === s ? 'bg-card font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {s}
              </button>
            ))}
          </div>

          {categories.length > 0 && (
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              aria-label="Filter by category"
              className="h-8 rounded-md border border-border bg-card px-2 text-xs text-foreground outline-hidden"
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c.replace('_', ' ')}
                </option>
              ))}
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowResolved((v) => !v)}
          className={cn(
            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
            showResolved
              ? 'border-success/30 bg-success/10 text-success'
              : 'border-border bg-card text-muted-foreground hover:text-foreground'
          )}
        >
          <CheckCircle2 className="size-3.5" />
          {showResolved ? 'Showing resolved' : 'Hide resolved'}
        </button>
      </div>

      {/* Findings List */}
      {loading ? (
        <div className="rounded-xl border border-border bg-card py-16 text-center text-xs text-muted-foreground">
          Loading real findings from database...
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center space-y-3">
          {findings.length === 0 ? (
            <>
              <Crosshair className="mx-auto size-7 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">No scan findings yet</p>
              <p className="text-xs text-muted-foreground">
                Run a target scan from Target Bay and verified issues will collect right here.
              </p>
              <Link
                href="/app"
                className="inline-flex h-8 items-center rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground"
              >
                Open Target Bay
              </Link>
            </>
          ) : (
            <>
              <CheckCircle2 className="mx-auto size-7 text-success" />
              <p className="text-sm font-medium text-foreground">All matching fixes are clear</p>
              <p className="text-xs text-muted-foreground">
                Adjust filters or toggle &ldquo;Showing resolved&rdquo; to review closed issues.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {visible.map((item) => {
            const key = `${item.runId}:${item.issue.id}`;
            const isResolved = resolvedKeys.includes(key);
            return (
              <div
                key={key}
                className={cn(
                  'flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-start sm:justify-between',
                  isResolved ? 'opacity-55' : 'hover:bg-secondary/35'
                )}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleResolved(key)}
                    aria-label={isResolved ? 'Mark as open' : 'Mark as fixed'}
                    className={cn(
                      'mt-0.5 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors',
                      isResolved
                        ? 'border-success bg-success text-background'
                        : 'border-border hover:border-foreground'
                    )}
                  >
                    {isResolved && <Check className="size-3" />}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase',
                          SEV_STYLE[item.issue.severity]
                        )}
                      >
                        {item.issue.severity === 'critical' ? (
                          <ShieldAlert className="size-2.5" />
                        ) : (
                          <AlertTriangle className="size-2.5" />
                        )}
                        {item.issue.severity}
                      </span>
                      <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        {item.issue.category}
                      </span>
                      <span className="truncate font-mono text-[11px] text-muted-foreground">
                        {stripScheme(item.targetUrl)}
                      </span>
                    </div>

                    <p className={cn('text-sm font-medium text-foreground', isResolved && 'line-through')}>
                      {item.issue.title}
                    </p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      {item.issue.description}
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground/80">
                      {formatDateTime(item.issue.timestamp)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 pl-8 sm:pl-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextReliable(buildFixPrompt(item));
                      if (ok) toast.success('Copied fix prompt');
                      else toast.error('Clipboard copy blocked');
                    }}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-secondary"
                  >
                    <ClipboardCopy className="size-3 text-primary" /> Copy Fix
                  </button>
                  <Link
                    href={`/app/reports/${encodeURIComponent(item.runId)}`}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    Report <ArrowUpRight className="size-3" />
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
