import dns from 'node:dns/promises';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveAndValidateTargetUrl } from '@probe/schemas';
import { getTrustedClientIp, readJsonWithLimit } from '@/lib/server/request-security';
import { checkRateLimit } from '@/lib/server/store';
import { getDemoAiUsage } from '@/lib/server/demo-quota';

export const runtime = 'nodejs';

const FetchModelsBodySchema = z.object({
  providerId: z.string().min(1).max(40),
  baseUrl: z.string().url().max(300),
  apiKey: z.string().max(400).optional().default(''),
  authStyle: z.enum(['bearer', 'anthropic', 'none']).optional().default('bearer'),
});

export async function GET(req: NextRequest) {
  const clientIp = getTrustedClientIp(req);
  const usage = await getDemoAiUsage(clientIp);
  return NextResponse.json({ demoQuota: usage });
}

/**
 * Fetches live model IDs from any user-provided OpenAI-compatible or Anthropic provider.
 * NEVER persists the user's API key on Probe's server or logs.
 */
export async function POST(req: NextRequest) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`ai-models:${clientIp}`, 25, 60_000)) {
    return NextResponse.json(
      { error: 'RATE_LIMITED', message: 'Too many model lookup requests. Try again shortly.' },
      { status: 429 }
    );
  }

  const jsonRes = await readJsonWithLimit(req, 16_384);
  if (!jsonRes.ok) {
    return NextResponse.json({ error: jsonRes.error, message: jsonRes.message }, { status: jsonRes.status });
  }
  const body = jsonRes.data;

  const parsed = FetchModelsBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'VALIDATION_ERROR', message: 'Provide a valid baseUrl and providerId.' },
      { status: 400 }
    );
  }

  const { providerId, baseUrl, apiKey, authStyle } = parsed.data;
  const hostHeader = (req.headers.get('host') ?? '').toLowerCase();
  const isLocalServer = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(hostHeader);
  const allowLocalEndpoint = (providerId === 'ollama' || providerId === 'custom') && isLocalServer;

  const urlCheck = await resolveAndValidateTargetUrl(
    baseUrl,
    allowLocalEndpoint ? 'local_dev' : 'safe_cloud',
    async (host) => {
      const records = await dns.lookup(host, { all: true });
      return records.map((r) => r.address);
    }
  );
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.code, message: urlCheck.message }, { status: 400 });
  }

  const cleanBase = urlCheck.url.replace(/\/+$/, '');
  const modelsUrl = cleanBase.endsWith('/models') ? cleanBase : `${cleanBase}/models`;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (authStyle === 'anthropic' && apiKey.trim()) {
    headers['x-api-key'] = apiKey.trim();
    headers['anthropic-version'] = '2023-06-01';
  } else if (authStyle !== 'none' && apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(modelsUrl, {
      method: 'GET',
      signal: controller.signal,
      headers,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return NextResponse.json(
        {
          error: 'PROVIDER_HTTP_ERROR',
          message: `Provider returned HTTP ${res.status}: ${text.slice(0, 140) || 'check API key and base URL'}`,
        },
        { status: res.status === 401 || res.status === 403 ? 401 : 502 }
      );
    }

    const json = (await res.json()) as {
      data?: Array<{ id?: string; name?: string }>;
      models?: Array<{ id?: string; name?: string }>;
    };
    const rawList = Array.isArray(json.data)
      ? json.data
      : Array.isArray(json.models)
        ? json.models
        : [];
    const ids = Array.from(
      new Set(
        rawList
          .map((m) => (typeof m.id === 'string' ? m.id : typeof m.name === 'string' ? m.name : ''))
          .filter(Boolean)
      )
    )
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 250);

    return NextResponse.json({
      providerId,
      modelsUrl,
      count: ids.length,
      models: ids,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'FETCH_FAILED',
        message: err instanceof Error ? err.message : 'Failed to reach provider /models endpoint.',
      },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
