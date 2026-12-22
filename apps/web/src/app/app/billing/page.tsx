'use client';

import React, { useMemo, useState } from 'react';
import { Check, Download, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

import {
  computeWorkspaceUsage,
  getPlanSpec,
  PROBE_PLANS,
  SYSTEM_RATE_LIMITS,
  useSelectedPlan,
  type PlanTier,
  type ProbePlanSpec,
} from '@/lib/probe/plans';
import { useWorkspaceHealth, useWorkspaceRuns } from '@/lib/probe/queries';
import { cn } from '@/lib/utils';

function barTone(pct: number): string {
  if (pct >= 90) return 'bg-destructive';
  if (pct >= 70) return 'bg-warning';
  return 'bg-primary';
}

function formatLimit(v: number | 'unlimited', suffix = ''): string {
  if (v === 'unlimited') return 'Unlimited';
  return `${v.toLocaleString('en-US')}${suffix}`;
}

const QUOTA_MATRIX_ROWS: Array<{
  label: string;
  render: (plan: ProbePlanSpec) => string;
}> = [
  { label: 'Cloud browser runs / mo', render: (p) => formatLimit(p.limits.cloudRunsPerMonth) },
  { label: 'Local CLI & desktop runs / mo', render: (p) => formatLimit(p.limits.cliRunsPerMonth) },
  { label: 'GitHub repo & PR reviews / mo', render: (p) => formatLimit(p.limits.githubReviewsPerMonth) },
  { label: 'Deep Soak (5–10m) runs / mo', render: (p) => formatLimit(p.limits.deepSoakPerMonth) },
  { label: 'AI tokens / mo (NVIDIA / OpenRouter)', render: (p) => `${Math.round(p.limits.aiTokensPerMonth / 1000).toLocaleString('en-US')}k` },
  { label: 'Max pages per scan', render: (p) => `${p.limits.maxPagesPerScan}` },
  { label: 'Max bot clicks per scan', render: (p) => `${p.limits.maxClicksPerScan}` },
  { label: 'Concurrent browser workers', render: (p) => `${p.limits.maxConcurrentBrowsers}` },
  { label: 'GitHub tarball file limit', render: (p) => `${p.limits.maxGithubFiles} files` },
  { label: 'Report history retention', render: (p) => `${p.limits.historyDays} days` },
  { label: 'Seats included', render: (p) => `${p.limits.seats}${p.id === 'team' ? ' (+$12/seat)' : ''}` },
];

export default function BillingPage() {
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [selectedTier, setSelectedTier] = useSelectedPlan();
  const { data: runs = [] } = useWorkspaceRuns();
  const { data: health = null } = useWorkspaceHealth();

  const activePlan = getPlanSpec(selectedTier);
  const usage = useMemo(
    () => computeWorkspaceUsage(runs, health, activePlan),
    [runs, health, activePlan]
  );

  const computeMinutes = (usage.totalComputeSec / 60).toFixed(1);

  function exportCsv() {
    const rows = [
      'metric,used,limit',
      `cloud_runs_30d,${usage.cloudRuns30d},${activePlan.limits.cloudRunsPerMonth}`,
      `cli_runs_30d,${usage.cliRuns30d},${activePlan.limits.cliRunsPerMonth}`,
      `ai_tokens,${usage.totalTokens},${activePlan.limits.aiTokensPerMonth}`,
      `compute_seconds,${usage.totalComputeSec},unmetered_preview`,
      `est_spend_usd,${usage.estimatedCostUsd.toFixed(4)},preview`,
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `probe-usage-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(href);
    toast.success('Exported usage CSV');
  }

  function pickPlan(tier: PlanTier) {
    setSelectedTier(tier);
    toast.success(`Previewing ${getPlanSpec(tier).name} plan limits (billing activates at launch)`);
  }

  return (
    <div className="mx-auto max-w-[1040px] space-y-8 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-[24px] font-semibold tracking-tight text-foreground">
            Plans, pricing &amp; usage
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Live 30-day usage from your workspace. Billing checkout opens at public launch.
          </p>
        </div>

        <div className="inline-flex items-center rounded-lg border border-border bg-secondary p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={cn(
              'h-7 cursor-pointer rounded-md px-3 font-medium transition-colors',
              cycle === 'monthly'
                ? 'bg-card text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={cn(
              'h-7 cursor-pointer rounded-md px-3 font-medium transition-colors',
              cycle === 'annual'
                ? 'bg-card text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Annual <span className="ml-1 font-mono text-[10px] text-success">-21%</span>
          </button>
        </div>
      </div>

      {/* Live Usage & Quotas Panel */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-sm font-semibold text-foreground">{activePlan.name} plan usage</h2>
            <span className="tabular font-mono text-xs text-muted-foreground">
              {usage.totalRuns30d} total runs · est. ${usage.estimatedCostUsd.toFixed(3)} · resets {usage.resetDateLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
          >
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Cloud browser runs',
              value: `${usage.cloudRuns30d} / ${activePlan.limits.cloudRunsPerMonth}`,
              sub: `${usage.cloudPct}% of monthly limit`,
              pct: usage.cloudPct,
            },
            {
              label: 'Local CLI & desktop',
              value: `${usage.cliRuns30d} / ${activePlan.limits.cliRunsPerMonth === 'unlimited' ? '∞' : activePlan.limits.cliRunsPerMonth}`,
              sub:
                activePlan.limits.cliRunsPerMonth === 'unlimited'
                  ? 'Unlimited on this plan'
                  : `${usage.cliPct}% of monthly limit`,
              pct: usage.cliPct,
            },
            {
              label: 'AI tokens',
              value: `${Math.round(usage.totalTokens / 1000).toLocaleString('en-US')}k / ${Math.round(activePlan.limits.aiTokensPerMonth / 1000).toLocaleString('en-US')}k`,
              sub: `${usage.tokenPct}% of monthly allowance`,
              pct: usage.tokenPct,
            },
            {
              label: 'Browser compute',
              value: `${computeMinutes} min`,
              sub: `${usage.totalComputeSec}s recorded across runs`,
              pct: Math.min(100, Math.round((usage.totalComputeSec / 3600) * 100)),
            },
          ].map((m) => (
            <div key={m.label} className="space-y-2">
              <div className="space-y-0.5">
                <p className="text-xs text-muted-foreground">{m.label}</p>
                <p className="tabular font-mono text-sm font-semibold text-foreground">{m.value}</p>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className={cn('h-full rounded-full transition-all', barTone(m.pct))}
                  style={{ width: `${m.pct}%` }}
                />
              </div>
              <p className="font-mono text-[10px] text-muted-foreground">{m.sub}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3-Tier Pricing Cards */}
      <section className="grid gap-4 md:grid-cols-3">
        {PROBE_PLANS.map((plan) => {
          const isCurrent = selectedTier === plan.id;
          const price = cycle === 'annual' ? plan.annualPriceUsd : plan.monthlyPriceUsd;
          const billedTotal = plan.annualPriceUsd * 12;
          return (
            <div
              key={plan.id}
              className={cn(
                'flex flex-col rounded-xl border bg-card p-5 transition-colors',
                plan.popular ? 'border-primary/60' : 'border-border'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-foreground">{plan.name}</h3>
                {plan.popular && (
                  <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                    Recommended
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{plan.tagline}</p>

              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="tabular text-[32px] font-semibold tracking-tight text-foreground">
                  ${price}
                </span>
                <span className="text-xs text-muted-foreground">/mo</span>
                {cycle === 'annual' && price > 0 && (
                  <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                    ${billedTotal}/yr
                  </span>
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-secondary/40 p-2.5 font-mono text-[10.5px]">
                <div>
                  <span className="block text-[9.5px] text-muted-foreground">Cloud runs</span>
                  <span className="tabular font-semibold text-foreground">
                    {plan.limits.cloudRunsPerMonth}/mo
                  </span>
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground">Local CLI</span>
                  <span className="tabular font-semibold text-foreground">
                    {formatLimit(plan.limits.cliRunsPerMonth)}
                  </span>
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground">Deep Soak</span>
                  <span className="tabular font-semibold text-foreground">
                    {plan.limits.deepSoakPerMonth}/mo
                  </span>
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground">History</span>
                  <span className="tabular font-semibold text-foreground">
                    {plan.limits.historyDays}d
                  </span>
                </div>
              </div>

              <ul className="mt-4 flex-1 space-y-2 text-[12px] text-muted-foreground">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                    <span className="text-foreground/85">{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => pickPlan(plan.id)}
                className={cn(
                  'mt-5 h-9 w-full cursor-pointer rounded-md text-xs font-medium transition-colors',
                  isCurrent
                    ? 'border border-border bg-secondary text-foreground'
                    : plan.popular
                      ? 'bg-primary text-primary-foreground hover:opacity-90'
                      : 'border border-border bg-background text-foreground hover:bg-secondary'
                )}
              >
                {isCurrent ? 'Active preview' : `Preview ${plan.name}`}
              </button>
            </div>
          );
        })}
      </section>

      {/* Full Quota Comparison Table */}
      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">All quotas &amp; allowances</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-secondary/40 text-muted-foreground">
                <th className="px-5 py-2.5 font-medium">Limit</th>
                {PROBE_PLANS.map((p) => (
                  <th
                    key={p.id}
                    className={cn(
                      'px-4 py-2.5 font-mono text-[11px] font-semibold',
                      selectedTier === p.id ? 'text-primary' : 'text-foreground'
                    )}
                  >
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {QUOTA_MATRIX_ROWS.map((row) => (
                <tr key={row.label} className="hover:bg-secondary/25">
                  <td className="px-5 py-2.5 text-muted-foreground">{row.label}</td>
                  {PROBE_PLANS.map((p) => (
                    <td
                      key={p.id}
                      className="tabular px-4 py-2.5 font-mono text-[11px] text-foreground"
                    >
                      {row.render(p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Complete Enforced Rate Limits & Safety Guards */}
      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">Enforced API &amp; safety limits</h2>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-success" /> Active across all plans
          </span>
        </div>
        <div className="divide-y divide-border/70 text-xs">
          {SYSTEM_RATE_LIMITS.map((row) => (
            <div
              key={row.surface}
              className="grid gap-1 px-5 py-3 sm:grid-cols-[1.2fr_0.9fr_1.4fr] sm:items-center sm:gap-4"
            >
              <span className="font-mono text-[11px] font-medium text-foreground">{row.surface}</span>
              <span className="tabular font-mono text-[11px] text-foreground">{row.limit}</span>
              <span className="text-[11px] text-muted-foreground">{row.guard}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
