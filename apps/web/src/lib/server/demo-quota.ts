import { neon } from '@neondatabase/serverless';

/**
 * Distributed server-side cap on founder-provided demo AI calls (clamped 5..10, default 8 per UTC day per client IP).
 * Uses Neon Postgres (`demo_ai_quota`) so limits hold globally across Vercel serverless lambdas,
 * with a clean in-memory fallback for zero-DB local runs.
 */
const DEFAULT_DEMO_LIMIT = 8;

export function getDemoAiLimit(): number {
  const raw = Number(process.env.PROBE_DEMO_AI_LIMIT ?? DEFAULT_DEMO_LIMIT);
  if (!Number.isFinite(raw)) return DEFAULT_DEMO_LIMIT;
  return Math.max(5, Math.min(10, Math.floor(raw)));
}

const g = globalThis as unknown as {
  __probeDemoAiCounts?: Map<string, number>;
  __probeDemoQuotaTableReady?: boolean;
};

function getMemMap(): Map<string, number> {
  if (!g.__probeDemoAiCounts) {
    g.__probeDemoAiCounts = new Map();
  }
  return g.__probeDemoAiCounts;
}

function getBucketId(bucketKey: string): string {
  const day = new Date().toISOString().slice(0, 10);
  return `${day}:${bucketKey.slice(0, 80)}`;
}

async function ensureQuotaTable() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const sql = neon(url);
  if (!g.__probeDemoQuotaTableReady) {
    await sql`
      CREATE TABLE IF NOT EXISTS demo_ai_quota (
        bucket_id TEXT PRIMARY KEY,
        used INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    g.__probeDemoQuotaTableReady = true;
  }
  return sql;
}

export async function getDemoAiUsage(bucketKey: string): Promise<{ used: number; limit: number; remaining: number }> {
  const limit = getDemoAiLimit();
  const id = getBucketId(bucketKey);
  try {
    const sql = await ensureQuotaTable();
    if (sql) {
      const rows = (await sql`SELECT used FROM demo_ai_quota WHERE bucket_id = ${id} LIMIT 1`) as Array<{
        used: number;
      }>;
      const used = Number(rows[0]?.used ?? 0);
      return { used, limit, remaining: Math.max(0, limit - used) };
    }
  } catch {
    // Fall back to in-memory counter if Neon is temporarily unreachable
  }
  const used = getMemMap().get(id) ?? 0;
  return { used, limit, remaining: Math.max(0, limit - used) };
}

export async function consumeDemoAiQuota(bucketKey: string): Promise<{
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
}> {
  const limit = getDemoAiLimit();
  const id = getBucketId(bucketKey);
  try {
    const sql = await ensureQuotaTable();
    if (sql) {
      // Atomic increment only when used < limit; prevents race-condition bypass across concurrent serverless requests
      const rows = (await sql`
        INSERT INTO demo_ai_quota (bucket_id, used, updated_at)
        VALUES (${id}, 1, NOW())
        ON CONFLICT (bucket_id) DO UPDATE
          SET used = demo_ai_quota.used + 1,
              updated_at = NOW()
          WHERE demo_ai_quota.used < ${limit}
        RETURNING used
      `) as Array<{ used: number }>;

      if (rows.length > 0) {
        const used = Number(rows[0]!.used);
        return { allowed: true, used, limit, remaining: Math.max(0, limit - used) };
      }
      return { allowed: false, used: limit, limit, remaining: 0 };
    }
  } catch {
    // Fall back to in-memory counter if Neon is unavailable
  }

  const map = getMemMap();
  const used = map.get(id) ?? 0;
  if (used >= limit) {
    return { allowed: false, used, limit, remaining: 0 };
  }
  const next = used + 1;
  map.set(id, next);
  return { allowed: true, used: next, limit, remaining: Math.max(0, limit - next) };
}
