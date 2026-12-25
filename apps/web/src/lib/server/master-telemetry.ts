import crypto from 'node:crypto';
import { neon } from '@neondatabase/serverless';

export interface SystemEventInput {
  eventType: 'ai_call' | 'run_error' | 'api_error' | 'rate_limit' | 'code_review';
  provider?: string;
  model?: string;
  status?: 'ok' | 'error' | 'overcrowded' | 'rate_limited';
  tokens?: number;
  latencyMs?: number;
  detail?: string;
}

const g = globalThis as unknown as {
  __probeMasterLogReady?: boolean;
};

async function ensureTelemetryTable() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const sql = neon(url);
  if (!g.__probeMasterLogReady) {
    await sql`
      CREATE TABLE IF NOT EXISTS master_telemetry (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        provider TEXT,
        model TEXT,
        status TEXT NOT NULL DEFAULT 'ok',
        tokens INTEGER NOT NULL DEFAULT 0,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        detail TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    g.__probeMasterLogReady = true;
  }
  return sql;
}

/** Fire-and-forget audit log into Neon PG for secret Founder Master Console visibility. Never stores user secrets. */
export async function recordMasterTelemetry(ev: SystemEventInput): Promise<void> {
  try {
    const sql = await ensureTelemetryTable();
    if (!sql) return;
    const id = `mt_${crypto.randomBytes(6).toString('hex')}`;
    await sql`
      INSERT INTO master_telemetry (id, event_type, provider, model, status, tokens, latency_ms, detail)
      VALUES (
        ${id},
        ${ev.eventType},
        ${ev.provider ?? null},
        ${ev.model ?? null},
        ${ev.status ?? 'ok'},
        ${Math.max(0, Math.round(ev.tokens ?? 0))},
        ${Math.max(0, Math.round(ev.latencyMs ?? 0))},
        ${ev.detail ? ev.detail.slice(0, 320) : null}
      )
    `;
  } catch {
    // Telemetry must never break user-facing API responses
  }
}

export async function getMasterTelemetrySnapshot() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    return {
      dbConnected: false,
      members: { authUsers: 0, activeSessions: 0, appUsers: 0, syncedAccounts: 0, recentUsers: [] as Array<{ email: string; name: string | null; updatedAt: string; source: string }> },
      runs: { total: 0, completed: 0, failed: 0, running: 0, cloud: 0, localCli: 0 },
      projects: 0,
      tokens: { input: 0, output: 0, total: 0, computeMs: 0, reviewAiTokens: 0 },
      quotaBuckets: [] as Array<{ bucketId: string; used: number; updatedAt: string }>,
      providerBreakdown: [] as Array<{ provider: string; calls: number; errors: number; tokens: number; avgLatencyMs: number }>,
      recentErrors: [] as Array<{ id: string; source: string; target: string; message: string; timestamp: string }>,
      recentCriticalIssues: [] as Array<{ id: string; title: string; targetUrl: string; createdAt: string }>,
    };
  }

  const sql = neon(url);
  await ensureTelemetryTable();

  const [
    authCountRows,
    sessionCountRows,
    appUserCountRows,
    syncCountRows,
    projectCountRows,
    runSummaryRows,
    usageSumRows,
    quotaRows,
    providerRows,
    recentErrorEvents,
    failedRuns,
    criticalIssues,
    syncedUsers,
  ] = await Promise.all([
    sql`SELECT count(*)::int AS c FROM neon_auth."user"`.catch(() => [{ c: 0 }]),
    sql`SELECT count(*)::int AS c FROM neon_auth.session WHERE "expiresAt" > NOW()`.catch(() => [{ c: 0 }]),
    sql`SELECT count(*)::int AS c FROM public.users`.catch(() => [{ c: 0 }]),
    sql`SELECT count(*)::int AS c FROM public.workspace_sync`.catch(() => [{ c: 0 }]),
    sql`SELECT count(*)::int AS c FROM public.projects`.catch(() => [{ c: 0 }]),
    sql`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE status = 'completed')::int AS completed,
        count(*) FILTER (WHERE status IN ('failed', 'blocked_bot_protection'))::int AS failed,
        count(*) FILTER (WHERE status IN ('running', 'queued'))::int AS running,
        count(*) FILTER (WHERE execution_mode = 'safe_cloud')::int AS cloud,
        count(*) FILTER (WHERE execution_mode <> 'safe_cloud')::int AS local_cli
      FROM public.runs
    `.catch(() => [{ total: 0, completed: 0, failed: 0, running: 0, cloud: 0, local_cli: 0 }]),
    sql`
      SELECT
        COALESCE(SUM(model_input_tokens), 0)::bigint AS inp,
        COALESCE(SUM(model_output_tokens), 0)::bigint AS outp,
        COALESCE(SUM(compute_usage_ms), 0)::bigint AS comp
      FROM public.usage
    `.catch(() => [{ inp: 0, outp: 0, comp: 0 }]),
    sql`
      SELECT bucket_id, used, updated_at
      FROM public.demo_ai_quota
      ORDER BY updated_at DESC
      LIMIT 25
    `.catch(() => []),
    sql`
      SELECT
        COALESCE(provider, 'unknown') AS provider,
        count(*)::int AS calls,
        count(*) FILTER (WHERE status <> 'ok')::int AS errors,
        COALESCE(SUM(tokens), 0)::bigint AS tokens,
        COALESCE(AVG(NULLIF(latency_ms, 0)), 0)::int AS avg_ms
      FROM public.master_telemetry
      GROUP BY COALESCE(provider, 'unknown')
      ORDER BY calls DESC
    `.catch(() => []),
    sql`
      SELECT id, event_type, COALESCE(provider, 'system') AS provider, status, detail, created_at
      FROM public.master_telemetry
      WHERE status <> 'ok' OR event_type IN ('run_error', 'api_error', 'rate_limit')
      ORDER BY created_at DESC
      LIMIT 25
    `.catch(() => []),
    sql`
      SELECT id, target_url, status, started_at
      FROM public.runs
      WHERE status IN ('failed', 'blocked_bot_protection', 'cancelled')
      ORDER BY started_at DESC
      LIMIT 15
    `.catch(() => []),
    sql`
      SELECT i.id, i.title, r.target_url, i.created_at
      FROM public.issues i
      JOIN public.runs r ON r.id = i.run_id
      WHERE i.severity = 'critical'
      ORDER BY i.created_at DESC
      LIMIT 12
    `.catch(() => []),
    sql`
      SELECT email, updated_by, updated_at
      FROM public.workspace_sync
      ORDER BY updated_at DESC
      LIMIT 20
    `.catch(() => []),
  ]);

  const authMembers = await sql`
    SELECT email, name, "createdAt" AS created_at
    FROM neon_auth."user"
    ORDER BY "createdAt" DESC
    LIMIT 20
  `.catch(() => []);

  const recentUsers: Array<{ email: string; name: string | null; updatedAt: string; source: string }> = [
    ...(authMembers as Array<{ email: string; name: string | null; created_at: string }>).map((u) => ({
      email: u.email,
      name: u.name,
      updatedAt: String(u.created_at),
      source: 'neon_auth',
    })),
    ...(syncedUsers as Array<{ email: string; updated_by: string; updated_at: string }>).map((s) => ({
      email: s.email,
      name: null,
      updatedAt: String(s.updated_at),
      source: `sync:${s.updated_by}`,
    })),
  ];

  const rRow = (runSummaryRows[0] ?? {}) as Record<string, unknown>;
  const uRow = (usageSumRows[0] ?? {}) as Record<string, unknown>;
  const inp = Number(uRow.inp ?? 0);
  const outp = Number(uRow.outp ?? 0);
  const reviewAiTokens = (providerRows as Array<{ tokens: unknown }>).reduce(
    (sum, p) => sum + Number(p.tokens ?? 0),
    0
  );

  const recentErrors: Array<{ id: string; source: string; target: string; message: string; timestamp: string }> = [
    ...(recentErrorEvents as Array<{ id: string; event_type: string; provider: string; status: string; detail: string | null; created_at: string }>).map(
      (e) => ({
        id: e.id,
        source: `${e.provider} · ${e.event_type}`,
        target: e.status,
        message: e.detail ?? e.status,
        timestamp: String(e.created_at),
      })
    ),
    ...(failedRuns as Array<{ id: string; target_url: string; status: string; started_at: string }>).map((r) => ({
      id: r.id,
      source: 'browser_run',
      target: r.target_url,
      message: `Run ended with status: ${r.status}`,
      timestamp: String(r.started_at),
    })),
  ].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, 30);

  return {
    dbConnected: true,
    members: {
      authUsers: Number((authCountRows[0] as { c?: unknown })?.c ?? 0),
      activeSessions: Number((sessionCountRows[0] as { c?: unknown })?.c ?? 0),
      appUsers: Number((appUserCountRows[0] as { c?: unknown })?.c ?? 0),
      syncedAccounts: Number((syncCountRows[0] as { c?: unknown })?.c ?? 0),
      recentUsers: recentUsers.slice(0, 25),
    },
    runs: {
      total: Number(rRow.total ?? 0),
      completed: Number(rRow.completed ?? 0),
      failed: Number(rRow.failed ?? 0),
      running: Number(rRow.running ?? 0),
      cloud: Number(rRow.cloud ?? 0),
      localCli: Number(rRow.local_cli ?? 0),
    },
    projects: Number((projectCountRows[0] as { c?: unknown })?.c ?? 0),
    tokens: {
      input: inp,
      output: outp,
      total: inp + outp + reviewAiTokens,
      computeMs: Number(uRow.comp ?? 0),
      reviewAiTokens,
    },
    quotaBuckets: (quotaRows as Array<{ bucket_id: string; used: number; updated_at: string }>).map((q) => ({
      bucketId: q.bucket_id,
      used: Number(q.used ?? 0),
      updatedAt: String(q.updated_at),
    })),
    providerBreakdown: (
      providerRows as Array<{ provider: string; calls: number; errors: number; tokens: unknown; avg_ms: number }>
    ).map((p) => ({
      provider: p.provider,
      calls: Number(p.calls ?? 0),
      errors: Number(p.errors ?? 0),
      tokens: Number(p.tokens ?? 0),
      avgLatencyMs: Number(p.avg_ms ?? 0),
    })),
    recentErrors,
    recentCriticalIssues: (
      criticalIssues as Array<{ id: string; title: string; target_url: string; created_at: string }>
    ).map((i) => ({
      id: i.id,
      title: i.title,
      targetUrl: i.target_url,
      createdAt: String(i.created_at),
    })),
  };
}
