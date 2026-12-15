import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { reviewCodeSnippet, reviewSourceDirectory } from '@probe/reviewer';

export const runtime = 'nodejs';

const CodeReviewBodySchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('snippet'),
    filename: z.string().min(1).max(180).default('snippet.tsx'),
    code: z.string().min(1).max(120_000),
    aiReview: z.boolean().optional().default(false),
    aiProvider: z.enum(['auto', 'openrouter', 'nvidia']).optional().default('auto'),
  }),
  z.object({
    mode: z.literal('directory'),
    dirPath: z.string().min(1).max(512),
    aiReview: z.boolean().optional().default(false),
    aiProvider: z.enum(['auto', 'openrouter', 'nvidia']).optional().default('auto'),
  }),
]);

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON', message: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = CodeReviewBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Invalid code review request.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  if (parsed.data.mode === 'snippet') {
    const report = await reviewCodeSnippet({
      filename: parsed.data.filename,
      code: parsed.data.code,
      options: {
        aiReview: parsed.data.aiReview,
        aiProvider: parsed.data.aiProvider,
      },
    });
    return NextResponse.json({ report });
  }

  // Directory mode is restricted strictly to local developer hosts (never remote multi-tenant server)
  const hostHeader = (req.headers.get('host') ?? '').toLowerCase();
  const isLocalHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(hostHeader);
  if (!isLocalHost) {
    return NextResponse.json(
      {
        error: 'LOCAL_ONLY',
        message: 'Directory code review runs locally in Probe Desktop or CLI (`npx @probe/cli review .`). Use Snippet mode on hosted web.',
      },
      { status: 403 }
    );
  }

  const resolved = path.resolve(parsed.data.dirPath);
  const stat = await fs.stat(resolved).catch(() => null);
  if (!stat?.isDirectory()) {
    return NextResponse.json(
      { error: 'DIRECTORY_NOT_FOUND', message: `Directory does not exist: ${parsed.data.dirPath}` },
      { status: 404 }
    );
  }

  const report = await reviewSourceDirectory(resolved, {
    aiReview: parsed.data.aiReview,
    aiProvider: parsed.data.aiProvider,
  });
  return NextResponse.json({ report });
}
