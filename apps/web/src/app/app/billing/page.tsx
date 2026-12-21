'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  CreditCard,
  Download,
  Gauge,
  HelpCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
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

const FAQS = [
  {
    q: 'Are payments live right now?',
    a: 'Not yet — Probe is currently in free preview while we polish the engine. Selecting Pro or Team previews those exact quota meters locally without charging anything. Stripe checkout activates at public launch.',
  },
  {
    q: 'Does local CLI or offline Windows Desktop usage upload my repo?',
    a: 'Never. Running with --local-only or inside the standalone Windows Desktop Studio keeps code analysis 100% on your machine with zero telemetry uploads.',
  },
  {
    q: 'What happens when I hit a monthly cloud limit?',
    a: 'We never charge surprise overage fees. When cloud runs hit 100%, you can keep running Probe CLI locally, switch to your own NVIDIA/OpenRouter keys, or wait for the monthly reset.',
  },
  {
    q: 'How are GitHub Tarball limits enforced?',
    a: 'Each review pulls a single codeload.github.com archive in memory (capped at 25 MB compressed / 60 MB decompressed / up to 250 source files) so you avoid burning GitHub REST API quotas.',
  },
];

function meterBarColor(pct: number): string {
  if (pct >= 90) return 'bg-destructive';
  if (pct >= 70) return 'bg-warning';
  return 'bg-foreground';
}

export default function BillingPage() {
  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [spendView, setSpendView] = useState<'spend' | 'tokens' | 'runs'>('spend');
  const [selectedTier, setSelectedTier] = useSelectedPlan();
  const { data: runs = [] } = useWorkspaceRuns();
  const { data: health = null } = useWorkspaceHealth();

  const activePlan = getPlanSpec(selectedTier);
  const usage = useMemo(
    () => computeWorkspaceUsage(runs, health, activePlan),
    [runs, health, activePlan]
  );

  function exportUsageCsv() {
    const header = ['metric', 'value', 'plan', 'limit'].join(',');
    const rows = [
      ['cloud_runs_30d', usage.cloudRuns30d, activePlan.name, activePlan.limits.cloudRunsPerMonth].join(','),
      ['cli_runs_30d', usage.cliRuns30d, activePlan.name, activePlan.limits.cliRunsPerMonth].join(','),
      ['ai_tokens_total', usage.totalTokens, activePlan.name, activePlan.limits.aiTokensPerMonth].join(','),
      ['estimated_cost_usd', usage.estimatedCostUsd.toFixed(4), activePlan.name, 'preview'].join(','),
      ['compute_seconds', usage.totalComputeSec, activePlan.name, 'included'].join(','),
    ];
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `probe-usage-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(href);
    toast.success('Exported usage CSV');
  }

  function selectPlan(tier: PlanTier) {
    setSelectedTier(tier);
    toast.success(`Previewing ${getPlanSpec(tier).name} plan quotas locally (no card charged)`);
  }

  return (
    <div className="mx-auto max-w-5xl py-2 space-y-8">
      {/* Header + Billing Cycle Toggle */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Plan, Spending &amp; Quotas
          </p>
          <h2 className="mt-1 text-[26px] font-semibold tracking-tight text-foreground">
            Simple pricing, real usage meters
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Every meter below reads live data from your workspace. Live Stripe checkout opens at public launch.
          </p>
        </div>

        <div className="inline-flex shrink-0 items-center rounded-full border border-border bg-secondary/70 p-1 text-xs">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={cn(
              'h-7 cursor-pointer rounded-full px-3.5 font-medium transition-colors',
              cycle === 'monthly' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={cn(
              'h-7 cursor-pointer rounded-full px-3.5 font-medium transition-colors inline-flex items-center gap-1.5',
              cycle === 'annual' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Annual
            <span className="rounded-full bg-success/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-success">
              -21%
            </span>
          </button>
        </div>
      </div>

      {/* Live Usage & Spending Card (r2 Screenshot 10465 inspired) */}
      <section className="rounded-2xl border border-border/80 bg-card p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                {spendView === 'spend'
                  ? 'Estimated spend (30 days)'
                  : spendView === 'tokens'
                    ? 'AI tokens processed'
                    : 'Total audits (30 days)'}
              </span>
              <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] font-medium text-foreground">
                {activePlan.name} preview
              </span>
            </div>
            <p className="tabular mt-1.5 text-[34px] font-semibold tracking-tight leading-none text-foreground">
              {spendView === 'spend'
                ? `$${usage.estimatedCostUsd.toFixed(2)}`
                : spendView === 'tokens'
                  ? usage.totalTokens.toLocaleString()
                  : usage.totalRuns30d}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {usage.totalRuns30d} run(s) · {usage.totalComputeSec}s compute · resets {usage.resetDateLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full bg-secondary/80 p-0.5 text-xs">
              {(['spend', 'tokens', 'runs'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSpendView(v)}
                  className={cn(
                    'h-7 cursor-pointer rounded-full px-3 font-medium capitalize transition-colors',
                    spendView === v ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {v}
                </button>
              ))}
            </div>
            <Button type="button" variant="outline" onClick={exportUsageCsv} className="h-8 rounded-full text-xs">
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>
        </div>

        {/* Live Quota Meters */}
        <div className="grid gap-5 sm:grid-cols-3">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-foreground">Cloud browser runs</span>
              <span className="tabular font-mono text-[11px] text-muted-foreground">
                {usage.cloudRuns30d} / {activePlan.limits.cloudRunsPerMonth}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={cn('h-full rounded-full transition-all', meterBarColor(usage.cloudPct))}
                style={{ width: `${usage.cloudPct}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {usage.cloudPct >= 100
                ? 'Preview quota reached — switch tier or run local CLI'
                : `${usage.cloudPct}% used this cycle`}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-foreground">Local CLI runs</span>
              <span className="tabular font-mono text-[11px] text-muted-foreground">
                {usage.cliRuns30d} / {activePlan.limits.cliRunsPerMonth === 'unlimited' ? '∞' : activePlan.limits.cliRunsPerMonth}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={cn('h-full rounded-full transition-all', meterBarColor(usage.cliPct))}
                style={{ width: `${usage.cliPct}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {activePlan.limits.cliRunsPerMonth === 'unlimited'
                ? 'Unlimited localhost runs included'
                : `${usage.cliPct}% used this cycle`}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-foreground">AI vision &amp; code tokens</span>
              <span className="tabular font-mono text-[11px] text-muted-foreground">
                {usage.totalTokens.toLocaleString()} / {(activePlan.limits.aiTokensPerMonth / 1000).toLocaleString()}k
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={cn('h-full rounded-full transition-all', meterBarColor(usage.tokenPct))}
                style={{ width: `${usage.tokenPct}%` }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">NVIDIA NIM &amp; OpenRouter combined</p>
          </div>
        </div>

        {/* Provider / Mode Breakdown Rows */}
        <div className="divide-y divide-border/70 border-t border-border/70 pt-2 text-[13px]">
          <div className="flex items-center justify-between py-2.5">
            <span className="flex items-center gap-2 text-foreground">
              <span className="size-2 rounded-full bg-[#4E5BFF]" />
              Cloud Swarm (Playwright)
            </span>
            <span className="tabular font-mono text-xs text-muted-foreground">
              {usage.cloudRuns30d} runs
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="flex items-center gap-2 text-foreground">
              <span className="size-2 rounded-full bg-[#84CC16]" />
              NVIDIA NIM Vision / Code
            </span>
            <span className="tabular font-mono text-xs text-muted-foreground">
              {health?.ai.nvidiaConfigured ? 'Ready' : 'Not set'}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="flex items-center gap-2 text-foreground">
              <span className="size-2 rounded-full bg-[#06B6D4]" />
              OpenRouter Fallback
            </span>
            <span className="tabular font-mono text-xs text-muted-foreground">
              {health?.ai.openRouterConfigured ? 'Ready' : 'Not set'}
            </span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="flex items-center gap-2 text-foreground">
              <span className="size-2 rounded-full bg-muted-foreground" />
              Local CLI &amp; Offline Desktop
            </span>
            <span className="tabular font-mono text-xs text-muted-foreground">
              {usage.cliRuns30d} uploaded · $0.00 infra
            </span>
          </div>
        </div>
      </section>

      {/* 3-Tier Plan Comparison */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-[16px] font-semibold tracking-tight text-foreground">
            Compare plans
          </h3>
          <span className="text-[11px] text-muted-foreground">
            Click any plan to preview its exact quota meters above
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {PROBE_PLANS.map((plan) => {
            const isCurrent = selectedTier === plan.id;
            const price = cycle === 'annual' ? plan.annualPriceUsd : plan.monthlyPriceUsd;
            return (
              <div
                key={plan.id}
                className={cn(
                  'flex flex-col rounded-2xl border bg-card p-6 transition-colors',
                  plan.popular ? 'border-foreground/40 shadow-lift' : 'border-border/80'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[16px] font-semibold text-foreground">{plan.name}</h4>
                  {plan.popular && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-foreground px-2 py-0.5 text-[10px] font-semibold text-background">
                      <Sparkles className="size-2.5" /> Popular
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground min-h-[34px]">{plan.tagline}</p>

                <div className="mt-4 flex items-baseline gap-1">
                  <span className="tabular text-[34px] font-semibold tracking-tight text-foreground">
                    ${price}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    / month{cycle === 'annual' && price > 0 ? ' billed annually' : ''}
                  </span>
                </div>

                <ul className="mt-5 flex-1 space-y-2.5 text-[12.5px] text-foreground/90">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 pt-4 border-t border-border/70">
                  <button
                    type="button"
                    onClick={() => selectPlan(plan.id)}
                    className={cn(
                      'flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-opacity hover:opacity-90',
                      isCurrent
                        ? 'border border-border bg-secondary text-foreground'
                        : plan.popular
                          ? 'bg-foreground text-background'
                          : 'border border-border bg-background text-foreground hover:bg-secondary'
                    )}
                  >
                    <CreditCard className="size-3.5" />
                    {isCurrent ? 'Active preview' : plan.ctaLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Hard System Rate Limits & Safety Envelope */}
      <section className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/70 px-6 py-4">
          <div className="flex items-center gap-2">
            <Gauge className="size-4 text-primary" />
            <h3 className="text-[15px] font-semibold text-foreground">API Rate Limits &amp; Safety Envelope</h3>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-success" /> Enforced in runtime
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="border-b border-border/70 bg-background/60 text-[11px] font-medium text-muted-foreground">
              <tr>
                <th className="px-6 py-2.5">Surface</th>
                <th className="px-6 py-2.5">Limit</th>
                <th className="px-6 py-2.5">Security Guard</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {SYSTEM_RATE_LIMITS.map((row) => (
                <tr key={row.surface}>
                  <td className="px-6 py-3 font-mono text-[11.5px] font-medium text-foreground whitespace-nowrap">
                    {row.surface}
                  </td>
                  <td className="px-6 py-3 font-mono text-[11.5px] text-primary whitespace-nowrap">
                    {row.limit}
                  </td>
                  <td className="px-6 py-3 text-muted-foreground">{row.guard}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Concise FAQ */}
      <section className="grid gap-4 sm:grid-cols-2">
        {FAQS.map((item) => (
          <div key={item.q} className="rounded-xl border border-border/70 bg-card p-5 space-y-1.5">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
              <HelpCircle className="size-3.5 shrink-0 text-muted-foreground" />
              {item.q}
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">{item.a}</p>
          </div>
        ))}
      </section>

      <p className="text-center text-[11px] text-muted-foreground pb-4">
        Need custom agency limits or self-hosted Cloud Run deployment?{' '}
        <Link href="/app/cli" className="font-medium text-foreground hover:text-primary underline-offset-4 hover:underline">
          Check CLI &amp; CI Setup →
        </Link>
      </p>
    </div>
  );
}
