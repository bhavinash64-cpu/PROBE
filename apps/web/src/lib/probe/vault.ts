'use client';

import { useCallback, useEffect, useState } from 'react';

export const VAULT_STORAGE_KEY = 'probe_vault_archive_v1';
export const VAULT_UNLOCKED_SESSION_KEY = 'probe_locker_unlocked_v1';

export interface LockedFolderEntry {
  path: string;
  label: string;
  addedAt: string;
}

export interface VaultStoreState {
  archivedRunIds: string[];
  archivedReviewIds: string[];
  lockedRunIds: string[];
  lockedReviewIds: string[];
  lockedFolders: LockedFolderEntry[];
  pinSalt: string | null;
  pinHash: string | null;
}

const DEFAULT_VAULT_STATE: VaultStoreState = {
  archivedRunIds: [],
  archivedReviewIds: [],
  lockedRunIds: [],
  lockedReviewIds: [],
  lockedFolders: [],
  pinSalt: null,
  pinHash: null,
};

function sanitizeStringList(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function sanitizeFolders(val: unknown): LockedFolderEntry[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: LockedFolderEntry[] = [];
  for (const item of val) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<LockedFolderEntry>;
    if (typeof rec.path !== 'string' || !rec.path.trim()) continue;
    const norm = normalizeFolderPath(rec.path);
    const key = norm.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      path: rec.path.trim(),
      label: typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : basenameOf(rec.path),
      addedAt: typeof rec.addedAt === 'string' ? rec.addedAt : new Date().toISOString(),
    });
  }
  return out;
}

export function normalizeFolderPath(raw: string): string {
  return raw.trim().replace(/\\/g, '/').replace(/\/+$/, '');
}

function basenameOf(raw: string): string {
  const norm = normalizeFolderPath(raw);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) || norm : norm;
}

export function loadVaultState(): VaultStoreState {
  if (typeof window === 'undefined') return DEFAULT_VAULT_STATE;
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return DEFAULT_VAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<VaultStoreState>;
    return {
      archivedRunIds: sanitizeStringList(parsed.archivedRunIds),
      archivedReviewIds: sanitizeStringList(parsed.archivedReviewIds),
      lockedRunIds: sanitizeStringList(parsed.lockedRunIds),
      lockedReviewIds: sanitizeStringList(parsed.lockedReviewIds),
      lockedFolders: sanitizeFolders(parsed.lockedFolders),
      pinSalt: typeof parsed.pinSalt === 'string' ? parsed.pinSalt : null,
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : null,
    };
  } catch {
    return DEFAULT_VAULT_STATE;
  }
}

export function saveVaultState(next: VaultStoreState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('probe-vault-changed'));
    window.dispatchEvent(new Event('probe-local-changed'));
  } catch {
    // ignore storage quota errors
  }
}

export function readVaultUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(VAULT_UNLOCKED_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeVaultUnlocked(unlocked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (unlocked) {
      window.sessionStorage.setItem(VAULT_UNLOCKED_SESSION_KEY, '1');
    } else {
      window.sessionStorage.removeItem(VAULT_UNLOCKED_SESSION_KEY);
    }
    window.dispatchEvent(new Event('probe-vault-changed'));
  } catch {
    // ignore storage errors
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return bytesToHex(arr);
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}`;
}

async function hashPin(pin: string, salt: string): Promise<string> {
  const input = `probe_locker_v1:${salt}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const enc = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', enc);
    return `sha256:${bytesToHex(new Uint8Array(digest))}`;
  }
  // Fallback multi-round FNV-1a mixer only if WebCrypto subtle is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x01000193);
  }
  return `fnv:${(h1 >>> 0).toString(16)}:${(h2 >>> 0).toString(16)}`;
}

function mutateVault(fn: (cur: VaultStoreState) => VaultStoreState): VaultStoreState {
  const next = fn(loadVaultState());
  saveVaultState(next);
  return next;
}

export function archiveRunId(runId: string): void {
  mutateVault((cur) => ({
    ...cur,
    archivedRunIds: cur.archivedRunIds.includes(runId) ? cur.archivedRunIds : [runId, ...cur.archivedRunIds],
    lockedRunIds: cur.lockedRunIds.filter((id) => id !== runId),
  }));
}

export function unarchiveRunId(runId: string): void {
  mutateVault((cur) => ({
    ...cur,
    archivedRunIds: cur.archivedRunIds.filter((id) => id !== runId),
  }));
}

export function archiveReviewId(reviewId: string): void {
  mutateVault((cur) => ({
    ...cur,
    archivedReviewIds: cur.archivedReviewIds.includes(reviewId)
      ? cur.archivedReviewIds
      : [reviewId, ...cur.archivedReviewIds],
    lockedReviewIds: cur.lockedReviewIds.filter((id) => id !== reviewId),
  }));
}

export function unarchiveReviewId(reviewId: string): void {
  mutateVault((cur) => ({
    ...cur,
    archivedReviewIds: cur.archivedReviewIds.filter((id) => id !== reviewId),
  }));
}

export function lockRunId(runId: string): void {
  mutateVault((cur) => ({
    ...cur,
    lockedRunIds: cur.lockedRunIds.includes(runId) ? cur.lockedRunIds : [runId, ...cur.lockedRunIds],
    archivedRunIds: cur.archivedRunIds.filter((id) => id !== runId),
  }));
}

export function unlockRunId(runId: string): void {
  mutateVault((cur) => ({
    ...cur,
    lockedRunIds: cur.lockedRunIds.filter((id) => id !== runId),
  }));
}

export function lockReviewId(reviewId: string): void {
  mutateVault((cur) => ({
    ...cur,
    lockedReviewIds: cur.lockedReviewIds.includes(reviewId)
      ? cur.lockedReviewIds
      : [reviewId, ...cur.lockedReviewIds],
    archivedReviewIds: cur.archivedReviewIds.filter((id) => id !== reviewId),
  }));
}

export function unlockReviewId(reviewId: string): void {
  mutateVault((cur) => ({
    ...cur,
    lockedReviewIds: cur.lockedReviewIds.filter((id) => id !== reviewId),
  }));
}

export function purgeRunFromVault(runId: string): void {
  mutateVault((cur) => ({
    ...cur,
    archivedRunIds: cur.archivedRunIds.filter((id) => id !== runId),
    lockedRunIds: cur.lockedRunIds.filter((id) => id !== runId),
  }));
}

export function purgeReviewFromVault(reviewId: string): void {
  mutateVault((cur) => ({
    ...cur,
    archivedReviewIds: cur.archivedReviewIds.filter((id) => id !== reviewId),
    lockedReviewIds: cur.lockedReviewIds.filter((id) => id !== reviewId),
  }));
}

export function addLockedFolder(folderPath: string, label?: string): void {
  const clean = folderPath.trim();
  if (!clean) return;
  const normKey = normalizeFolderPath(clean).toLowerCase();
  mutateVault((cur) => {
    const filtered = cur.lockedFolders.filter((f) => normalizeFolderPath(f.path).toLowerCase() !== normKey);
    return {
      ...cur,
      lockedFolders: [
        { path: clean, label: label?.trim() || basenameOf(clean), addedAt: new Date().toISOString() },
        ...filtered,
      ],
    };
  });
}

export function removeLockedFolder(folderPath: string): void {
  const normKey = normalizeFolderPath(folderPath).toLowerCase();
  mutateVault((cur) => ({
    ...cur,
    lockedFolders: cur.lockedFolders.filter((f) => normalizeFolderPath(f.path).toLowerCase() !== normKey),
  }));
}

export function matchesLockedFolder(candidatePath: string, folders: LockedFolderEntry[]): LockedFolderEntry | null {
  const normTarget = normalizeFolderPath(candidatePath).toLowerCase();
  if (!normTarget) return null;
  for (const entry of folders) {
    const normEntry = normalizeFolderPath(entry.path).toLowerCase();
    if (!normEntry) continue;
    if (normTarget === normEntry || normTarget.startsWith(`${normEntry}/`)) {
      return entry;
    }
  }
  return null;
}

export async function configureLockerPin(pin: string): Promise<void> {
  const salt = generateSalt();
  const digest = await hashPin(pin.trim(), salt);
  mutateVault((cur) => ({
    ...cur,
    pinSalt: salt,
    pinHash: digest,
  }));
  writeVaultUnlocked(true);
}

export async function verifyLockerPin(pin: string): Promise<boolean> {
  const state = loadVaultState();
  if (!state.pinSalt || !state.pinHash) {
    writeVaultUnlocked(true);
    return true;
  }
  const digest = await hashPin(pin.trim(), state.pinSalt);
  const match = digest === state.pinHash;
  if (match) {
    writeVaultUnlocked(true);
  }
  return match;
}

export function clearLockerPin(): void {
  mutateVault((cur) => ({
    ...cur,
    pinSalt: null,
    pinHash: null,
  }));
  writeVaultUnlocked(false);
}

export function useVaultState() {
  const [state, setState] = useState<VaultStoreState>(DEFAULT_VAULT_STATE);
  const [unlocked, setUnlocked] = useState<boolean>(false);

  const refresh = useCallback(() => {
    setState(loadVaultState());
    setUnlocked(readVaultUnlocked());
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener('probe-vault-changed', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('probe-vault-changed', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [refresh]);

  const hasPin = Boolean(state.pinSalt && state.pinHash);
  const effectiveUnlocked = !hasPin ? unlocked : unlocked;

  return {
    vault: state,
    hasPin,
    isUnlocked: effectiveUnlocked,
    lockedCount: state.lockedRunIds.length + state.lockedReviewIds.length + state.lockedFolders.length,
    archivedCount: state.archivedRunIds.length + state.archivedReviewIds.length,
    lockNow: () => writeVaultUnlocked(false),
    archiveRun: archiveRunId,
    unarchiveRun: unarchiveRunId,
    archiveReview: archiveReviewId,
    unarchiveReview: unarchiveReviewId,
    lockRun: lockRunId,
    unlockRun: unlockRunId,
    lockReview: lockReviewId,
    unlockReview: unlockReviewId,
    addFolder: addLockedFolder,
    removeFolder: removeLockedFolder,
    setPin: configureLockerPin,
    verifyPin: verifyLockerPin,
    clearPin: clearLockerPin,
    purgeRun: purgeRunFromVault,
    purgeReview: purgeReviewFromVault,
  };
}
