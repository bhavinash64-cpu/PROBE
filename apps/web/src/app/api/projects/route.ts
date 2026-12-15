import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { validateTargetUrl } from '@probe/schemas';
import { findOrCreateProject, isDbConfigured, listProjects } from '@/lib/server/store';

export const runtime = 'nodejs';

const CreateProjectSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  targetUrl: z.string().min(1),
});

export async function GET() {
  return NextResponse.json({
    projects: await listProjects(),
    storage: isDbConfigured() ? 'neon_postgres' : 'memory_dev',
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON', message: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = CreateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'VALIDATION_ERROR', issues: parsed.error.issues }, { status: 400 });
  }
  const urlCheck = validateTargetUrl(parsed.data.targetUrl, 'safe_cloud');
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.code, message: urlCheck.message }, { status: 400 });
  }
  const project = await findOrCreateProject(urlCheck.url, parsed.data.name);
  return NextResponse.json({ project }, { status: 201 });
}
