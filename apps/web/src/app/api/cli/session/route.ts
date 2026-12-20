import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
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
  return g.__probeCliSessions;
}

export async function POST(req: NextRequest) {
  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!checkRateLimit(`cli_session:${clientIp}`, 30, 60_000)) {
    return NextResponse.json({ error: 'RATE_LIMITED', message: 'Too many pairing requests.' }, { status: 429 });
  }

  let body: { action?: string; code?: string; deviceName?: string; machineName?: string } = {};
  try {
    body = (await req.json()) as { action?: string; code?: string; deviceName?: string; machineName?: string };
  } catch {
    body = {};
  }

  const sessions = getSessions();
  if (body.action === 'approve' && body.code) {
    const code = body.code.toUpperCase().trim();
    const session = sessions.get(code);
    if (!session) {
      return NextResponse.json({ error: 'NOT_FOUND', message: 'Pairing code expired or unknown.' }, { status: 404 });
    }
    session.status = 'paired';
    session.token = `pcli_${crypto.randomBytes(16).toString('hex')}`;
    return NextResponse.json({ session });
  }

  const raw = crypto.randomBytes(2).toString('hex').toUpperCase();
  const code = `PROBE-${raw}`;
  const now = Date.now();
  const resolvedDeviceName = (body.deviceName ?? body.machineName)?.slice(0, 60);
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
  const code = req.nextUrl.searchParams.get('code')?.toUpperCase().trim() ?? '';
  if (!code) {
    return NextResponse.json({ error: 'VALIDATION_ERROR', message: 'Query parameter code is required.' }, { status: 400 });
  }
  const session = getSessions().get(code);
  if (!session) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Pairing code expired or unknown.' }, { status: 404 });
  }
  return NextResponse.json({ session });
}
