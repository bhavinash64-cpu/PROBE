import { NextRequest, NextResponse } from 'next/server';
import { listProjectRuns } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return NextResponse.json({ projectId: id, runs: await listProjectRuns(id) });
}
