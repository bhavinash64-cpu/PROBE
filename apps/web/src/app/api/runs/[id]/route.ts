import { NextRequest, NextResponse } from 'next/server';
import { cancelCloudRun } from '@/lib/server/live-runner';
import { deleteRun, getRun } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const run = await getRun(id);
  if (!run) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Run not found.' }, { status: 404 });
  }
  return NextResponse.json({ run });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  cancelCloudRun(id);
  const deleted = await deleteRun(id);
  if (!deleted) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Run not found.' }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id });
}
