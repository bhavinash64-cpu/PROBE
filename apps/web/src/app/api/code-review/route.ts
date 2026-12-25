import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  ARCHIVE_EXT_RE,
  MAX_WEB_UPLOAD_BYTES,
  normalizeGitHubRepoInput,
  parseGitHubUrl,
  reviewCodeSnippet,
  reviewGitHubTarget,
  reviewSourceDirectory,
  reviewUploadedFiles,
} from '@probe/reviewer';
import { consumeDemoAiQuota } from '@/lib/server/demo-quota';
import { recordMasterTelemetry } from '@/lib/server/master-telemetry';
import { getTrustedClientIp, readJsonWithLimit } from '@/lib/server/request-security';
import { checkRateLimit } from '@/lib/server/store';

export const runtime = 'nodejs';

const CodeReviewBodySchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('snippet'),
    filename: z.string().min(1).max(180).default('snippet.tsx'),
    code: z.string().min(1).max(120_000),
    aiReview: z.boolean().optional().default(false),
    deepMode: z.boolean().optional().default(false),
    aiProvider: z.enum(['auto', 'openrouter', 'nvidia', 'groq']).optional().default('auto'),
  }),
  z.object({
    mode: z.literal('files'),
    targetName: z.string().min(1).max(180).default('uploaded-folder'),
    files: z
      .array(
        z.object({
          relPath: z.string().min(1).max(360),
          content: z.string().max(450_000),
        })
      )
      .min(1)
      .max(400),
    totalFilesSeen: z.number().int().min(0).max(50_000).optional(),
    skippedBinaryOrVendorFiles: z.number().int().min(0).max(50_000).optional(),
    skippedSensitiveFiles: z.number().int().min(0).max(50_000).optional(),
    skippedLargeFiles: z.number().int().min(0).max(50_000).optional(),
    truncated: z.boolean().optional(),
    aiReview: z.boolean().optional().default(false),
    deepMode: z.boolean().optional().default(false),
    aiProvider: z.enum(['auto', 'openrouter', 'nvidia', 'groq']).optional().default('auto'),
  }),
  z.object({
    mode: z.literal('directory'),
    dirPath: z.string().min(1).max(512),
    aiReview: z.boolean().optional().default(false),
    deepMode: z.boolean().optional().default(false),
    aiProvider: z.enum(['auto', 'openrouter', 'nvidia', 'groq']).optional().default('auto'),
  }),
  z.object({
    mode: z.literal('github'),
    repoUrl: z.string().min(3).max(512),
    aiReview: z.boolean().optional().default(false),
    deepMode: z.boolean().optional().default(false),
    aiProvider: z.enum(['auto', 'openrouter', 'nvidia', 'groq']).optional().default('auto'),
  }),
]);

export async function POST(req: NextRequest) {
  const jsonRes = await readJsonWithLimit(req, MAX_WEB_UPLOAD_BYTES + 1_048_576);
  if (!jsonRes.ok) {
    return NextResponse.json({ error: jsonRes.error, message: jsonRes.message }, { status: jsonRes.status });
  }
  const body = jsonRes.data;

  const parsed = CodeReviewBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Invalid code review request.', issues: parsed.error.issues },
      { status: 400 }
    );
  }

  // Strictly cap non-BYOK AI code reviews at 5..10 (default 8) to protect demo keys
  const clientIp = getTrustedClientIp(req);
  const byokKey = req.headers.get('x-probe-byok-key')?.trim() || undefined;
  const byokProvider = req.headers.get('x-probe-byok-provider')?.trim().toLowerCase() || '';
  const hasByokKey = Boolean(byokKey);
  if (parsed.data.aiReview && !hasByokKey) {
    const quota = await consumeDemoAiQuota(clientIp);
    if (!quota.allowed) {
      return NextResponse.json(
        {
          error: 'DEMO_AI_LIMIT_REACHED',
          message: `Hosted demo AI cap reached (${quota.used}/${quota.limit}). Add your own API key in Settings → AI engines (20+ providers supported) for unlimited AI reviews.`,
        },
        { status: 429 }
      );
    }
  }

  const byokKeys = byokKey
    ? byokProvider === 'nvidia'
      ? { nvidiaApiKey: byokKey }
      : byokProvider === 'groq'
        ? { groqApiKey: byokKey }
        : { openRouterApiKey: byokKey }
    : {};

  if (parsed.data.mode === 'snippet') {
    if (!checkRateLimit(`cr-snip:${clientIp}`, 30, 60_000)) {
      void recordMasterTelemetry({ eventType: 'rate_limit', provider: 'code-review', status: 'rate_limited', detail: 'Snippet rate limit' });
      return NextResponse.json(
        { error: 'RATE_LIMITED', message: 'Too many snippet review requests. Retry shortly.' },
        { status: 429 }
      );
    }
    const report = await reviewCodeSnippet({
      filename: parsed.data.filename,
      code: parsed.data.code,
      options: {
        aiReview: parsed.data.aiReview,
        deepMode: parsed.data.deepMode,
        aiProvider: parsed.data.aiProvider,
        ...byokKeys,
      },
    });
    void recordMasterTelemetry({
      eventType: 'code_review',
      provider: report.aiProviderUsed ?? 'static',
      status: 'ok',
      tokens: report.aiTokens ?? 0,
      latencyMs: report.durationMs,
      detail: `snippet:${parsed.data.filename}`,
    });
    return NextResponse.json({ report });
  }

  if (parsed.data.mode === 'files') {
    if (!checkRateLimit(`cr-files:${clientIp}`, 20, 60_000)) {
      return NextResponse.json(
        { error: 'RATE_LIMITED', message: 'Too many folder upload reviews. Retry shortly.' },
        { status: 429 }
      );
    }
    let totalBytes = 0;
    for (const f of parsed.data.files) {
      if (ARCHIVE_EXT_RE.test(f.relPath)) {
        return NextResponse.json(
          {
            error: 'ARCHIVE_NOT_ALLOWED',
            message: 'ZIP and archive files are not allowed. Choose the extracted project folder so Probe inspects individual source files.',
          },
          { status: 400 }
        );
      }
      totalBytes += Buffer.byteLength(f.content, 'utf8');
      if (totalBytes > MAX_WEB_UPLOAD_BYTES) {
        return NextResponse.json(
          {
            error: 'UPLOAD_TOO_LARGE',
            message: `Uploaded folder exceeds the ${Math.round(MAX_WEB_UPLOAD_BYTES / 1024 / 1024)} MB cap. Select a smaller folder (e.g. src/ or apps/web/src).`,
          },
          { status: 413 }
        );
      }
    }
    const report = await reviewUploadedFiles({
      targetName: parsed.data.targetName,
      files: parsed.data.files,
      totalFilesSeen: parsed.data.totalFilesSeen,
      skippedBinaryOrVendorFiles: parsed.data.skippedBinaryOrVendorFiles,
      skippedSensitiveFiles: parsed.data.skippedSensitiveFiles,
      skippedLargeFiles: parsed.data.skippedLargeFiles,
      truncated: parsed.data.truncated,
      options: {
        aiReview: parsed.data.aiReview,
        deepMode: parsed.data.deepMode,
        aiProvider: parsed.data.aiProvider,
        ...byokKeys,
      },
    });
    void recordMasterTelemetry({
      eventType: 'code_review',
      provider: report.aiProviderUsed ?? 'static',
      status: 'ok',
      tokens: report.aiTokens ?? 0,
      latencyMs: report.durationMs,
      detail: `files:${parsed.data.targetName} (${report.filesScanned})`,
    });
    return NextResponse.json({ report });
  }

  if (parsed.data.mode === 'github') {
    if (!checkRateLimit(`cr-gh:${clientIp}`, 15, 60_000)) {
      void recordMasterTelemetry({ eventType: 'rate_limit', provider: 'github', status: 'rate_limited', detail: 'GitHub rate limit' });
      return NextResponse.json(
        { error: 'RATE_LIMITED', message: 'Too many GitHub review requests. Retry shortly.' },
        { status: 429 }
      );
    }
    const normalizedRepoUrl = normalizeGitHubRepoInput(parsed.data.repoUrl);
    if (!parseGitHubUrl(normalizedRepoUrl)) {
      return NextResponse.json(
        { error: 'INVALID_GITHUB_URL', message: 'Provide a public https://github.com/owner/repo URL or owner/repo.' },
        { status: 400 }
      );
    }
    try {
      const report = await reviewGitHubTarget({
        repoUrl: normalizedRepoUrl,
        options: {
          aiReview: parsed.data.aiReview,
          deepMode: parsed.data.deepMode,
          aiProvider: parsed.data.aiProvider,
          ...byokKeys,
        },
      });
      void recordMasterTelemetry({
        eventType: 'code_review',
        provider: report.aiProviderUsed ?? 'static',
        status: 'ok',
        tokens: report.aiTokens ?? 0,
        latencyMs: report.durationMs,
        detail: `github:${normalizedRepoUrl}`,
      });
      return NextResponse.json({ report });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub fetch failed.';
      void recordMasterTelemetry({
        eventType: 'api_error',
        provider: 'github',
        status: 'error',
        detail: `${normalizedRepoUrl}: ${msg}`,
      });
      return NextResponse.json(
        { error: 'GITHUB_FETCH_FAILED', message: msg },
        { status: 502 }
      );
    }
  }

  // Directory mode is restricted strictly to local developer hosts (never remote multi-tenant server)
  const hostHeader = (req.headers.get('host') ?? '').toLowerCase();
  const fwdFor = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim().toLowerCase() ?? '';
  const isLocalHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(hostHeader);
  const isProxiedRemote =
    Boolean(fwdFor) && !/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1|localhost)$/.test(fwdFor);
  if (!isLocalHost || isProxiedRemote) {
    return NextResponse.json(
      {
        error: 'LOCAL_ONLY',
        message: 'Directory code review runs locally in Probe Desktop or CLI (`node packages/cli/dist/index.js review .`). Use GitHub Tarball or Snippet mode on hosted web.',
      },
      { status: 403 }
    );
  }

  const rawDir = parsed.data.dirPath.trim();
  const candidates = path.isAbsolute(rawDir)
    ? [path.resolve(rawDir)]
    : [path.resolve(process.cwd(), rawDir), path.resolve(process.cwd(), '../..', rawDir)];

  let resolved: string | null = null;
  for (const cand of candidates) {
    const parsedRoot = path.parse(cand).root;
    const blockedSystemDir =
      cand === parsedRoot || /^\/(?:etc|proc|sys|dev|boot|root)(?:\/|$)/i.test(cand);
    if (blockedSystemDir) {
      return NextResponse.json(
        { error: 'FORBIDDEN_DIRECTORY', message: 'System root directories cannot be scanned.' },
        { status: 403 }
      );
    }
    const stat = await fs.stat(cand).catch(() => null);
    if (stat?.isDirectory()) {
      resolved = cand;
      break;
    }
  }

  if (!resolved) {
    return NextResponse.json(
      { error: 'DIRECTORY_NOT_FOUND', message: `Directory does not exist: ${parsed.data.dirPath}` },
      { status: 404 }
    );
  }

  const report = await reviewSourceDirectory(resolved, {
    aiReview: parsed.data.aiReview,
    deepMode: parsed.data.deepMode,
    aiProvider: parsed.data.aiProvider,
    ...byokKeys,
  });
  return NextResponse.json({ report });
}
