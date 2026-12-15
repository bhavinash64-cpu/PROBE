'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { AuditReport, Issue } from '@probe/schemas';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Cloud,
  ExternalLink,
  FolderKanban,
  Globe,
  Info,
  Radio,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';

import { formatDateTime, scoreTone, stripScheme } from '@/lib/probe/format';
import { validateScanUrl } from '@/lib/probe/url';
import type { WorkspaceHealth, WorkspaceProject, WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

interface FeedFinding {
  runId: string;
  targetUrl: string;
  issue: Issue;
}

const SEV_STYLE: Record<Issue['severity'], string> = {
  critical: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  polish: 'border-border bg-secondary text-muted-foreground',
};

export default function OverviewPage() {
  const router = useRouter();
  const [urlInput, setUrlInput] = useState('');
  const [launchMode, setLaunchMode] = useState<'cloud' | 'cli'>('cloud');
  const [urlError, setUrlError] = useState<string | null>(null);

  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [runs, setRuns] = useState<WorkspaceRun[]>([]);
  const [health, setHealth] = useState<WorkspaceHealth | null>(null);
  const [recentFindings, setRecentFindings] = useState<FeedFinding[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/projects').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/runs').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/health').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        async ([pData, rData, hData]: [
          { projects?: WorkspaceProject[] } | null,
          { runs?: WorkspaceRun[] } | null,
          WorkspaceHealth | null,
        ]) => {
          if (!active) return;
          const loadedProjects = pData?.projects ?? [];
          const loadedRuns = rData?.runs ?? [];
          setProjects(loadedProjects);
          setRuns(loadedRuns);
          if (hData) setHealth(hData);
          setLoading(false);

          // Load real issues from the latest 5 completed reports (zero fabrication)
          const completedIds = loadedRuns.filter((r) => r.status === 'completed').slice(0, 5);
          const reports = await Promise.all(
            completedIds.map(async (r) => {
              const res = await fetch(`/api/runs/${encodeURIComponent(r.id)}/report`).catch(() => null);
              if (!res?.ok) return null;
              const payload = (await res.json()) as { report?: AuditReport };
              return payload.report ?? null;
            })
          );
          if (!active) return;
          const items: FeedFinding[] = [];
          for (const rep of reports) {
            if (!rep) continue;
            for (const iss of rep.issues) {
              items.push({ runId: rep.runId, targetUrl: rep.targetUrl, issue: iss });
            }
          }
          const order = { critical: 0, warning: 1, polish: 2 } as const;
          items.sort((a, b) => order[a.issue.severity] - order[b.issue.severity]);
          setRecentFindings(items);
        }
      )
      .catch(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const completedRuns = useMemo(() => runs.filter((r) => r.status === 'completed'), [runs]);
  const activeRuns = useMemo(
    () => runs.filter((r) => r.status === 'running' || r.status === 'queued'),
    [runs]
  );

  const scoredRuns = useMemo(
    () => completedRuns.filter((r): r is WorkspaceRun & { overallScore: number } => r.overallScore !== null),
    [completedRuns]
  );

  const averageScore = useMemo(() => {
    if (scoredRuns.length === 0) return null;
    const sum = scoredRuns.reduce((acc, r) => acc + r.overallScore, 0);
    return Math.round(sum / scoredRuns.length);
  }, [scoredRuns]);

  const openGlitchesCount = useMemo(
    () =>
      recentFindings.filter(
        (f) => f.issue.severity === 'critical' || f.issue.severity === 'warning'
      ).length,
    [recentFindings]
  );

  const localCliCommand = useMemo(() => {
    const clean = urlInput.trim() || 'http://localhost:3000';
    return `npx @probe/cli scan ${clean} --stress --repo . --upload ${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}`;
  }, [urlInput]);

  function handleQuickLaunch(e: React.FormEvent) {
    e.preventDefault();
    const raw = urlInput.trim();
    if (launchMode === 'cli' || /localhost|127\.0\.0\.1/i.test(raw)) {
      if (launchMode === 'cloud' && /localhost|127\.0\.0\.1/i.test(raw)) {
        setLaunchMode('cli');
        setUrlError('Localhost URLs cannot be scanned from cloud workers. Use Local CLI command below.');
        return;
      }
      void navigator.clipboard.writeText(localCliCommand);
      toast.success('Copied Localhost CLI command to clipboard');
      return;
    }

    const res = validateScanUrl(raw);
    if (!res.ok) {
      setUrlError(res.error);
      return;
    }
    router.push(`/app/live?url=${encodeURIComponent(res.url)}`);
  }

  return (
    <div className="space-y-6">
      {/* 1. Welcome Header + Environment Health */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-wider text-muted-foreground">
            Engineering Command Centre
          </p>
          <h2 className="mt-1 text-[28px] font-semibold tracking-tight leading-9 text-foreground">
            Pre-flight Quality Workspace
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Real browser verification, glitch capture, and evidence-backed diagnostics across your apps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs text-muted-foreground">
            <span
              className={cn(
                'size-2 rounded-full',
                health?.database === 'connected' ? 'bg-success' : 'bg-warning'
              )}
            />
            {health?.database === 'connected' ? 'Neon PG live' : 'Connecting DB'}
          </span>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs text-muted-foreground">
            <Sparkles className="size-3.5 text-primary" />
            {health?.ai.nvidiaConfigured && health?.ai.openRouterConfigured
              ? 'NVIDIA + OpenRouter'
              : health?.ai.nvidiaConfigured
                ? 'NVIDIA NIM'
                : health?.ai.openRouterConfigured
                  ? 'OpenRouter Vision'
                  : 'AI idle'}
          </span>
          <Link
            href="/app/new-scan"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
          >
            Full configuration <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>

      {/* 2–4. Prominent Quick Audit Launcher */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-semibold text-foreground">Quick Audit Launcher</h3>
            <p className="text-[13px] text-muted-foreground">
              Launch a hosted Safe Cloud browser inspection or run the zero-tunnel Local CLI.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Execution mode"
            className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={launchMode === 'cloud'}
              onClick={() => {
                setLaunchMode('cloud');
                setUrlError(null);
              }}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 font-medium transition-colors',
                launchMode === 'cloud'
                  ? 'bg-card text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Cloud className="size-3.5 text-primary" /> Safe Cloud
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={launchMode === 'cli'}
              onClick={() => {
                setLaunchMode('cli');
                setUrlError(null);
              }}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 font-medium transition-colors',
                launchMode === 'cli'
                  ? 'bg-card text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Terminal className="size-3.5" /> Local CLI
            </button>
          </div>
        </div>

        <form onSubmit={handleQuickLaunch} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (urlError) setUrlError(null);
              }}
              placeholder={launchMode === 'cli' ? 'http://localhost:3000' : 'https://your-app.com'}
              spellCheck={false}
              aria-label="Application URL"
              className={cn(
                'h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 font-mono text-sm text-foreground outline-hidden placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20',
                urlError && 'border-destructive focus:border-destructive focus:ring-destructive/20'
              )}
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
          >
            {launchMode === 'cli' ? (
              <>
                <ClipboardCopy className="size-4" /> Copy CLI Command
              </>
            ) : (
              <>
                <Activity className="size-4" /> Start Inspection
              </>
            )}
          </button>
        </form>

        {urlError && (
          <p role="alert" className="mt-2.5 flex items-center gap-1.5 text-xs text-destructive">
            <AlertCircle className="size-3.5 shrink-0" />
            <span>{urlError}</span>
          </p>
        )}

        {launchMode === 'cli' ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/70 px-3 py-2 text-xs">
            <code className="truncate font-mono text-[12px] text-foreground">{localCliCommand}</code>
            <Link href="/app/cli" className="shrink-0 font-medium text-primary hover:underline">
              Open CLI &amp; Pairing →
            </Link>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-success" />
              Safe Mode enforced: blocks destructive mutations, payments &amp; private IPs
            </span>
            <Link href="/app/new-scan" className="inline-flex min-h-10 md:min-h-0 items-center font-medium text-foreground hover:text-primary">
              Customize viewports &amp; limits →
            </Link>
          </div>
        )}
      </section>

      {/* 5. Four Compact KPI Cards + Real Trend Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Workspace metrics">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Tracked Sites</span>
            <FolderKanban className="size-4 text-muted-foreground" />
          </div>
          <p className="tabular mt-2 text-[32px] font-semibold tracking-tight leading-10 text-foreground">
            {loading ? '—' : projects.length}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Persisted in Neon PG</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Completed Audits</span>
            <CheckCircle2 className="size-4 text-success" />
          </div>
          <p className="tabular mt-2 text-[32px] font-semibold tracking-tight leading-10 text-foreground">
            {loading ? '—' : completedRuns.length}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {runs.length} total recorded runs
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Average Score</span>
            <Activity className="size-4 text-primary" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p
              className={cn(
                'tabular text-[32px] font-semibold tracking-tight leading-10',
                averageScore === null
                  ? 'text-muted-foreground'
                  : scoreTone(averageScore) === 'good'
                    ? 'text-success'
                    : scoreTone(averageScore) === 'warn'
                      ? 'text-warning'
                      : 'text-destructive'
              )}
            >
              {loading ? '—' : averageScore === null ? '—' : `${averageScore}`}
            </p>
            {scoredRuns.length >= 2 && (
              <div className="flex h-7 items-end gap-1" aria-label="Recent audit score trajectory">
                {scoredRuns
                  .slice(0, 6)
                  .reverse()
                  .map((r) => (
                    <span
                      key={r.id}
                      title={`${stripScheme(r.targetUrl)}: ${r.overallScore}/100`}
                      className="w-1.5 rounded-xs bg-primary/70"
                      style={{ height: `${Math.max(18, Math.round((r.overallScore / 100) * 100))}%` }}
                    />
                  ))}
              </div>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {scoredRuns.length === 0 ? 'Run first scan to measure' : `Across ${scoredRuns.length} scored audit(s)`}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Open Critical / Warning</span>
            <AlertTriangle className="size-4 text-warning" />
          </div>
          <p className="tabular mt-2 text-[32px] font-semibold tracking-tight leading-10 text-foreground">
            {loading ? '—' : openGlitchesCount}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">From recent completed reports</p>
        </div>
      </section>

      {/* 6. Active Scan Section */}
      {activeRuns.length > 0 ? (
        <section className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Radio className="size-4 animate-pulse" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {activeRuns.length} Active Inspection{activeRuns.length > 1 ? 's' : ''} Running
                </p>
                <p className="truncate font-mono text-xs text-muted-foreground">
                  {stripScheme(activeRuns[0]!.targetUrl)} · {activeRuns[0]!.id} ({activeRuns[0]!.status})
                </p>
              </div>
            </div>
            <Link
              href={`/app/live?runId=${encodeURIComponent(activeRuns[0]!.id)}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              Open Live Workstation <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </section>
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-3.5 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span className="size-2 rounded-full bg-lime ring-2 ring-success/20" />
            <span className="font-medium text-foreground">Active Execution Queue Idle</span>
            <span>· Bounded Playwright worker pool ready (max 3 parallel sessions)</span>
          </div>
          <Link href="/app/live" className="font-medium text-primary hover:underline">
            Open Browser Lab →
          </Link>
        </section>
      )}

      {/* 7 & 8. Operational Feeds: Recent Findings + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* Recent Findings Feed */}
        <section className="rounded-xl border border-border bg-card shadow-soft">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <div>
              <h3 className="text-[15px] font-semibold text-foreground">Recent Findings</h3>
              <p className="text-xs text-muted-foreground">
                Verified defects captured across latest completed reports
              </p>
            </div>
            <Link href="/app/history" className="text-xs font-medium text-primary hover:underline">
              All reports →
            </Link>
          </div>

          {recentFindings.length === 0 ? (
            <div className="p-6 text-center">
              <Info className="mx-auto size-6 text-muted-foreground" />
              <p className="mt-2.5 text-sm font-medium text-foreground">
                {completedRuns.length === 0 ? 'No verified issues yet' : 'Latest completed audits reported 0 open glitches'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">
                {completedRuns.length === 0
                  ? 'Submit a public URL above or run Probe CLI locally to populate real runtime traces, layout metrics, and fix prompts.'
                  : 'All checked console, HTTP, header, and layout assertions passed cleanly.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recentFindings.slice(0, 7).map((item) => (
                <li key={`${item.runId}-${item.issue.id}`}>
                  <Link
                    href={`/app/reports/${encodeURIComponent(item.runId)}?q=${encodeURIComponent(item.issue.title.slice(0, 28))}`}
                    className="flex items-start justify-between gap-3 px-5 py-3 text-sm hover:bg-secondary/60 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            'inline-flex rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase',
                            SEV_STYLE[item.issue.severity]
                          )}
                        >
                          {item.issue.severity}
                        </span>
                        <span className="truncate font-mono text-[11px] text-muted-foreground">
                          {stripScheme(item.targetUrl)}
                        </span>
                      </div>
                      <p className="truncate font-medium text-foreground">{item.issue.title}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground flex items-center gap-1 pt-0.5">
                      <Clock className="size-3" />
                      {formatDateTime(item.issue.timestamp).split('·')[0]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Right Column: Recent Audit Activity + Monitored Projects */}
        <div className="space-y-6">
          <section className="rounded-xl border border-border bg-card shadow-soft">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h3 className="text-[15px] font-semibold text-foreground">Recent Audit Activity</h3>
              <Link href="/app/history" className="text-xs font-medium text-primary hover:underline">
                View table →
              </Link>
            </div>

            {runs.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No audit runs recorded in this workspace yet.
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {runs.slice(0, 5).map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/app/reports/${encodeURIComponent(r.id)}`}
                      className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-secondary/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{stripScheme(r.targetUrl)}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {r.executionMode === 'local_cli' ? 'CLI' : 'Cloud'} · {formatDateTime(r.startedAt)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'tabular shrink-0 font-mono text-xs font-semibold',
                          r.overallScore === null
                            ? 'text-muted-foreground'
                            : r.overallScore >= 85
                              ? 'text-success'
                              : r.overallScore >= 65
                                ? 'text-warning'
                                : 'text-destructive'
                        )}
                      >
                        {r.overallScore === null ? r.status : `${r.overallScore}/100`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 9. Quick Access to Monitored Projects */}
          <section className="rounded-xl border border-border bg-card shadow-soft">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h3 className="text-[15px] font-semibold text-foreground">Monitored Projects</h3>
              <Link href="/app/projects" className="text-xs font-medium text-primary hover:underline">
                All projects →
              </Link>
            </div>

            {projects.length === 0 ? (
              <div className="p-5 space-y-3">
                <p className="text-xs text-muted-foreground">
                  Quick checklists to start monitoring your first app:
                </p>
                <div className="space-y-1.5 text-xs">
                  <Link href="/app/new-scan" className="flex items-center justify-between rounded-md border border-border px-3 py-2 hover:bg-secondary">
                    <span className="flex items-center gap-2 font-medium">
                      <Check className="size-3.5 text-primary" /> Configure hosted Safe Mode audit
                    </span>
                    <ArrowRight className="size-3.5 text-muted-foreground" />
                  </Link>
                  <Link href="/app/cli" className="flex items-center justify-between rounded-md border border-border px-3 py-2 hover:bg-secondary">
                    <span className="flex items-center gap-2 font-medium">
                      <Terminal className="size-3.5 text-primary" /> Pair Probe CLI for localhost
                    </span>
                    <ArrowRight className="size-3.5 text-muted-foreground" />
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {projects.slice(0, 4).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 px-5 py-3 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                      <Link
                        href={`/app/history?project=${encodeURIComponent(p.id)}`}
                        className="truncate font-medium text-foreground hover:text-primary"
                      >
                        {p.name}
                      </Link>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Link
                        href={`/app/new-scan?url=${encodeURIComponent(p.targetUrl)}`}
                        className="rounded border border-border px-2 py-1 font-medium hover:bg-secondary"
                      >
                        Re-scan
                      </Link>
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
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
