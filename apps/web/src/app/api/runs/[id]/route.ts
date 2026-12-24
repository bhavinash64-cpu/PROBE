import { NextRequest, NextResponse } from 'next/server';
import { cancelCloudRun } from '@/lib/server/live-runner';
import { getTrustedClientIp, isValidResourceId } from '@/lib/server/request-security';
import { checkRateLimit, deleteRun, getRun } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidResourceId(id)) {
    return NextResponse.json({ error: 'INVALID_ID', message: 'Invalid run ID format.' }, { status: 400 });
  }
  const run = await getRun(id);
  if (!run) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Run not found.' }, { status: 404 });
  }
  return NextResponse.json({ run });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`run-del:${clientIp}`, 25, 60_000)) {
    return NextResponse.json({ error: 'RATE_LIMITED', message: 'Too many delete requests.' }, { status: 429 });
  }

  const { id } = await context.params;
  if (!isValidResourceId(id)) {
    return NextResponse.json({ error: 'INVALID_ID', message: 'Invalid run ID format.' }, { status: 400 });
  }
  cancelCloudRun(id);
  const deleted = await deleteRun(id);
  if (!deleted) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Run not found.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id });
}
