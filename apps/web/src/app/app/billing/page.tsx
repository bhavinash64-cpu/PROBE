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
} from '@/lib/probe/plans';
import { useWorkspaceHealth, useWorkspaceRuns } from '@/lib/probe/queries';
import { cn } from '@/lib/utils';

function barTone(pct: number): string {
  if (pct >= 90) return 'bg-destructive';
  if (pct >= 70) return 'bg-warning';
  return 'bg-foreground';
}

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

  function exportCsv() {
    const rows = [
      'metric,value,limit',
      `cloud_runs_30d,${usage.cloudRuns30d},${activePlan.limits.cloudRunsPerMonth}`,
      `cli_runs_30d,${usage.cliRuns30d},${activePlan.limits.cliRunsPerMonth}`,
      `ai_tokens,${usage.totalTokens},${activePlan.limits.aiTokensPerMonth}`,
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
    toast.success(`Previewing ${getPlanSpec(tier).name} limits (Stripe launches soon)`);
  }

  return (
    <div className="mx-auto max-w-4xl py-4 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[24px] font-semibold tracking-tight text-foreground">
            Plan &amp; quotas
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Real usage from your workspace. Payments activate at public launch.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={cn(
              'h-7 cursor-pointer rounded-md px-3 font-medium transition-colors',
              cycle === 'monthly' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={cn(
              'h-7 cursor-pointer rounded-md px-3 font-medium transition-colors',
              cycle === 'annual' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Annual <span className="ml-1 font-mono text-[10px] text-success">-21%</span>
          </button>
        </div>
      </div>

      {/* Ultra-Simple Live Usage Strip */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <span className="text-sm font-semibold text-foreground">{activePlan.name} plan</span>
            <span className="tabular font-mono text-xs text-muted-foreground">
              Est. ${usage.estimatedCostUsd.toFixed(2)} · resets {usage.resetDateLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-secondary transition-colors"
          >
            <Download className="size-3" /> CSV
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {[
            {
              label: 'Cloud runs',
              value: `${usage.cloudRuns30d} / ${activePlan.limits.cloudRunsPerMonth}`,
              pct: usage.cloudPct,
            },
            {
              label: 'CLI runs',
              value: `${usage.cliRuns30d} / ${activePlan.limits.cliRunsPerMonth === 'unlimited' ? '∞' : activePlan.limits.cliRunsPerMonth}`,
              pct: usage.cliPct,
            },
            {
              label: 'AI tokens',
              value: `${Math.round(usage.totalTokens / 1000)}k / ${Math.round(activePlan.limits.aiTokensPerMonth / 1000)}k`,
              pct: usage.tokenPct,
            },
          ].map((m) => (
            <div key={m.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{m.label}</span>
                <span className="tabular font-mono text-[11px] font-medium text-foreground">{m.value}</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className={cn('h-full rounded-full transition-all', barTone(m.pct))}
                  style={{ width: `${m.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Clean 3-Tier Cards */}
      <section className="grid gap-4 md:grid-cols-3">
        {PROBE_PLANS.map((plan) => {
          const isCurrent = selectedTier === plan.id;
          const price = cycle === 'annual' ? plan.annualPriceUsd : plan.monthlyPriceUsd;
          return (
            <div
              key={plan.id}
              className={cn(
                'flex flex-col rounded-xl border bg-card p-5',
                plan.popular ? 'border-foreground/50' : 'border-border'
              )}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-semibold text-foreground">{plan.name}</h3>
                {plan.popular && (
                  <span className="rounded-md bg-foreground px-1.5 py-0.5 font-mono text-[10px] font-semibold text-background">
                    Popular
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-baseline gap-1">
                <span className="tabular text-[30px] font-semibold tracking-tight text-foreground">
                  ${price}
                </span>
                <span className="text-xs text-muted-foreground">/mo</span>
              </div>

              <ul className="mt-4 flex-1 space-y-2 text-[12px] text-muted-foreground">
                {plan.features.slice(0, 4).map((feat) => (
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
                  'mt-5 h-8 w-full cursor-pointer rounded-md text-xs font-medium transition-opacity hover:opacity-90',
                  isCurrent
                    ? 'border border-border bg-secondary text-foreground'
                    : plan.popular
                      ? 'bg-foreground text-background'
                      : 'border border-border bg-transparent text-foreground hover:bg-secondary'
                )}
              >
                {isCurrent ? 'Active preview' : `Preview ${plan.name}`}
              </button>
            </div>
          );
        })}
      </section>

      {/* Compact Runtime Limits */}
      <section className="rounded-xl border border-border bg-card divide-y divide-border text-xs">
        <div className="flex items-center justify-between px-4 py-3">
          <span className="font-semibold text-foreground">Runtime limits</span>
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3 text-success" /> Enforced
          </span>
        </div>
        {SYSTEM_RATE_LIMITS.slice(0, 4).map((row) => (
          <div key={row.surface} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <span className="font-mono text-[11px] text-foreground">{row.surface}</span>
            <span className="font-mono text-[11px] text-muted-foreground">{row.limit}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
