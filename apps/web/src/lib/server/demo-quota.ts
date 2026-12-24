/**
 * Server-side cap on founder-provided demo AI calls (strictly clamped 5..10, default 8).
 * Once exhausted, callers must supply their own BYOK API key (local-only, never stored in DB).
 */
const DEFAULT_DEMO_LIMIT = 8;

export function getDemoAiLimit(): number {
  const raw = Number(process.env.PROBE_DEMO_AI_LIMIT ?? DEFAULT_DEMO_LIMIT);
  if (!Number.isFinite(raw)) return DEFAULT_DEMO_LIMIT;
  return Math.max(5, Math.min(10, Math.floor(raw)));
}

const g = globalThis as unknown as {
  __probeDemoAiCounts?: Map<string, number>;
};

function getMap(): Map<string, number> {
  if (!g.__probeDemoAiCounts) {
    g.__probeDemoAiCounts = new Map();
  }
  return g.__probeDemoAiCounts;
}

export function getDemoAiUsage(bucketKey: string): { used: number; limit: number; remaining: number } {
  const limit = getDemoAiLimit();
  const used = getMap().get(bucketKey) ?? 0;
  return { used, limit, remaining: Math.max(0, limit - used) };
}

export function consumeDemoAiQuota(bucketKey: string): {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
} {
  const limit = getDemoAiLimit();
  const map = getMap();
  const used = map.get(bucketKey) ?? 0;
  if (used >= limit) {
    return { allowed: false, used, limit, remaining: 0 };
  }
  const next = used + 1;
  map.set(bucketKey, next);
  return { allowed: true, used: next, limit, remaining: Math.max(0, limit - next) };
}
