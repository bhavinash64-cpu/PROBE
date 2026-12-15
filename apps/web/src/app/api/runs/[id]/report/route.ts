import { NextRequest, NextResponse } from 'next/server';
import { getRun } from '@/lib/server/store';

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
  if (!run.report) {
    return NextResponse.json(
      { error: 'REPORT_NOT_READY', status: run.status, message: 'Report is not ready yet.' },
      { status: 202 }
    );
  }
  return NextResponse.json({ report: run.report });
}
