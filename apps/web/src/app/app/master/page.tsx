'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Flame,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface MasterOverviewResponse {
  founder: { email: string; expiresAt: number };
  snapshot: {
    dbConnected: boolean;
    members: {
      authUsers: number;
      activeSessions: number;
      appUsers: number;
      syncedAccounts: number;
      recentUsers: Array<{ email: string; name: string | null; updatedAt: string; source: string }>;
    };
    runs: { total: number; completed: number; failed: number; running: number; cloud: number; localCli: number };
    projects: number;
    tokens: { input: number; output: number; total: number; computeMs: number; reviewAiTokens: number };
    quotaBuckets: Array<{ bucketId: string; used: number; updatedAt: string }>;
    providerBreakdown: Array<{ provider: string; calls: number; errors: number; tokens: number; avgLatencyMs: number }>;
    recentErrors: Array<{ id: string; source: string; target: string; message: string; timestamp: string }>;
    recentCriticalIssues: Array<{ id: string; title: string; targetUrl: string; createdAt: string }>;
  };
  pool: {
    nvidiaTotalKeys: number;
    nvidiaHealthyKeys: number;
    nvidiaCooldownKeys: number;
    nvidiaActiveRequests: number;
    groqTotalKeys: number;
    groqHealthyKeys: number;
    groqCooldownKeys: number;
    groqActiveRequests: number;
    openRouterTotalKeys: number;
    openRouterHealthyKeys: number;
    openRouterActiveRequests: number;
    overcrowded: boolean;
  };
  limits: {
    demoAiLimitPerDay: number;
    monthlyRunLimit: number;
    quotaEnforced: boolean;
  };
  estimatedCostUsd: number;
  runtime: {
    nodeEnv: string;
    workerConfigured: boolean;
    windowsExeUrl: string | null;
  };
  timestamp: string;
}

export default function MasterDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<MasterOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/master/overview', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/master');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as MasterOverviewResponse;
      setData(json);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load Master Console');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 20_000);
    return () => clearInterval(t);
  }, [load]);

  async function runAction(action: 'reset_quota' | 'reset_all_quotas' | 'clear_error_logs', bucketId?: string) {
    try {
      const res = await fetch('/api/master/overview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, bucketId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      toast.success('Updated master telemetry state');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    }
  }

  async function handleLockOut() {
    await fetch('/api/master/auth', { method: 'DELETE' });
    window.dispatchEvent(new Event('probe-master-changed'));
    toast.success('Locked Founder Master Console');
    router.replace('/app');
  }

  if (loading || !data) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-xs text-muted-foreground">
        <RefreshCw className="mr-2 size-4 animate-spin text-primary" /> Verifying founder master session…
      </div>
    );
  }

  const { snapshot, pool, limits } = data;
  const totalHealthyKeys = pool.nvidiaHealthyKeys + pool.groqHealthyKeys + pool.openRouterHealthyKeys;
  const totalPoolKeys = pool.nvidiaTotalKeys + pool.groqTotalKeys + pool.openRouterTotalKeys;

  return (
    <div className="space-y-6 pb-8">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-strong/75 milky-glass p-5 shadow-soft">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/12 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-primary">
              <Lock className="size-3" /> FOUNDER MASTER CONSOLE
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">{data.founder.email}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Live Platform Telemetry, Members &amp; AI Cost
          </h1>
          <p className="text-xs text-muted-foreground">
            Real-time snapshot from Neon Postgres ({snapshot.dbConnected ? 'Connected' : 'Offline'}) · Auto-refreshes every 20s
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => void load()}
            className="rounded-full gap-1.5"
          >
            <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} /> Refresh
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleLockOut()}
            className="rounded-full gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10"
          >
            <LogOut className="size-3.5" /> Lock Vault
          </Button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border milky-glass p-4 shadow-soft space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Members &amp; Syncs</span>
            <Users className="size-4 text-primary" />
          </div>
          <p className="tabular text-2xl font-semibold tracking-tight text-foreground">
            {snapshot.members.authUsers + snapshot.members.syncedAccounts}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {snapshot.members.authUsers} auth · {snapshot.members.activeSessions} sessions · {snapshot.members.syncedAccounts} synced
          </p>
        </div>

        <div className="rounded-2xl border border-border milky-glass p-4 shadow-soft space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Audits &amp; Errors</span>
            <Activity className="size-4 text-success" />
          </div>
          <p className="tabular text-2xl font-semibold tracking-tight text-foreground">
            {snapshot.runs.total}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {snapshot.runs.completed} ok · {snapshot.runs.failed} failed · {snapshot.projects} sites
          </p>
        </div>

        <div className="rounded-2xl border border-border milky-glass p-4 shadow-soft space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total AI Tokens Used</span>
            <Zap className="size-4 text-warning" />
          </div>
          <p className="tabular text-2xl font-semibold tracking-tight text-foreground">
            {snapshot.tokens.total.toLocaleString()}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">
            est. ${data.estimatedCostUsd.toFixed(4)} · {snapshot.tokens.reviewAiTokens.toLocaleString()} code review
          </p>
        </div>

        <div className="rounded-2xl border border-border milky-glass p-4 shadow-soft space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Active AI Key Pool</span>
            <KeyRound className="size-4 text-primary" />
          </div>
          <p className="tabular text-2xl font-semibold tracking-tight text-foreground">
            {totalHealthyKeys} / {totalPoolKeys}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {pool.nvidiaHealthyKeys} NIM · {pool.groqHealthyKeys} Groq · {pool.openRouterHealthyKeys} OpenRouter
          </p>
        </div>
      </div>

      {/* Multi-Provider AI Usage & Pool Health */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border milky-glass p-5 shadow-soft space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="size-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">AI Provider Usage &amp; Speed Breakdown</h2>
            </div>
            <span className={cn(
              'rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold',
              pool.overcrowded ? 'bg-destructive/15 text-destructive' : 'bg-success/15 text-success'
            )}>
              {pool.overcrowded ? 'OVERCROWDED' : 'POOL HEALTHY'}
            </span>
          </div>

          <div className="divide-y divide-border/70">
            {snapshot.providerBreakdown.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No AI provider calls recorded in master_telemetry yet. Trigger a Code Review or Scan to inspect real latencies &amp; tokens.
              </p>
            ) : (
              snapshot.providerBreakdown.map((p) => (
                <div key={p.provider} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-mono font-semibold uppercase text-foreground">{p.provider}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {p.calls} calls · {p.errors} errors · avg {p.avgLatencyMs}ms
                    </p>
                  </div>
                  <span className="tabular font-mono font-semibold text-foreground">
                    {p.tokens.toLocaleString()} tok
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 border-t border-border/70 pt-3 font-mono text-[11px]">
            <div className="rounded-lg bg-secondary/70 p-2.5">
              <p className="text-muted-foreground">NVIDIA NIM</p>
              <p className="font-semibold text-foreground">{pool.nvidiaHealthyKeys}/{pool.nvidiaTotalKeys} ready ({pool.nvidiaActiveRequests} live)</p>
            </div>
            <div className="rounded-lg bg-secondary/70 p-2.5">
              <p className="text-muted-foreground">Groq 120B</p>
              <p className="font-semibold text-foreground">{pool.groqHealthyKeys}/{pool.groqTotalKeys} ready ({pool.groqActiveRequests} live)</p>
            </div>
            <div className="rounded-lg bg-secondary/70 p-2.5">
              <p className="text-muted-foreground">OpenRouter</p>
              <p className="font-semibold text-foreground">{pool.openRouterHealthyKeys}/{pool.openRouterTotalKeys} ready</p>
            </div>
          </div>
        </div>

        {/* Daily Quota Buckets + Controls */}
        <div className="rounded-2xl border border-border milky-glass p-5 shadow-soft space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="size-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">Daily AI Demo Quotas &amp; Runtime</h2>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void runAction('reset_all_quotas')}
              className="h-7 rounded-full text-[11px] gap-1"
            >
              <RotateCcw className="size-3" /> Reset All Quotas
            </Button>
          </div>

          <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
            <div className="rounded-lg bg-secondary/70 p-2.5">
              <p className="text-muted-foreground">AI Cap / IP</p>
              <p className="font-semibold text-foreground">{limits.demoAiLimitPerDay} / day</p>
            </div>
            <div className="rounded-lg bg-secondary/70 p-2.5">
              <p className="text-muted-foreground">Cloud Cap</p>
              <p className="font-semibold text-foreground">{limits.monthlyRunLimit || 'Off'} / mo</p>
            </div>
            <div className="rounded-lg bg-secondary/70 p-2.5">
              <p className="text-muted-foreground">Cloud Worker</p>
              <p className="font-semibold text-foreground">{data.runtime.workerConfigured ? 'Connected' : 'Pending'}</p>
            </div>
          </div>

          <div className="max-h-[210px] overflow-y-auto divide-y divide-border/70">
            {snapshot.quotaBuckets.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Zero non-BYOK AI demo quota consumed today (`0/{limits.demoAiLimitPerDay}`).
              </p>
            ) : (
              snapshot.quotaBuckets.map((q) => (
                <div key={q.bucketId} className="flex items-center justify-between py-2 text-xs">
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-mono text-[11px] text-foreground">{q.bucketId}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {new Date(q.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={cn(
                      'rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold',
                      q.used >= limits.demoAiLimitPerDay ? 'bg-destructive/15 text-destructive' : 'bg-secondary text-foreground'
                    )}>
                      {q.used}/{limits.demoAiLimitPerDay}
                    </span>
                    <button
                      type="button"
                      onClick={() => void runAction('reset_quota', q.bucketId)}
                      className="text-[11px] text-primary hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Members Directory & Errors Feed */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border milky-glass p-5 shadow-soft space-y-3">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Registered &amp; Synced Members</h2>
          </div>
          <div className="max-h-[260px] overflow-y-auto divide-y divide-border/70">
            {snapshot.members.recentUsers.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No registered members or synced accounts yet (clean launch database).
              </p>
            ) : (
              snapshot.members.recentUsers.map((u, idx) => (
                <div key={`${u.email}-${idx}`} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="min-w-0 pr-3">
                    <p className="truncate font-mono font-medium text-foreground">{u.email}</p>
                    <p className="font-mono text-[10.5px] text-muted-foreground">
                      {u.name ? `${u.name} · ` : ''}{u.source}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                    {new Date(u.updatedAt).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border milky-glass p-5 shadow-soft space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4 text-destructive" />
              <h2 className="text-sm font-semibold text-foreground">Live Errors, Rate Limits &amp; Failed Runs</h2>
            </div>
            {snapshot.recentErrors.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void runAction('clear_error_logs')}
                className="h-7 rounded-full text-[11px] gap-1 text-destructive border-destructive/30"
              >
                <Trash2 className="size-3" /> Clear Logs
              </Button>
            )}
          </div>
          <div className="max-h-[260px] overflow-y-auto divide-y divide-border/70">
            {snapshot.recentErrors.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center text-xs text-muted-foreground gap-1.5">
                <CheckCircle2 className="size-5 text-success" />
                <span>Zero runtime failures or API rate-limit errors recorded.</span>
              </div>
            ) : (
              snapshot.recentErrors.map((err) => (
                <div key={err.id} className="space-y-1 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-destructive">
                      <AlertTriangle className="size-3" /> {err.source}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {new Date(err.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-foreground break-words">{err.message}</p>
                  <p className="truncate font-mono text-[10.5px] text-muted-foreground">{err.target}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Critical Security Findings Across Platform */}
      {snapshot.recentCriticalIssues.length > 0 && (
        <div className="rounded-2xl border border-border milky-glass p-5 shadow-soft space-y-3">
          <div className="flex items-center gap-2">
            <Flame className="size-4 text-warning" />
            <h2 className="text-sm font-semibold text-foreground">Recent Critical Findings Across Workspaces</h2>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {snapshot.recentCriticalIssues.map((ci) => (
              <div key={ci.id} className="rounded-xl border border-border bg-secondary/50 p-3 space-y-1 text-xs">
                <p className="font-medium text-foreground line-clamp-1">{ci.title}</p>
                <p className="truncate font-mono text-[10.5px] text-muted-foreground">{ci.targetUrl}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
