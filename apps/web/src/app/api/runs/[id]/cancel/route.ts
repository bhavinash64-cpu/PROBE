import { NextRequest, NextResponse } from 'next/server';
import { cancelCloudRun } from '@/lib/server/live-runner';
import { getRun, updateRunStatus } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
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
