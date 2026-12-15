import { NextRequest, NextResponse } from 'next/server';
import { createRun, getRun } from '@/lib/server/store';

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
  const retryRun = await createRun(existing.targetUrl, existing.executionMode);
  return NextResponse.json({ run: retryRun, retriedFrom: existing.id }, { status: 201 });
}
