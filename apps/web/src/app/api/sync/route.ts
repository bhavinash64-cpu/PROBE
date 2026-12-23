import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { neon } from '@neondatabase/serverless';
import { checkRateLimit } from '@/lib/server/store';

export const runtime = 'nodejs';

const SyncStateSchema = z.object({
  email: z.string().email().max(180),
  syncKey: z.string().min(6).max(128),
  updatedBy: z.enum(['web', 'desktop']).optional().default('web'),
  payload: z.record(z.unknown()),
});

const PairCreateSchema = z.object({
  email: z.string().email().max(180),
  syncKey: z.string().min(6).max(128),
});

interface SyncEntry {
  accountKey: string;
  email: string;
  keyHash: string;
  payload: Record<string, unknown>;
  updatedBy: string;
  updatedAt: string;
}

interface PairEntry {
  code: string;
  email: string;
  syncKey: string;
  expiresAt: number;
}

const g = globalThis as unknown as {
  __probeSyncMem?: Map<string, SyncEntry>;
  __probePairMem?: Map<string, PairEntry>;
  __probeSyncTableReady?: boolean;
};

function getMemSync() {
  if (!g.__probeSyncMem) g.__probeSyncMem = new Map();
  return g.__probeSyncMem;
}
function getMemPairs() {
  if (!g.__probePairMem) g.__probePairMem = new Map();
  return g.__probePairMem;
}

function hashKey(email: string, syncKey: string): string {
  return crypto
    .createHash('sha256')
    .update(`probe-sync:${email.toLowerCase().trim()}:${syncKey.trim()}`)
    .digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/** Recursively strip any sensitive fields (apiKey, secret, token, password) before persisting sync blobs. */
function sanitizePayload(value: unknown, depth = 0): unknown {
  if (depth > 8) return undefined;
  if (Array.isArray(value)) return value.slice(0, 120).map((item) => sanitizePayload(item, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (/(?:apikey|api_key|secret|password|bearertoken|syncKey)/i.test(k)) continue;
      out[k] = sanitizePayload(v, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string') return value.slice(0, 32_000);
  return value;
}

async function ensureSyncTable() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const sql = neon(url);
  if (!g.__probeSyncTableReady) {
    await sql`
      CREATE TABLE IF NOT EXISTS workspace_sync (
        account_key TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        key_hash TEXT NOT NULL,
        payload JSONB NOT NULL,
        updated_by TEXT NOT NULL DEFAULT 'web',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    g.__probeSyncTableReady = true;
  }
  return sql;
}

/**
 * GET /api/sync?email=... (requires x-probe-sync-key header)
 * Fetches strictly the authenticated user's synced Browser <-> Desktop workspace state.
 */
export async function GET(req: NextRequest) {
  const email = (req.nextUrl.searchParams.get('email') ?? '').toLowerCase().trim();
  const syncKey = (req.headers.get('x-probe-sync-key') ?? '').trim();
  if (!email || !syncKey || syncKey.length < 6) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', message: 'Missing email or sync key.' },
      { status: 401 }
    );
  }

  const accountKey = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
  const expectedHash = hashKey(email, syncKey);

  const sql = await ensureSyncTable().catch(() => null);
  if (!sql) {
    const entry = getMemSync().get(accountKey);
    if (!entry) return NextResponse.json({ synced: false, payload: null });
    if (!safeEqual(entry.keyHash, expectedHash)) {
      return NextResponse.json({ error: 'FORBIDDEN', message: 'Sync key does not match this account.' }, { status: 403 });
    }
    return NextResponse.json({
      synced: true,
      payload: entry.payload,
      updatedBy: entry.updatedBy,
      updatedAt: entry.updatedAt,
      storage: 'memory_dev',
    });
  }

  const rows = await sql`
    SELECT key_hash, payload, updated_by, updated_at
    FROM workspace_sync
    WHERE account_key = ${accountKey}
    LIMIT 1
  `;
  const row = rows[0] as { key_hash: string; payload: Record<string, unknown>; updated_by: string; updated_at: string } | undefined;
  if (!row) {
    return NextResponse.json({ synced: false, payload: null, storage: 'neon_postgres' });
  }
  if (!safeEqual(row.key_hash, expectedHash)) {
    return NextResponse.json({ error: 'FORBIDDEN', message: 'Sync key does not match this account.' }, { status: 403 });
  }
  return NextResponse.json({
    synced: true,
    payload: row.payload,
    updatedBy: row.updated_by,
    updatedAt: new Date(row.updated_at).toISOString(),
    storage: 'neon_postgres',
  });
}

/**
 * PUT /api/sync
 * Persists strictly sanitized, per-user workspace state (runs/images already sync via Neon PG).
 */
export async function PUT(req: NextRequest) {
  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!checkRateLimit(`sync:${clientIp}`, 60, 60_000)) {
    return NextResponse.json({ error: 'RATE_LIMITED', message: 'Too many sync updates.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON', message: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = SyncStateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'VALIDATION_ERROR', message: 'Invalid sync payload.' }, { status: 400 });
  }

  const email = parsed.data.email.toLowerCase().trim();
  const keyHash = hashKey(email, parsed.data.syncKey);
  const accountKey = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
  const cleanPayload = sanitizePayload(parsed.data.payload) as Record<string, unknown>;
  const serialized = JSON.stringify(cleanPayload);
  if (serialized.length > 262_144) {
    return NextResponse.json({ error: 'PAYLOAD_TOO_LARGE', message: 'Sync payload exceeds 256 KB.' }, { status: 413 });
  }

  const updatedAt = new Date().toISOString();
  const sql = await ensureSyncTable().catch(() => null);
  if (!sql) {
    const existing = getMemSync().get(accountKey);
    if (existing && !safeEqual(existing.keyHash, keyHash)) {
      return NextResponse.json({ error: 'FORBIDDEN', message: 'Sync key does not match this account.' }, { status: 403 });
    }
    getMemSync().set(accountKey, {
      accountKey,
      email,
      keyHash,
      payload: cleanPayload,
      updatedBy: parsed.data.updatedBy,
      updatedAt,
    });
    return NextResponse.json({ ok: true, updatedAt, storage: 'memory_dev' });
  }

  const existingRows = await sql`
    SELECT key_hash FROM workspace_sync WHERE account_key = ${accountKey} LIMIT 1
  `;
  const existing = existingRows[0] as { key_hash: string } | undefined;
  if (existing && !safeEqual(existing.key_hash, keyHash)) {
    return NextResponse.json({ error: 'FORBIDDEN', message: 'Sync key does not match this account.' }, { status: 403 });
  }

  await sql`
    INSERT INTO workspace_sync (account_key, email, key_hash, payload, updated_by, updated_at)
    VALUES (${accountKey}, ${email}, ${keyHash}, ${serialized}::jsonb, ${parsed.data.updatedBy}, NOW())
    ON CONFLICT (account_key)
    DO UPDATE SET
      payload = ${serialized}::jsonb,
      updated_by = ${parsed.data.updatedBy},
      updated_at = NOW()
  `;

  return NextResponse.json({ ok: true, updatedAt, storage: 'neon_postgres' });
}

/**
 * POST /api/sync
 * Short-lived device link code generator/redeemer so users can pair Chrome & Probe.exe in 1 click.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON', message: 'Invalid JSON body.' }, { status: 400 });
  }

  const b = body as { action?: string; code?: string; email?: string; syncKey?: string };
  const pairs = getMemPairs();
  const now = Date.now();
  for (const [k, v] of pairs.entries()) {
    if (v.expiresAt < now) pairs.delete(k);
  }

  if (b.action === 'create') {
    const parsed = PairCreateSchema.safeParse({ email: b.email, syncKey: b.syncKey });
    if (!parsed.success) {
      return NextResponse.json({ error: 'VALIDATION_ERROR', message: 'Invalid email or sync key.' }, { status: 400 });
    }
    const code = `SYNC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const expiresAt = now + 10 * 60_000;
    pairs.set(code, {
      code,
      email: parsed.data.email.toLowerCase().trim(),
      syncKey: parsed.data.syncKey.trim(),
      expiresAt,
    });
    return NextResponse.json({ code, expiresAt: new Date(expiresAt).toISOString() }, { status: 201 });
  }

  if (b.action === 'redeem' && typeof b.code === 'string') {
    const code = b.code.trim().toUpperCase();
    const entry = pairs.get(code);
    if (!entry || entry.expiresAt < now) {
      return NextResponse.json({ error: 'INVALID_CODE', message: 'Link code expired or not found.' }, { status: 404 });
    }
    pairs.delete(code);
    return NextResponse.json({ ok: true, email: entry.email, syncKey: entry.syncKey });
  }

  return NextResponse.json({ error: 'INVALID_ACTION', message: 'Use action=create or action=redeem.' }, { status: 400 });
}
