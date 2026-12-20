import React from 'react';
import Link from 'next/link';
import type { Category } from '@probe/schemas';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

import { ProbeLogo } from '@/components/probe/logo';
import { ScoreRing, TONE_TEXT } from '@/components/probe/primitives';
import { formatDateTime, scoreTone, stripScheme } from '@/lib/probe/format';
import { getRun } from '@/lib/server/store';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const CATEGORY_META: Record<Category, { label: string; weight: string }> = {
  reliability: { label: 'Reliability', weight: '30%' },
  ui_ux: { label: 'UI / UX', weight: '25%' },
  performance: { label: 'Performance', weight: '20%' },
  security: { label: 'Security', weight: '15%' },
  seo_a11y: { label: 'SEO & A11y', weight: '10%' },
};

export default async function PublicScorecardPage({
  params,
}: {
  params: Promise<{ scanId: string }>;
}) {
  const { scanId } = await params;
  const run = await getRun(decodeURIComponent(scanId)).catch(() => null);
  const report = run?.report ?? null;

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border bg-background/95">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="inline-flex items-center">
            <ProbeLogo size={22} />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/app/new-scan"
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              Audit Your App <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 space-y-6">
        {!report ? (
          <div className="rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center space-y-3">
            <ShieldAlert className="mx-auto size-8 text-muted-foreground" />
            <h1 className="text-lg font-semibold">Public Scorecard Not Found</h1>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              This audit ID does not have a completed public report in Probe.
            </p>
            <div className="pt-2">
              <Link
                href="/"
                className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
              >
                Run Free Audit
              </Link>
            </div>
          </div>
        ) : (
          <>
            {report.scoreCapApplied && (
              <div className="flex items-center gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive">
                <ShieldAlert className="size-4 shrink-0" />
                <span>
                  <strong className="font-semibold">Score Cap Triggered:</strong> {report.scoreCapApplied}
                </span>
              </div>
            )}

            <section className="rounded-2xl border border-border bg-card p-6 shadow-soft space-y-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <ScoreRing score={report.overallScore} />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                      <ShieldCheck className="size-3 text-primary" /> Verified Probe Pre-Flight Scorecard
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">{report.runId}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <h1 className="truncate text-xl sm:text-2xl font-semibold tracking-tight">
                      {stripScheme(report.targetUrl)}
                    </h1>
                    <a
                      href={report.targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open inspected website"
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="size-4" />
                    </a>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">
                    Inspected {formatDateTime(report.startedAt)} · {report.executionMode.replace('_', ' ')}
                  </p>
                </div>
                <img
                  src={`/api/runs/${encodeURIComponent(report.runId)}/badge.svg`}
                  alt={`Probe score ${report.overallScore ?? 'Not Tested'}`}
                  className="h-6 shrink-0 self-start sm:self-center"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {report.categoryScores.map((c) => {
                  const meta = CATEGORY_META[c.category];
                  const isUntested = c.score === null || c.status === 'not_tested';
                  return (
                    <div key={c.category} className="rounded-xl border border-border bg-background p-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">{meta.label}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">{meta.weight}</span>
                      </div>
                      <p
                        className={cn(
                          'tabular mt-1.5 font-mono text-xl font-semibold',
                          isUntested ? 'text-muted-foreground text-sm' : TONE_TEXT[scoreTone(c.score)]
                        )}
                      >
                        {isUntested ? 'Not Tested' : `${c.score}/100`}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Summary Findings Overview */}
            <section className="rounded-2xl border border-border bg-card p-6 shadow-soft space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Inspection Findings Summary</h2>
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="rounded border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-destructive">
                    {report.issues.filter((i) => i.severity === 'critical').length} Critical
                  </span>
                  <span className="rounded border border-warning/30 bg-warning/10 px-2 py-0.5 text-warning">
                    {report.issues.filter((i) => i.severity === 'warning').length} Warning
                  </span>
                  <span className="rounded border border-border bg-secondary px-2 py-0.5 text-muted-foreground">
                    {report.issues.filter((i) => i.severity === 'polish').length} Polish
                  </span>
                </div>
              </div>

              {report.issues.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-4 text-xs text-success">
                  <CheckCircle2 className="size-4 shrink-0" />
                  Zero glitches, broken assets, or passive security header issues detected in this audit.
                </div>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border bg-background">
                  {report.issues.slice(0, 8).map((iss) => (
                    <div key={iss.id} className="flex items-start justify-between gap-3 p-3.5 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase',
                              iss.severity === 'critical'
                                ? 'bg-destructive/10 text-destructive'
                                : iss.severity === 'warning'
                                  ? 'bg-warning/10 text-warning'
                                  : 'bg-secondary text-muted-foreground'
                            )}
                          >
                            {iss.severity}
                          </span>
                          <span className="font-medium text-foreground truncate">{iss.title}</span>
                        </div>
                        <p className="text-muted-foreground line-clamp-2">{iss.description}</p>
                      </div>
                      <AlertTriangle className="size-3.5 shrink-0 text-muted-foreground/60 mt-0.5" />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
                <Link
                  href={`/app/reports/${encodeURIComponent(report.runId)}`}
                  className="font-medium text-primary hover:underline"
                >
                  Open Full Engineering Inspector →
                </Link>
                <Link
                  href="/"
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 font-medium text-primary-foreground hover:opacity-90"
                >
                  Test Your Own Site Free <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
