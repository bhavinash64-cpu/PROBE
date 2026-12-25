import { NextResponse } from 'next/server';
import { getAiPoolStatus, type AiKeyPoolStatus } from '@probe/ai';
import { estimateAuditCostUsd } from '@probe/worker';
import { getUsageSummary, isDbConfigured } from '@/lib/server/store';

export const runtime = 'nodejs';

const HEALTH_CACHE_TTL_MS = 10_000;

interface HealthPayload {
  ok: boolean;
  service: string;
  version: string;
  database: 'connected' | 'not_configured' | 'error';
  usage: Awaited<ReturnType<typeof getUsageSummary>> | null;
  estimatedCostUsd: number;
  ai: {
    nvidiaConfigured: boolean;
    groqConfigured: boolean;
    openRouterConfigured: boolean;
    primaryProvider: 'nvidia' | 'groq' | 'openrouter' | 'none';
    pool: AiKeyPoolStatus;
  };
  cached?: boolean;
  timestamp: string;
}

const g = globalThis as unknown as {
  __probeHealthCache?: { payload: HealthPayload; expiresAt: number };
};

export async function GET() {
  const now = Date.now();
  const pool = getAiPoolStatus();
  if (g.__probeHealthCache && g.__probeHealthCache.expiresAt > now) {
    return NextResponse.json(
      {
        ...g.__probeHealthCache.payload,
        ai: { ...g.__probeHealthCache.payload.ai, pool },
        cached: true,
      },
      { status: g.__probeHealthCache.payload.ok ? 200 : 503 }
    );
  }

  let dbStatus: 'connected' | 'not_configured' | 'error' = 'not_configured';
  let usage: Awaited<ReturnType<typeof getUsageSummary>> | null = null;
  if (isDbConfigured()) {
    try {
      usage = await getUsageSummary();
      dbStatus = 'connected';
    } catch {
      dbStatus = 'error';
    }
  } else {
    usage = await getUsageSummary().catch(() => null);
  }

  const estimatedCostUsd = usage
    ? estimateAuditCostUsd({
        durationMs: usage.totalComputeMs,
        inputTokens: usage.totalInputTokens,
        outputTokens: usage.totalOutputTokens,
      })
    : 0;

  const nvidiaConfigured = pool.nvidiaTotalKeys > 0;
  const groqConfigured = pool.groqTotalKeys > 0;
  const openRouterConfigured = pool.openRouterTotalKeys > 0;

  const payload: HealthPayload = {
    ok: dbStatus !== 'error',
    service: 'probe-web',
    version: '0.1.0',
    database: dbStatus,
    usage,
    estimatedCostUsd,
    ai: {
      nvidiaConfigured,
      groqConfigured,
      openRouterConfigured,
      primaryProvider: nvidiaConfigured
        ? 'nvidia'
        : groqConfigured
          ? 'groq'
          : openRouterConfigured
            ? 'openrouter'
            : 'none',
      pool,
    },
    timestamp: new Date().toISOString(),
  };

  if (dbStatus !== 'error') {
    g.__probeHealthCache = {
      payload,
      expiresAt: now + HEALTH_CACHE_TTL_MS,
    };
  }

  return NextResponse.json(payload, { status: dbStatus === 'error' ? 503 : 200 });
}
