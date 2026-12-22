import dns from 'node:dns/promises';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ExecutionModeSchema, resolveAndValidateTargetUrl } from '@probe/schemas';
import { dispatchCloudRun } from '@/lib/server/live-runner';
import { checkRateLimit, createRun, isDbConfigured, listAllRuns, purgeExpiredArtifacts } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json({
    runs: await listAllRuns(),
    storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
  });
}

const CreateRunBodySchema = z.object({
  url: z.string().min(1),
  executionMode: ExecutionModeSchema.optional().default('safe_cloud'),
  maxActions: z.number().int().min(1).max(120).optional(),
  maxPages: z.number().int().min(1).max(25).optional(),
  viewports: z.array(z.enum(['desktop', 'tablet', 'mobile'])).min(1).optional(),
  skipAi: z.boolean().optional(),
  skipSecurity: z.boolean().optional(),
  aiProvider: z.enum(['auto', 'openrouter', 'nvidia']).optional(),
  agentRole: z.string().max(64).optional(),
});

export async function POST(req: NextRequest) {
  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!checkRateLimit(`runs:${clientIp}`, 20, 60_000)) {
    return NextResponse.json(
      { error: 'RATE_LIMITED', message: 'Too many scan requests. Try again shortly.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON', message: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = CreateRunBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Missing or invalid url.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const urlCheck = await resolveAndValidateTargetUrl(
    parsed.data.url,
    parsed.data.executionMode,
    async (host) => {
      const records = await dns.lookup(host, { all: true });
      return records.map((r) => r.address);
    }
  );
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.code, message: urlCheck.message }, { status: 400 });
  }

  // Optional soft quota gate for hosted multi-tenant deployments (off by default locally)
  const monthlyLimit = Number(process.env.PROBE_MONTHLY_RUN_LIMIT ?? '0');
  if (process.env.PROBE_ENFORCE_QUOTA === '1' && monthlyLimit > 0) {
    const existing = await listAllRuns();
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recentCloud = existing.filter(
      (r) => r.executionMode === 'safe_cloud' && Date.parse(r.startedAt) >= cutoff
    ).length;
    if (recentCloud >= monthlyLimit) {
      return NextResponse.json(
        {
          error: 'QUOTA_EXCEEDED',
          message: `Monthly cloud limit reached (${recentCloud}/${monthlyLimit}). Upgrade your plan at /app/billing or run Probe CLI locally.`,
        },
        { status: 429 }
      );
    }
  }

  void purgeExpiredArtifacts().catch(() => {});

  const run = await createRun(urlCheck.url, parsed.data.executionMode);
  dispatchCloudRun(run, {
    maxActions: parsed.data.maxActions,
    maxPages: parsed.data.maxPages,
    viewports: parsed.data.viewports,
    skipAi: parsed.data.skipAi,
    skipSecurity: parsed.data.skipSecurity ?? false,
    aiProvider: parsed.data.aiProvider,
    agentRole: parsed.data.agentRole,
  });

  return NextResponse.json(
    { run, storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev' },
    {
      status: 201,
      headers: {
        'X-Probe-RateLimit': '20/min',
        'X-Probe-Plan': process.env.PROBE_PLAN_TIER ?? 'free-beta',
      },
    }
  );
}
