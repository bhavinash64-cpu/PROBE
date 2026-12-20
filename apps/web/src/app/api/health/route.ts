import { NextResponse } from 'next/server';
import { estimateAuditCostUsd } from '@probe/worker';
import { getUsageSummary, isDbConfigured } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET() {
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
  return NextResponse.json(
    {
      ok: dbStatus !== 'error',
      service: 'probe-web',
      version: '0.1.0',
      database: dbStatus,
      usage,
      estimatedCostUsd,
      ai: {
        nvidiaConfigured: Boolean(process.env.NVIDIA_API_KEY),
        openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY),
        primaryProvider: process.env.NVIDIA_API_KEY
          ? 'nvidia'
          : process.env.OPENROUTER_API_KEY
            ? 'openrouter'
            : 'none',
      },
      timestamp: new Date().toISOString(),
    },
    { status: dbStatus === 'error' ? 503 : 200 }
  );
}
