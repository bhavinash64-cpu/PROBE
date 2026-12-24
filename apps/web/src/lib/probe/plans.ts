'use client';

import { useEffect, useState } from 'react';
import type { WorkspaceHealth, WorkspaceRun } from './workspace';

export type PlanTier = 'free' | 'pro' | 'team';

export interface ProbePlanSpec {
  id: PlanTier;
  name: string;
  tagline: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  popular?: boolean;
  ctaLabel: string;
  limits: {
    cloudRunsPerMonth: number;
    cliRunsPerMonth: number | 'unlimited';
    githubReviewsPerMonth: number;
    deepSoakPerMonth: number;
    aiTokensPerMonth: number;
    maxPagesPerScan: number;
    maxClicksPerScan: number;
    maxConcurrentBrowsers: number;
    historyDays: number;
    seats: number;
    maxGithubFiles: number;
  };
  features: string[];
}

export const PROBE_PLANS: ProbePlanSpec[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'For indie hackers & pre-launch checks on localhost or public URLs.',
    monthlyPriceUsd: 0,
    annualPriceUsd: 0,
    ctaLabel: 'Current default',
    limits: {
      cloudRunsPerMonth: 5,
      cliRunsPerMonth: 15,
      githubReviewsPerMonth: 10,
      deepSoakPerMonth: 1,
      aiTokensPerMonth: 100_000,
      maxPagesPerScan: 5,
      maxClicksPerScan: 24,
      maxConcurrentBrowsers: 1,
      historyDays: 7,
      seats: 1,
      maxGithubFiles: 100,
    },
    features: [
      '6-Agent colored cursor live swarm',
      'TypeScript AST Code Review & GitHub tarball',
      'Copy Fix Prompt & unified .patch exports',
      'Local-only offline CLI mode (--local-only)',
      'Windows Desktop app (Probe.exe)',
      '7-day report history in Neon PG',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'Built for indie founders & daily shippers launching fast.',
    monthlyPriceUsd: 5,
    annualPriceUsd: 4,
    popular: true,
    ctaLabel: 'Preview Pro limits',
    limits: {
      cloudRunsPerMonth: 100,
      cliRunsPerMonth: 'unlimited',
      githubReviewsPerMonth: 100,
      deepSoakPerMonth: 25,
      aiTokensPerMonth: 1_500_000,
      maxPagesPerScan: 25,
      maxClicksPerScan: 120,
      maxConcurrentBrowsers: 3,
      historyDays: 90,
      seats: 1,
      maxGithubFiles: 400,
    },
    features: [
      'Everything in Free, plus:',
      '100 cloud swarm runs / month & unlimited CLI',
      'Deep multi-viewport passes & leak checks',
      'Full 400-file GitHub tarball & PR diff review',
      'Private reports, source mapping & diff compare',
      '90-day report history & multi-key AI priority',
    ],
  },
  {
    id: 'team',
    name: 'Team',
    tagline: 'Startup team tier—gate every PR before production.',
    monthlyPriceUsd: 10,
    annualPriceUsd: 8,
    ctaLabel: 'Preview Team limits',
    limits: {
      cloudRunsPerMonth: 400,
      cliRunsPerMonth: 'unlimited',
      githubReviewsPerMonth: 500,
      deepSoakPerMonth: 100,
      aiTokensPerMonth: 6_000_000,
      maxPagesPerScan: 25,
      maxClicksPerScan: 120,
      maxConcurrentBrowsers: 6,
      historyDays: 365,
      seats: 3,
      maxGithubFiles: 400,
    },
    features: [
      'Everything in Pro, plus:',
      '3 seats included (+$4/seat/mo)',
      'Shared projects & 1-year team audit history',
      'GitHub Actions PR Quality Gate automation',
      'Up to 6 parallel browser workers',
      'Exportable CSV spend & compliance reports',
    ],
  },
];

export const SYSTEM_RATE_LIMITS: Array<{
  surface: string;
  limit: string;
  guard: string;
}> = [
  { surface: 'POST /api/runs', limit: '20 req / min / IP', guard: 'SSRF + 6to4/NAT64 DNS rebinding + egress firewall' },
  { surface: 'POST /api/cli/telemetry', limit: '30 req / min / IP', guard: 'Zod schema validation & secret redaction' },
  { surface: 'POST /api/code-review (GitHub)', limit: '15 req / min / IP', guard: 'github.com only · 25 MB / 60 MB zip-bomb cap' },
  { surface: 'NVIDIA NIM AI Key Pool', limit: 'Up to 10+ keys balanced', guard: 'Least-loaded routing · 429 cooldown · graceful overcrowded fallback' },
  { surface: 'GitHub Tarball Stream', limit: 'Up to 400 source files', guard: 'Path-traversal, symlink & .env* exclusion' },
  { surface: 'Screenshot Artifact TTL', limit: '30 days auto-purge', guard: 'Purged asynchronously from Neon PostgreSQL' },
];

const PLAN_KEY = 'probe_preview_plan_v1';

export function getPlanSpec(tier: PlanTier): ProbePlanSpec {
  return PROBE_PLANS.find((p) => p.id === tier) ?? PROBE_PLANS[0]!;
}

export function useSelectedPlan(): [PlanTier, (next: PlanTier) => void] {
  const [tier, setTier] = useState<PlanTier>('free');

  useEffect(() => {
    const sync = () => {
      try {
        const raw = window.localStorage.getItem(PLAN_KEY);
        if (raw === 'free' || raw === 'pro' || raw === 'team') setTier(raw);
      } catch {
        // ignore storage errors
      }
    };
    sync();
    window.addEventListener('probe-plan-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('probe-plan-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const updateTier = (next: PlanTier) => {
    setTier(next);
    try {
      window.localStorage.setItem(PLAN_KEY, next);
      window.dispatchEvent(new Event('probe-plan-changed'));
    } catch {
      // ignore storage errors
    }
  };

  return [tier, updateTier];
}

export interface WorkspaceUsageStats {
  cloudRuns30d: number;
  cliRuns30d: number;
  totalRuns30d: number;
  totalTokens: number;
  estimatedCostUsd: number;
  totalComputeSec: number;
  resetDateLabel: string;
  cloudPct: number;
  cliPct: number;
  tokenPct: number;
  highestPct: number;
}

export function computeWorkspaceUsage(
  runs: WorkspaceRun[],
  health: WorkspaceHealth | null,
  plan: ProbePlanSpec
): WorkspaceUsageStats {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = runs.filter((r) => {
    const ts = Date.parse(r.startedAt);
    return Number.isFinite(ts) ? ts >= cutoff : true;
  });

  const cloudRuns30d = recent.filter((r) => r.executionMode === 'safe_cloud').length;
  const cliRuns30d = recent.filter((r) => r.executionMode !== 'safe_cloud').length;
  const totalTokens =
    (health?.usage?.totalInputTokens ?? 0) + (health?.usage?.totalOutputTokens ?? 0);
  const estimatedCostUsd = health?.estimatedCostUsd ?? 0;
  const totalComputeSec = Math.round((health?.usage?.totalComputeMs ?? 0) / 1000);

  const cloudPct = Math.min(100, Math.round((cloudRuns30d / Math.max(1, plan.limits.cloudRunsPerMonth)) * 100));
  const cliPct =
    plan.limits.cliRunsPerMonth === 'unlimited'
      ? Math.min(100, Math.round((cliRuns30d / 100) * 10))
      : Math.min(100, Math.round((cliRuns30d / Math.max(1, plan.limits.cliRunsPerMonth)) * 100));
  const tokenPct = Math.min(100, Math.round((totalTokens / Math.max(1, plan.limits.aiTokensPerMonth)) * 100));

  const nextMonth = new Date();
  nextMonth.setMonth(nextMonth.getMonth() + 1, 1);
  const resetDateLabel = nextMonth.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return {
    cloudRuns30d,
    cliRuns30d,
    totalRuns30d: recent.length,
    totalTokens,
    estimatedCostUsd,
    totalComputeSec,
    resetDateLabel,
    cloudPct,
    cliPct,
    tokenPct,
    highestPct: Math.max(cloudPct, cliPct, tokenPct),
  };
}
