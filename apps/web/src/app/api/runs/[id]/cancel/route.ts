import { NextRequest, NextResponse } from 'next/server';
import { cancelCloudRun } from '@/lib/server/live-runner';
import { getTrustedClientIp, isValidResourceId } from '@/lib/server/request-security';
import { checkRateLimit, getRun, updateRunStatus } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`cancel:${clientIp}`, 30, 60_000)) {
    return NextResponse.json({ error: 'RATE_LIMITED', message: 'Too many cancel requests.' }, { status: 429 });
  }

  const { id } = await context.params;
  if (!isValidResourceId(id)) {
    return NextResponse.json({ error: 'INVALID_ID', message: 'Invalid run ID format.' }, { status: 400 });
  }

  const existing = await getRun(id);
  if (!existing) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Run not found.' }, { status: 404 });
  }
  if (existing.status === 'completed' || existing.status === 'cancelled') {
    return NextResponse.json(
      { error: 'INVALID_STATE', message: `Cannot cancel a ${existing.status} run.` },
      { status: 409 }
    );
  }
  cancelCloudRun(id);
  const updated = await updateRunStatus(id, 'cancelled');
  return NextResponse.json({ run: updated });
}
