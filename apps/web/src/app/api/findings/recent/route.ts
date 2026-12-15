import { NextResponse } from 'next/server';
import { isDbConfigured, listRecentFindings } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET() {
  const findings = await listRecentFindings(12);
  return NextResponse.json({
    findings,
    storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
  });
}
