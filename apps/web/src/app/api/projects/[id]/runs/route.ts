import { NextRequest, NextResponse } from 'next/server';
import { isValidResourceId } from '@/lib/server/request-security';
import { listProjectRuns } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidResourceId(id)) {
    return NextResponse.json({ error: 'INVALID_ID', message: 'Invalid project ID format.' }, { status: 400 });
  }
  return NextResponse.json({ projectId: id, runs: await listProjectRuns(id) });
}
