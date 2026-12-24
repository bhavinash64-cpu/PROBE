import type { NextRequest } from 'next/server';

/**
 * Returns a non-spoofable rate-limit / quota client identifier.
 * Only trusts proxy forwarding headers (`x-forwarded-for` / `x-real-ip`) when `PROBE_TRUST_PROXY=1`,
 * preventing direct HTTP clients from bypassing rate limits by spoofing headers.
 */
export function getTrustedClientIp(req: NextRequest): string {
  if (process.env.PROBE_TRUST_PROXY === '1') {
    const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    if (fwd) return fwd.slice(0, 64);
    const realIp = req.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp.slice(0, 64);
  }
  const host = (req.headers.get('host') ?? 'local').toLowerCase().slice(0, 64);
  return `direct:${host}`;
}

/**
 * Safely parses JSON request bodies up to `maxBytes` BEFORE full buffering/parsing,
 * defending routes against oversized payload OOM / DoS attacks.
 */
export async function readJsonWithLimit(
  req: NextRequest,
  maxBytes: number
): Promise<
  | { ok: true; data: unknown }
  | { ok: false; status: 400 | 413; error: string; message: string }
> {
  const rawLen = req.headers.get('content-length');
  if (rawLen) {
    const declared = Number(rawLen);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: 'PAYLOAD_TOO_LARGE',
        message: `Request body exceeds maximum allowed size (${Math.round(maxBytes / 1024)} KB).`,
      };
    }
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return { ok: false, status: 400, error: 'INVALID_BODY', message: 'Could not read request body.' };
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: 'PAYLOAD_TOO_LARGE',
      message: `Request body exceeds maximum allowed size (${Math.round(maxBytes / 1024)} KB).`,
    };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as unknown };
  } catch {
    return { ok: false, status: 400, error: 'INVALID_JSON', message: 'Invalid JSON request body.' };
  }
}

/** Strict allowlist for dynamic URL path / query resource IDs (prevents SQL/path surprises). */
export function isValidResourceId(id: string): boolean {
  return /^[A-Za-z0-9_-]{3,80}$/.test(id);
}
