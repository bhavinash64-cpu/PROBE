import { NextRequest, NextResponse } from 'next/server';
import { compareAuditReports } from '@probe/scoring';
import { getTrustedClientIp, isValidResourceId } from '@/lib/server/request-security';
import { checkRateLimit, getRun } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`compare:${clientIp}`, 40, 60_000)) {
    return NextResponse.json({ error: 'RATE_LIMITED', message: 'Too many compare requests.' }, { status: 429 });
  }

  const beforeId = req.nextUrl.searchParams.get('before')?.trim() ?? '';
  const afterId = req.nextUrl.searchParams.get('after')?.trim() ?? '';
  if (!beforeId || !afterId || !isValidResourceId(beforeId) || !isValidResourceId(afterId)) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Provide valid before and after run IDs.' },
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

  const viewports = ['desktop', 'tablet', 'mobile'] as const;
  const screenshotPairs = viewports
    .map((vp) => {
      const bArt = beforeRun.report?.artifacts.find((a) => a.type === 'screenshot_webp' && a.viewport === vp);
      const aArt = afterRun.report?.artifacts.find((a) => a.type === 'screenshot_webp' && a.viewport === vp);
      if (!bArt && !aArt) return null;
      return {
        viewport: vp,
        beforeUrl: bArt ? `/api/runs/${encodeURIComponent(beforeId)}/artifacts/${encodeURIComponent(bArt.id)}` : null,
        afterUrl: aArt ? `/api/runs/${encodeURIComponent(afterId)}/artifacts/${encodeURIComponent(aArt.id)}` : null,
      };
    })
    .filter((pair): pair is NonNullable<typeof pair> => pair !== null);

  return NextResponse.json({ comparison, screenshotPairs });
}
