import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { AuditReportSchema } from '@probe/schemas';
import { getTrustedClientIp, readJsonWithLimit } from '@/lib/server/request-security';
import { checkRateLimit, isDbConfigured, saveArtifacts, saveCompletedReport } from '@/lib/server/store';

export const runtime = 'nodejs';

const ALLOWED_IMAGE_MIME = z.enum(['image/jpeg', 'image/png', 'image/webp']);

const TelemetryScreenshotSchema = z.object({
  id: z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  viewport: z.enum(['desktop', 'tablet', 'mobile']).optional(),
  mimeType: ALLOWED_IMAGE_MIME.default('image/jpeg'),
  base64: z.string().min(1).max(3_500_000),
});

const WrappedTelemetrySchema = z.object({
  report: AuditReportSchema,
  screenshots: z.array(TelemetryScreenshotSchema).max(6).optional(),
});

/**
 * Accepts a sanitized, Zod-validated AuditReport (or { report, screenshots }) from the Probe CLI
 * and persists it into Neon PostgreSQL so the user gets a live report URL + screenshot previews.
 */
export async function POST(req: NextRequest) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`cli:${clientIp}`, 30, 60_000)) {
    return NextResponse.json(
      { error: 'RATE_LIMITED', message: 'Too many telemetry uploads.' },
      { status: 429 }
    );
  }

  const authHeader = req.headers.get('authorization');
  let authenticated = false;
  if (authHeader) {
    if (!/^Bearer\s+pcli_[a-f0-9]{32}$/.test(authHeader.trim())) {
      return NextResponse.json(
        { error: 'UNAUTHORIZED', message: 'Invalid CLI Bearer token.' },
        { status: 401 }
      );
    }
    authenticated = true;
  }

  const jsonRes = await readJsonWithLimit(req, 14_000_000);
  if (!jsonRes.ok) {
    return NextResponse.json({ error: jsonRes.error, message: jsonRes.message }, { status: jsonRes.status });
  }
  const body = jsonRes.data;

  const wrapped = WrappedTelemetrySchema.safeParse(body);
  if (!wrapped.success) {
    const direct = AuditReportSchema.safeParse(body);
    if (!direct.success) {
      return NextResponse.json(
        {
          error: 'INVALID_REPORT',
          message: 'Report failed @probe/schemas validation.',
          issues: direct.error.issues,
        },
        { status: 400 }
      );
    }
    const saved = await saveCompletedReport(direct.data);
    return NextResponse.json(
      {
        run: saved,
        authenticated,
        reportUrl: `/app/reports/${encodeURIComponent(saved.id)}`,
        storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
      },
      { status: 201 }
    );
  }

  const report = wrapped.data.report;
  const screenshots = wrapped.data.screenshots ?? [];

  const saved = await saveCompletedReport(report);

  if (screenshots.length > 0) {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await saveArtifacts(
      saved.id,
      screenshots.map((s) => ({
        id: s.id,
        runId: saved.id,
        artifactType: 'screenshot_webp',
        storageKey: `/api/runs/${encodeURIComponent(saved.id)}/artifacts/${encodeURIComponent(s.id)}`,
        ...(s.viewport ? { viewport: s.viewport } : {}),
        mimeType: s.mimeType,
        contentBase64: s.base64,
        expiresAt,
      }))
    );
  }

  return NextResponse.json(
    {
      run: saved,
      authenticated,
      reportUrl: `/app/reports/${encodeURIComponent(saved.id)}`,
      storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
    },
    { status: 201 }
  );
}
