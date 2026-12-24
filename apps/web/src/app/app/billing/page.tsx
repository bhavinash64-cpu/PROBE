'use client';

import React, { useMemo, useState } from 'react';
import { Check, Download, ShieldCheck, Sparkles } from 'lucide-react';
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

function formatLimit(v: number | 'unlimited'): string {
  if (v === 'unlimited') return 'Unlimited';
  return v.toLocaleString('en-US');
}

const QUOTA_MATRIX_ROWS: Array<{
  label: string;
  render: (plan: ProbePlanSpec) => string;
}> = [
  { label: 'Cloud browser runs / mo', render: (p) => formatLimit(p.limits.cloudRunsPerMonth) },
  { label: 'Local CLI & desktop runs / mo', render: (p) => formatLimit(p.limits.cliRunsPerMonth) },
  { label: 'GitHub repo & PR reviews / mo', render: (p) => formatLimit(p.limits.githubReviewsPerMonth) },
  { label: 'Deep multi-viewport passes / mo', render: (p) => formatLimit(p.limits.deepSoakPerMonth) },
  { label: 'AI tokens / mo (NVIDIA / OpenRouter)', render: (p) => `${Math.round(p.limits.aiTokensPerMonth / 1000).toLocaleString('en-US')}k` },
  { label: 'Max pages per scan', render: (p) => `${p.limits.maxPagesPerScan}` },
  { label: 'Max concurrent browsers', render: (p) => `${p.limits.maxConcurrentBrowsers}` },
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
      'metric,recorded',
      `cloud_runs_30d,${usage.cloudRuns30d}`,
      `cli_runs_30d,${usage.cliRuns30d}`,
      `ai_tokens,${usage.totalTokens}`,
      `compute_seconds,${usage.totalComputeSec}`,
      `est_spend_usd,${usage.estimatedCostUsd.toFixed(4)}`,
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
    toast.success(`Previewing ${getPlanSpec(tier).name} plan (Stripe checkout activates at launch)`);
  }

  return (
    <div className="mx-auto max-w-[1060px] space-y-10 px-4 py-8 sm:px-6">
      {/* World-Class Centered Pricing Header */}
      <header className="flex flex-col items-center text-center space-y-4">
        <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] text-foreground">
          Upgrade your plan
        </h1>
        <p className="max-w-lg text-[13.5px] text-muted-foreground">
          Preview tiers during early access. All local CLI &amp; workspace scans run unmetered until public billing launches.
        </p>

        <div className="inline-flex items-center rounded-full border border-border bg-secondary p-1 text-xs">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={cn(
              'h-7 cursor-pointer rounded-full px-4 font-medium transition-all',
              cycle === 'monthly'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={cn(
              'h-7 cursor-pointer rounded-full px-4 font-medium transition-all',
              cycle === 'annual'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Annual <span className="ml-1 font-mono text-[10px] font-semibold text-success">-21%</span>
          </button>
        </div>
      </header>

      {/* Clean Single-Layer 3-Tier Cards (Zero Cluttered Inner Sub-Boxes) */}
      <section className="grid gap-5 md:grid-cols-3">
        {PROBE_PLANS.map((plan) => {
          const isCurrent = selectedTier === plan.id;
          const price = cycle === 'annual' ? plan.annualPriceUsd : plan.monthlyPriceUsd;
          return (
            <div
              key={plan.id}
              className={cn(
                'flex flex-col rounded-2xl border bg-card p-6 transition-all',
                plan.popular
                  ? 'border-primary/65 shadow-lift ring-1 ring-primary/15'
                  : 'border-border shadow-soft'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-semibold text-foreground">{plan.name}</h2>
                {plan.popular && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                    <Sparkles className="size-2.5" /> Recommended
                  </span>
                )}
              </div>
              <p className="mt-1.5 min-h-[36px] text-[13px] leading-snug text-muted-foreground">
                {plan.tagline}
              </p>

              <div className="mt-6 flex items-baseline gap-1.5">
                <span className="tabular text-[40px] font-semibold tracking-tight leading-none text-foreground">
                  ${price}
                </span>
                <span className="text-xs text-muted-foreground">/ month</span>
              </div>
              <p className="mt-1 h-4 font-mono text-[10.5px] text-muted-foreground">
                {cycle === 'annual' && price > 0 ? `Billed $${price * 12} yearly` : price === 0 ? 'Free forever' : 'Billed monthly'}
              </p>

              <button
                type="button"
                onClick={() => pickPlan(plan.id)}
                className={cn(
                  'mt-5 h-10 w-full cursor-pointer rounded-full text-[13px] font-semibold transition-all',
                  isCurrent
                    ? 'border border-border bg-secondary text-foreground'
                    : plan.popular
                      ? 'bg-primary text-primary-foreground shadow-sm hover:opacity-95'
                      : 'bg-foreground text-background hover:opacity-90'
                )}
              >
                {isCurrent ? 'Your current preview' : `Switch to ${plan.name}`}
              </button>

              <ul className="mt-6 flex-1 space-y-2.5 border-t border-border/60 pt-5 text-[13px]">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span className="text-foreground/85 leading-snug">{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      {/* Honest Telemetry Summary Strip (Zero Broken Red "25 / 5" Counters) */}
      <section className="rounded-2xl border border-border bg-card px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold text-foreground">Workspace activity (30 days)</h2>
            <span className="rounded-full bg-success/10 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-success">
              Early access · Unmetered
            </span>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
          >
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>

        <div className="mt-4 grid gap-6 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Cloud scans</p>
            <p className="tabular mt-1 text-2xl font-semibold text-foreground">{usage.cloudRuns30d}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Local &amp; CLI</p>
            <p className="tabular mt-1 text-2xl font-semibold text-foreground">{usage.cliRuns30d}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">AI tokens</p>
            <p className="tabular mt-1 text-2xl font-semibold text-foreground">{usage.totalTokens.toLocaleString('en-US')}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Browser compute</p>
            <p className="tabular mt-1 text-2xl font-semibold text-foreground">{computeMinutes} min</p>
          </div>
        </div>
      </section>

      {/* Clean Plan Comparison Table */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border/70 px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">Compare limits</h2>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-success" /> Rate limits active across all plans
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-secondary/40 text-muted-foreground">
                <th className="px-6 py-3 font-medium">Allowance</th>
                {PROBE_PLANS.map((p) => (
                  <th
                    key={p.id}
                    className={cn(
                      'px-4 py-3 font-mono text-[11px] font-semibold',
                      selectedTier === p.id ? 'text-primary' : 'text-foreground'
                    )}
                  >
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {QUOTA_MATRIX_ROWS.map((row) => (
                <tr key={row.label} className="hover:bg-secondary/20">
                  <td className="px-6 py-3 text-muted-foreground">{row.label}</td>
                  {PROBE_PLANS.map((p) => (
                    <td key={p.id} className="tabular px-4 py-3 font-mono text-[11px] text-foreground">
                      {row.render(p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quiet Safety Guards Footer */}
      <section className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="border-b border-border/70 px-6 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">Enforced API &amp; safety guards</h2>
        </div>
        <div className="divide-y divide-border/60 text-xs">
          {SYSTEM_RATE_LIMITS.map((row) => (
            <div key={row.surface} className="grid gap-1 px-6 py-3 sm:grid-cols-[1.2fr_0.9fr_1.4fr] sm:items-center sm:gap-4">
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
