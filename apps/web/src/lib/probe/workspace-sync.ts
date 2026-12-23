'use client';

import { useEffect, useState } from 'react';
import { loadOperatorSession, saveOperatorSession } from './session';

const SYNC_KEY_STORAGE = 'probe_sync_key_v1';
const SYNC_META_STORAGE = 'probe_sync_meta_v1';

/** All non-secret localStorage keys kept 100% identical between Chrome & Probe.exe for the same user. */
const SYNCED_KEYS = [
  'probe_pinned_sites_v1',
  'probe-agents-config-v1',
  'probe-automations-v1',
  'probe-fixes-resolved-v1',
  'probe-code-review-history-v1',
  'probe_target_draft_v1',
  'probe_preview_plan_v1',
  'probe-prefs-v1',
] as const;

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: string | null;
  email: string;
  storage: string | null;
  error: string | null;
}

export function getOrCreateSyncKey(): string {
  if (typeof window === 'undefined') return 'local-default-key';
  let key = window.localStorage.getItem(SYNC_KEY_STORAGE);
  if (!key || key.length < 6) {
    // Default deterministic local workspace key per device until user pairs Browser <-> Desktop
    const session = loadOperatorSession();
    const email = (session?.email ?? 'local@probe.dev').toLowerCase().trim();
    key = `probe_${email.replace(/[^a-z0-9]/g, '_')}`;
    try {
      window.localStorage.setItem(SYNC_KEY_STORAGE, key);
    } catch {
      // ignore
    }
  }
  return key;
}

export function setSyncIdentity(email: string, syncKey: string): void {
  if (typeof window === 'undefined') return;
  const cleanEmail = email.toLowerCase().trim();
  const cleanKey = syncKey.trim();
  window.localStorage.setItem(SYNC_KEY_STORAGE, cleanKey);
  const current = loadOperatorSession();
  saveOperatorSession({
    name: current?.name ?? cleanEmail.split('@')[0] ?? 'Operator',
    email: cleanEmail,
    mode: 'local',
    signedInAt: new Date().toISOString(),
  });
  window.dispatchEvent(new Event('probe-sync-identity-changed'));
}

export function collectLocalSyncBlob(): Record<string, unknown> {
  const blob: Record<string, unknown> = {};
  for (const key of SYNCED_KEYS) {
    const raw = window.localStorage.getItem(key);
    if (raw === null) continue;
    try {
      blob[key] = JSON.parse(raw);
    } catch {
      blob[key] = raw;
    }
  }
  return blob;
}

function applyRemoteSyncBlob(payload: Record<string, unknown>): boolean {
  let changed = false;
  for (const key of SYNCED_KEYS) {
    if (!(key in payload)) continue;
    const nextVal = payload[key];
    const nextRaw = typeof nextVal === 'string' ? nextVal : JSON.stringify(nextVal);
    if (window.localStorage.getItem(key) !== nextRaw) {
      window.localStorage.setItem(key, nextRaw);
      changed = true;
    }
  }
  if (changed) {
    window.dispatchEvent(new Event('probe-pinned-changed'));
    window.dispatchEvent(new Event('probe-plan-changed'));
    window.dispatchEvent(new Event('probe-sync-applied'));
    window.dispatchEvent(new Event('storage'));
  }
  return changed;
}

export async function pullWorkspaceSync(): Promise<{ ok: boolean; updatedAt?: string; storage?: string; error?: string }> {
  const session = loadOperatorSession();
  const email = (session?.email ?? 'local@probe.dev').toLowerCase().trim();
  const syncKey = getOrCreateSyncKey();
  try {
    const res = await fetch(`/api/sync?email=${encodeURIComponent(email)}`, {
      method: 'GET',
      headers: { 'x-probe-sync-key': syncKey },
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      return { ok: false, error: err.message ?? `HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      synced?: boolean;
      payload?: Record<string, unknown> | null;
      updatedAt?: string;
      storage?: string;
    };
    if (data.synced && data.payload) {
      applyRemoteSyncBlob(data.payload);
    }
    const ts = data.updatedAt ?? new Date().toISOString();
    try {
      window.localStorage.setItem(SYNC_META_STORAGE, JSON.stringify({ lastSyncedAt: ts, storage: data.storage ?? null }));
    } catch {
      // ignore
    }
    return { ok: true, updatedAt: ts, storage: data.storage };
  } catch {
    return { ok: false, error: 'Offline or sync endpoint unreachable.' };
  }
}

export async function pushWorkspaceSync(): Promise<{ ok: boolean; updatedAt?: string; storage?: string; error?: string }> {
  const session = loadOperatorSession();
  const email = (session?.email ?? 'local@probe.dev').toLowerCase().trim();
  const syncKey = getOrCreateSyncKey();
  const isDesktop = Boolean(
    (window as unknown as { probeDesktop?: { isDesktop?: boolean } }).probeDesktop?.isDesktop
  );
  const payload = collectLocalSyncBlob();
  try {
    const res = await fetch('/api/sync', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        syncKey,
        updatedBy: isDesktop ? 'desktop' : 'web',
        payload,
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      return { ok: false, error: err.message ?? `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { updatedAt?: string; storage?: string };
    const ts = data.updatedAt ?? new Date().toISOString();
    try {
      window.localStorage.setItem(SYNC_META_STORAGE, JSON.stringify({ lastSyncedAt: ts, storage: data.storage ?? null }));
    } catch {
      // ignore
    }
    return { ok: true, updatedAt: ts, storage: data.storage };
  } catch {
    return { ok: false, error: 'Offline or sync endpoint unreachable.' };
  }
}

/**
 * Quiet background hook mounted inside PrecisionShell so Browser and Probe.exe stay 100% synced
 * for the exact same user (runs/screenshots via Neon PG + drafts/pins/agents/automations/fixes via /api/sync).
 */
export function useWorkspaceSyncBridge(): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>({
    state: 'idle',
    lastSyncedAt: null,
    email: 'local@probe.dev',
    storage: null,
    error: null,
  });

  useEffect(() => {
    let active = true;
    const syncOnce = async (pushAfter = false) => {
      const session = loadOperatorSession();
      const email = (session?.email ?? 'local@probe.dev').toLowerCase().trim();
      if (!active) return;
      setStatus((prev) => ({ ...prev, state: 'syncing', email }));
      const pulled = await pullWorkspaceSync();
      if (pushAfter) {
        const pushed = await pushWorkspaceSync();
        if (!active) return;
        setStatus({
          state: pushed.ok ? 'synced' : 'error',
          lastSyncedAt: pushed.updatedAt ?? pulled.updatedAt ?? null,
          email,
          storage: pushed.storage ?? pulled.storage ?? null,
          error: pushed.error ?? null,
        });
        return;
      }
      if (!active) return;
      setStatus({
        state: pulled.ok ? 'synced' : 'error',
        lastSyncedAt: pulled.updatedAt ?? null,
        email,
        storage: pulled.storage ?? null,
        error: pulled.error ?? null,
      });
    };

    void syncOnce(true);

    const onFocus = () => void syncOnce(false);
    const onIdentity = () => void syncOnce(true);
    const onPushNow = () => {
      void pushWorkspaceSync();
    };
    const interval = window.setInterval(() => void syncOnce(false), 20_000);

    window.addEventListener('focus', onFocus);
    window.addEventListener('probe-sync-identity-changed', onIdentity);
    window.addEventListener('probe-pinned-changed', onPushNow);
    window.addEventListener('probe-plan-changed', onPushNow);
    window.addEventListener('probe-local-changed', onPushNow);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('probe-sync-identity-changed', onIdentity);
      window.removeEventListener('probe-pinned-changed', onPushNow);
      window.removeEventListener('probe-plan-changed', onPushNow);
      window.removeEventListener('probe-local-changed', onPushNow);
    };
  }, []);

  return status;
}
