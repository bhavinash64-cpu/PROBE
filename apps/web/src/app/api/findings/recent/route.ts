import { NextRequest, NextResponse } from 'next/server';
import { isDbConfigured, listRecentFindings } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const raw = Number(req.nextUrl.searchParams.get('limit') ?? '12');
  const limit = Number.isFinite(raw) && raw > 0 ? Math.min(100, Math.floor(raw)) : 12;
  const findings = await listRecentFindings(limit);
  return NextResponse.json({
    findings,
    storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
  });
}
