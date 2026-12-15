import { NextRequest, NextResponse } from 'next/server';
import { AuditReportSchema } from '@probe/schemas';
import { checkRateLimit, isDbConfigured, saveCompletedReport } from '@/lib/server/store';

export const runtime = 'nodejs';

/**
 * Accepts a sanitized, Zod-validated AuditReport from the Probe CLI
 * and persists it into Neon PostgreSQL so the user gets a live report URL.
 */
export async function POST(req: NextRequest) {
  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!checkRateLimit(`cli:${clientIp}`, 30, 60_000)) {
    return NextResponse.json(
      { error: 'RATE_LIMITED', message: 'Too many telemetry uploads.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON', message: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = AuditReportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_REPORT', message: 'Report failed @probe/schemas validation.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const saved = await saveCompletedReport(parsed.data);
  return NextResponse.json(
    {
      run: saved,
      reportUrl: `/app/reports/${encodeURIComponent(saved.id)}`,
      storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
    },
    { status: 201 }
  );
}
