import { NextRequest, NextResponse } from 'next/server';
import { getAiPoolStatus } from '@probe/ai';
import { estimateAuditCostUsd } from '@probe/worker';
import { neon } from '@neondatabase/serverless';
import { getMasterSession } from '@/lib/server/master-auth';
import { getMasterTelemetrySnapshot } from '@/lib/server/master-telemetry';
import { getDemoAiLimit } from '@/lib/server/demo-quota';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getMasterSession();
  if (!session) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }

  const snapshot = await getMasterTelemetrySnapshot();
  const pool = getAiPoolStatus();
  const estimatedCostUsd = estimateAuditCostUsd({
    durationMs: snapshot.tokens.computeMs,
    inputTokens: snapshot.tokens.input + snapshot.tokens.reviewAiTokens,
    outputTokens: snapshot.tokens.output,
  });

  return NextResponse.json(
    {
      founder: { email: session.email, expiresAt: session.exp * 1000 },
      snapshot,
      pool,
      limits: {
        demoAiLimitPerDay: getDemoAiLimit(),
        monthlyRunLimit: Number(process.env.PROBE_MONTHLY_RUN_LIMIT ?? '0'),
        quotaEnforced: process.env.PROBE_ENFORCE_QUOTA === '1',
      },
      estimatedCostUsd,
      runtime: {
        nodeEnv: process.env.NODE_ENV ?? 'development',
        workerConfigured: Boolean(process.env.PROBE_WORKER_URL?.trim()),
        windowsExeUrl: process.env.PROBE_WINDOWS_EXE_URL?.trim() || null,
      },
      timestamp: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const session = await getMasterSession();
  if (!session) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { action?: string; bucketId?: string } | null;
  const url = process.env.DATABASE_URL;
  if (!url) {
    return NextResponse.json({ error: 'NO_DATABASE' }, { status: 400 });
  }
  const sql = neon(url);

  if (body?.action === 'reset_quota' && body.bucketId) {
    await sql`DELETE FROM public.demo_ai_quota WHERE bucket_id = ${body.bucketId}`;
    return NextResponse.json({ ok: true });
  }
  if (body?.action === 'reset_all_quotas') {
    await sql`TRUNCATE TABLE public.demo_ai_quota`;
    return NextResponse.json({ ok: true });
  }
  if (body?.action === 'clear_error_logs') {
    await sql`DELETE FROM public.master_telemetry WHERE status <> 'ok' OR event_type IN ('run_error', 'api_error', 'rate_limit')`;
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'UNKNOWN_ACTION' }, { status: 400 });
}
