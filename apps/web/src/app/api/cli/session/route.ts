import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getTrustedClientIp, readJsonWithLimit } from '@/lib/server/request-security';
import { checkRateLimit } from '@/lib/server/store';

export const runtime = 'nodejs';

interface PairingSession {
  code: string;
  status: 'pending' | 'paired';
  token?: string;
  deviceName?: string;
  createdAt: number;
  expiresAt: number;
}

const g = globalThis as unknown as { __probeCliSessions?: Map<string, PairingSession> };
function getSessions(): Map<string, PairingSession> {
  if (!g.__probeCliSessions) {
    g.__probeCliSessions = new Map();
  }
  const now = Date.now();
  for (const [k, v] of g.__probeCliSessions.entries()) {
    if (v.expiresAt < now) g.__probeCliSessions.delete(k);
  }
  // Cap active in-memory pairing sessions to prevent heap DoS
  if (g.__probeCliSessions.size > 500) {
    const excess = g.__probeCliSessions.size - 400;
    let removed = 0;
    for (const k of g.__probeCliSessions.keys()) {
      g.__probeCliSessions.delete(k);
      removed += 1;
      if (removed >= excess) break;
    }
  }
  return g.__probeCliSessions;
}

export async function POST(req: NextRequest) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`cli_session:${clientIp}`, 20, 60_000)) {
    return NextResponse.json({ error: 'RATE_LIMITED', message: 'Too many pairing requests.' }, { status: 429 });
  }

  let body: { action?: string; code?: string; deviceName?: string; machineName?: string } = {};
  const jsonRes = await readJsonWithLimit(req, 8_192);
  if (jsonRes.ok && jsonRes.data && typeof jsonRes.data === 'object') {
    body = jsonRes.data as typeof body;
  } else if (!jsonRes.ok && jsonRes.status === 413) {
    return NextResponse.json({ error: jsonRes.error, message: jsonRes.message }, { status: 413 });
  }

  const sessions = getSessions();
  if (body.action === 'approve' && typeof body.code === 'string' && body.code.trim()) {
    const code = body.code.toUpperCase().trim();
    const session = sessions.get(code);
    if (!session) {
      return NextResponse.json({ error: 'NOT_FOUND', message: 'Pairing code expired or unknown.' }, { status: 404 });
    }
    session.status = 'paired';
    session.token = `pcli_${crypto.randomBytes(16).toString('hex')}`;
    return NextResponse.json({ session });
  }

  // 8-hex-char cryptographic entropy (4.29B combinations) prevents code brute force
  const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
  const code = `PROBE-${raw}`;
  const now = Date.now();
  const resolvedDeviceName =
    typeof (body.deviceName ?? body.machineName) === 'string'
      ? (body.deviceName ?? body.machineName)!.slice(0, 60)
      : undefined;
  const session: PairingSession = {
    code,
    status: 'pending',
    ...(resolvedDeviceName ? { deviceName: resolvedDeviceName } : {}),
    createdAt: now,
    expiresAt: now + 15 * 60_000,
  };
  sessions.set(code, session);
  return NextResponse.json({ session }, { status: 201 });
}

export async function GET(req: NextRequest) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`cli_session_get:${clientIp}`, 15, 60_000)) {
    return NextResponse.json({ error: 'RATE_LIMITED', message: 'Too many code lookups.' }, { status: 429 });
  }

  const code = req.nextUrl.searchParams.get('code')?.toUpperCase().trim() ?? '';
  if (!/^PROBE-[A-F0-9]{4,12}$/.test(code)) {
    return NextResponse.json({ error: 'VALIDATION_ERROR', message: 'Provide a valid PROBE pairing code.' }, { status: 400 });
  }
  const session = getSessions().get(code);
  if (!session) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Pairing code expired or unknown.' }, { status: 404 });
  }
  return NextResponse.json({ session });
}
