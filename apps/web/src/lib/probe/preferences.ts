import { useCallback, useSyncExternalStore } from 'react';
import type { Device, ScanDepth } from './types';

export interface Preferences {
  defaultDevices: Device[];
  defaultDepth: ScanDepth;
  aiSuggestions: boolean;
  preferredAiProvider: 'auto' | 'openrouter' | 'nvidia';
  notifyOnComplete: boolean;
  storeScreenshots: boolean;
  redactSecrets: boolean;
  strictSafeMode: boolean;
  usageAnalytics: boolean;
  retentionDays: string;
  liveBugToasts: boolean;
  autoExpandRoast: boolean;
  includeUnifiedDiffs: boolean;
  showShortcutHints: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  defaultDevices: ['desktop', 'tablet', 'mobile'],
  defaultDepth: 'standard',
  aiSuggestions: true,
  preferredAiProvider: 'auto',
  notifyOnComplete: true,
  storeScreenshots: true,
  redactSecrets: true,
  strictSafeMode: true,
  usageAnalytics: false,
  retentionDays: '30',
  liveBugToasts: true,
  autoExpandRoast: true,
  includeUnifiedDiffs: true,
  showShortcutHints: true,
};

const KEY = 'probe-preferences';
let cache: Preferences | null = null;
const listeners = new Set<() => void>();

function read(): Preferences {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    cache = raw
      ? { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<Preferences>) }
      : DEFAULT_PREFERENCES;
  } catch {
    cache = DEFAULT_PREFERENCES;
  }
  return cache;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePreferences() {
  const prefs = useSyncExternalStore(subscribe, read, () => DEFAULT_PREFERENCES);
  const update = useCallback((patch: Partial<Preferences>) => {
    cache = { ...read(), ...patch };
    try {
      window.localStorage.setItem(KEY, JSON.stringify(cache));
    } catch {
      // Storage unavailable
    }
    listeners.forEach((l) => l());
  }, []);
  return [prefs, update] as const;
}
