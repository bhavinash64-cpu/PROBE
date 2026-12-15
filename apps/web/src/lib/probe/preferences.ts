import { useCallback, useSyncExternalStore } from "react";
import type { Device, ScanDepth } from "./types";

export interface Preferences {
  defaultDevices: Device[];
  defaultDepth: ScanDepth;
  aiSuggestions: boolean;
  notifyOnComplete: boolean;
  storeScreenshots: boolean;
  redactSecrets: boolean;
  usageAnalytics: boolean;
  retentionDays: string;
}

export const DEFAULT_PREFERENCES: Preferences = {
  defaultDevices: ["desktop", "mobile"],
  defaultDepth: "standard",
  aiSuggestions: true,
  notifyOnComplete: true,
  storeScreenshots: true,
  redactSecrets: true,
  usageAnalytics: false,
  retentionDays: "90",
};

// Prototype storage: preferences stay on this device. Swap read/write for the
// account settings endpoint once the Probe backend is connected.
const KEY = "probe-preferences";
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
      // Storage unavailable: keep the change for this session only.
    }
    listeners.forEach((l) => l());
  }, []);
  return [prefs, update] as const;
}
