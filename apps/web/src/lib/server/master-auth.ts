import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const MASTER_COOKIE_NAME = 'probe_master_session';
const SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

interface MasterTokenPayload {
  role: 'founder_master';
  email: string;
  iat: number;
  exp: number;
}

function getMasterConfig() {
  const passcode = process.env.PROBE_MASTER_PASSCODE?.trim() ?? '';
  const email = process.env.PROBE_MASTER_EMAIL?.trim().toLowerCase() ?? '';
  const signingKey =
    process.env.PROBE_MASTER_SECRET?.trim() ||
    (passcode ? crypto.createHash('sha256').update(`probe-master-hmac:${passcode}`).digest('hex') : '');
  return { passcode, email, signingKey };
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function isMasterConfigured(): boolean {
  return getMasterConfig().passcode.length >= 10;
}

export function verifyMasterCredentials(inputEmail: string, inputPasscode: string): { ok: boolean; email: string } {
  const cfg = getMasterConfig();
  if (!cfg.passcode) return { ok: false, email: '' };
  const normalizedEmail = inputEmail.trim().toLowerCase();
  if (cfg.email && !safeEqual(normalizedEmail, cfg.email)) {
    return { ok: false, email: '' };
  }
  const passOk = safeEqual(inputPasscode.trim(), cfg.passcode);
  if (!passOk) return { ok: false, email: '' };
  return { ok: true, email: normalizedEmail || cfg.email || 'founder@probe.dev' };
}

export function createMasterSessionToken(email: string): string {
  const { signingKey } = getMasterConfig();
  if (!signingKey) throw new Error('Master auth secret is not configured.');
  const now = Math.floor(Date.now() / 1000);
  const payload: MasterTokenPayload = {
    role: 'founder_master',
    email,
    iat: now,
    exp: now + SESSION_TTL_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', signingKey).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyMasterSessionToken(token: string | undefined): MasterTokenPayload | null {
  if (!token) return null;
  const { signingKey } = getMasterConfig();
  if (!signingKey) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = crypto.createHmac('sha256', signingKey).update(encoded).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as MasterTokenPayload;
    if (payload.role !== 'founder_master') return null;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function getMasterSession(): Promise<MasterTokenPayload | null> {
  try {
    const jar = await cookies();
    const raw = jar.get(MASTER_COOKIE_NAME)?.value;
    return verifyMasterSessionToken(raw);
  } catch {
    return null;
  }
}
