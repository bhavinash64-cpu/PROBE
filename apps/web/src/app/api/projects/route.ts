import dns from 'node:dns/promises';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveAndValidateTargetUrl } from '@probe/schemas';
import { getTrustedClientIp, readJsonWithLimit } from '@/lib/server/request-security';
import { checkRateLimit, findOrCreateProject, isDbConfigured, listProjects } from '@/lib/server/store';

export const runtime = 'nodejs';

const CreateProjectSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  targetUrl: z.string().min(1).max(512),
});

export async function GET() {
  return NextResponse.json({
    projects: await listProjects(),
    storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
  });
}

export async function POST(req: NextRequest) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`projects:${clientIp}`, 25, 60_000)) {
    return NextResponse.json({ error: 'RATE_LIMITED', message: 'Too many project requests.' }, { status: 429 });
  }

  const jsonRes = await readJsonWithLimit(req, 8_192);
  if (!jsonRes.ok) {
    return NextResponse.json({ error: jsonRes.error, message: jsonRes.message }, { status: jsonRes.status });
  }

  const parsed = CreateProjectSchema.safeParse(jsonRes.data);
  if (!parsed.success) {
    return NextResponse.json({ error: 'VALIDATION_ERROR', issues: parsed.error.issues }, { status: 400 });
  }

  const urlCheck = await resolveAndValidateTargetUrl(
    parsed.data.targetUrl,
    'safe_cloud',
    async (host) => {
      const records = await dns.lookup(host, { all: true });
      return records.map((r) => r.address);
    }
  );
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.code, message: urlCheck.message }, { status: 400 });
  }
  const project = await findOrCreateProject(urlCheck.url, parsed.data.name);
  return NextResponse.json({ project }, { status: 201 });
}
