import { NextRequest, NextResponse } from 'next/server';
import { compareAuditReports } from '@probe/scoring';
import { getRun } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const beforeId = req.nextUrl.searchParams.get('before')?.trim() ?? '';
  const afterId = req.nextUrl.searchParams.get('after')?.trim() ?? '';
  if (!beforeId || !afterId) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Provide both before and after run IDs.' },
      { status: 400 }
    );
  }

  const [beforeRun, afterRun] = await Promise.all([getRun(beforeId), getRun(afterId)]);
  if (!beforeRun || !afterRun) {
    return NextResponse.json(
      { error: 'NOT_FOUND', message: 'One or both runs were not found.' },
      { status: 404 }
    );
  }
  if (!beforeRun.report || !afterRun.report) {
    return NextResponse.json(
      { error: 'REPORT_NOT_READY', message: 'Both runs must have completed reports to compare.' },
      { status: 409 }
    );
  }

  const comparison = compareAuditReports(beforeRun.report, afterRun.report);
  return NextResponse.json({ comparison });
}
