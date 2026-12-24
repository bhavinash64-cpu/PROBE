import dns from 'node:dns/promises';
import { NextRequest, NextResponse } from 'next/server';
import { resolveAndValidateTargetUrl } from '@probe/schemas';
import { dispatchCloudRun } from '@/lib/server/live-runner';
import { getTrustedClientIp, isValidResourceId } from '@/lib/server/request-security';
import { checkRateLimit, createRun, getRun } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`retry:${clientIp}`, 10, 60_000)) {
    return NextResponse.json(
      { error: 'RATE_LIMITED', message: 'Too many retry requests. Try again shortly.' },
      { status: 429 }
    );
  }

  const { id } = await context.params;
  if (!isValidResourceId(id)) {
    return NextResponse.json({ error: 'INVALID_ID', message: 'Invalid run ID format.' }, { status: 400 });
  }

  const existing = await getRun(id);
  if (!existing) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Run not found.' }, { status: 404 });
  }

  const urlCheck = await resolveAndValidateTargetUrl(
    existing.targetUrl,
    existing.executionMode,
    async (host) => {
      const records = await dns.lookup(host, { all: true });
      return records.map((r) => r.address);
    }
  );
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.code, message: urlCheck.message }, { status: 400 });
  }

  const retryRun = await createRun(urlCheck.url, existing.executionMode);
  dispatchCloudRun(retryRun);
  return NextResponse.json({ run: retryRun, retriedFrom: existing.id }, { status: 201 });
}
