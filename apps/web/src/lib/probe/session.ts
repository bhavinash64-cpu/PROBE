'use client';

import { useEffect, useState } from 'react';

export interface ProbeOperatorSession {
  name: string;
  email: string;
  mode: 'local' | 'guest';
  signedInAt: string;
}

const SESSION_KEY = 'probe_operator_session_v1';
const PINNED_KEY = 'probe_pinned_sites_v1';

export interface PinnedSite {
  url: string;
  label: string;
  pinnedAt: string;
}

export function loadOperatorSession(): ProbeOperatorSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProbeOperatorSession>;
    if (!parsed.name || !parsed.email) return null;
    return {
      name: parsed.name,
      email: parsed.email,
      mode: parsed.mode === 'guest' ? 'guest' : 'local',
      signedInAt: parsed.signedInAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveOperatorSession(session: ProbeOperatorSession): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  window.dispatchEvent(new Event('probe-session-changed'));
}

export function clearOperatorSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SESSION_KEY);
  window.localStorage.setItem('probe_signed_out_v1', '1');
  try {
    window.sessionStorage.removeItem('probe_locker_unlocked_v1');
    window.dispatchEvent(new Event('probe-vault-changed'));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new Event('probe-session-changed'));
}

export function wasExplicitlySignedOut(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem('probe_signed_out_v1') === '1';
}

export function clearSignedOutFlag(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem('probe_signed_out_v1');
}

export function useOperatorSession(): [ProbeOperatorSession | null, boolean] {
  const [session, setSession] = useState<ProbeOperatorSession | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setSession(loadOperatorSession());
      setReady(true);
    };
    sync();
    window.addEventListener('probe-session-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('probe-session-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return [session, ready];
}

export function usePinnedSites(): {
  pinned: PinnedSite[];
  togglePin: (url: string, label?: string) => void;
  isPinned: (url: string) => boolean;
} {
  const [pinned, setPinned] = useState<PinnedSite[]>([]);

  useEffect(() => {
    const load = () => {
      try {
        const raw = window.localStorage.getItem(PINNED_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PinnedSite[];
          if (Array.isArray(parsed)) setPinned(parsed);
        }
      } catch {
        setPinned([]);
      }
    };
    load();
    window.addEventListener('probe-pinned-changed', load);
    return () => window.removeEventListener('probe-pinned-changed', load);
  }, []);

  const togglePin = (url: string, label?: string) => {
    setPinned((cur) => {
      const exists = cur.some((p) => p.url === url);
      const next = exists
        ? cur.filter((p) => p.url !== url)
        : [
            {
              url,
              label: label || url.replace(/^https?:\/\//i, '').replace(/\/$/, ''),
              pinnedAt: new Date().toISOString(),
            },
            ...cur,
          ].slice(0, 12);
      try {
        window.localStorage.setItem(PINNED_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event('probe-pinned-changed'));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  return {
    pinned,
    togglePin,
    isPinned: (url: string) => pinned.some((p) => p.url === url),
  };
}
