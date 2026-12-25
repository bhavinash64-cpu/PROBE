import dns from 'node:dns/promises';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ExecutionModeSchema, resolveAndValidateTargetUrl } from '@probe/schemas';
import { dispatchCloudRun } from '@/lib/server/live-runner';
import { consumeDemoAiQuota, getDemoAiUsage } from '@/lib/server/demo-quota';
import { recordMasterTelemetry } from '@/lib/server/master-telemetry';
import { getTrustedClientIp, readJsonWithLimit } from '@/lib/server/request-security';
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
  maxActions: z.number().int().min(1).max(500).optional(),
  maxPages: z.number().int().min(1).max(60).optional(),
  viewports: z.array(z.enum(['desktop', 'tablet', 'mobile'])).min(1).optional(),
  skipAi: z.boolean().optional(),
  skipSecurity: z.boolean().optional(),
  deepSoak: z.boolean().optional(),
  timeoutMs: z.number().int().min(30_000).max(1_800_000).optional(),
  aiProvider: z.enum(['auto', 'openrouter', 'nvidia', 'groq']).optional(),
  agentRole: z.string().max(64).optional(),
});

export async function POST(req: NextRequest) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`runs:${clientIp}`, 20, 60_000)) {
    return NextResponse.json(
      { error: 'RATE_LIMITED', message: 'Too many scan requests. Try again shortly.' },
      { status: 429 }
    );
  }

  const jsonRes = await readJsonWithLimit(req, 65_536);
  if (!jsonRes.ok) {
    return NextResponse.json({ error: jsonRes.error, message: jsonRes.message }, { status: jsonRes.status });
  }
  const body = jsonRes.data;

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

  // Protect founder's demo AI key: strictly cap non-BYOK AI runs at 5..10 (default 8)
  const hasByokKey = Boolean(req.headers.get('x-probe-byok-key')?.trim());
  let effectiveSkipAi = parsed.data.skipAi ?? false;
  let demoRemaining = (await getDemoAiUsage(clientIp)).remaining;
  if (!effectiveSkipAi && !hasByokKey) {
    const quota = await consumeDemoAiQuota(clientIp);
    demoRemaining = quota.remaining;
    if (!quota.allowed) {
      // Deterministic Playwright scan still runs 100%, just without draining the demo AI key
      effectiveSkipAi = true;
    }
  }

  const run = await createRun(urlCheck.url, parsed.data.executionMode);
  void recordMasterTelemetry({
    eventType: 'ai_call',
    provider: parsed.data.aiProvider ?? 'auto',
    status: effectiveSkipAi ? 'rate_limited' : 'ok',
    detail: `scan:${run.executionMode}:${urlCheck.url}`,
  });
  dispatchCloudRun(run, {
    maxActions: parsed.data.maxActions,
    maxPages: parsed.data.maxPages,
    viewports: parsed.data.viewports,
    skipAi: effectiveSkipAi,
    skipSecurity: parsed.data.skipSecurity ?? false,
    deepSoak: parsed.data.deepSoak ?? false,
    timeoutMs: parsed.data.timeoutMs,
    aiProvider: parsed.data.aiProvider,
    agentRole: parsed.data.agentRole,
  });

  return NextResponse.json(
    {
      run,
      storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
      demoAiRemaining: demoRemaining,
      demoAiExhausted: !hasByokKey && effectiveSkipAi && !(parsed.data.skipAi ?? false),
    },
    {
      status: 201,
      headers: {
        'X-Probe-RateLimit': '20/min',
        'X-Probe-Plan': process.env.PROBE_PLAN_TIER ?? 'free-beta',
        'X-Probe-Demo-AI-Remaining': String(demoRemaining),
      },
    }
  );
}
