import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  MASTER_COOKIE_NAME,
  createMasterSessionToken,
  getMasterSession,
  isMasterConfigured,
  verifyMasterCredentials,
} from '@/lib/server/master-auth';
import { getTrustedClientIp, readJsonWithLimit } from '@/lib/server/request-security';
import { checkRateLimit } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getMasterSession();
  return NextResponse.json(
    {
      authenticated: Boolean(session),
      ...(session ? { email: session.email, expiresAt: session.exp * 1000 } : {}),
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}

const LoginSchema = z.object({
  email: z.string().email().max(180).optional().default('founder@probe.dev'),
  passcode: z.string().min(4).max(200),
});

export async function POST(req: NextRequest) {
  const ip = getTrustedClientIp(req);
  if (!checkRateLimit(`master-login:${ip}`, 5, 15 * 60_000)) {
    return NextResponse.json(
      { error: 'RATE_LIMITED', message: 'Too many authentication attempts. Wait 15 minutes.' },
      { status: 429 }
    );
  }

  if (!isMasterConfigured()) {
    return NextResponse.json(
      { error: 'MASTER_NOT_CONFIGURED', message: 'Master console authentication is disabled on this environment.' },
      { status: 503 }
    );
  }

  const bodyRes = await readJsonWithLimit(req, 4096);
  if (!bodyRes.ok) {
    return NextResponse.json({ error: bodyRes.error, message: bodyRes.message }, { status: bodyRes.status });
  }

  const parsed = LoginSchema.safeParse(bodyRes.data);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_CREDENTIALS', message: 'Invalid login payload.' }, { status: 400 });
  }

  const verified = verifyMasterCredentials(parsed.data.email, parsed.data.passcode);
  if (!verified.ok) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'Invalid founder passcode or email.' }, { status: 401 });
  }

  const token = createMasterSessionToken(verified.email);
  const res = NextResponse.json({
    authenticated: true,
    email: verified.email,
  });
  res.cookies.set({
    name: MASTER_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 12 * 60 * 60,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set({
    name: MASTER_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
