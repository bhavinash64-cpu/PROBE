export type PoolProvider = 'nvidia' | 'groq' | 'openrouter';

interface KeySlot {
  key: string;
  inFlight: number;
  lastUsedAt: number;
  cooldownUntil: number;
  consecutiveErrors: number;
}

export interface AcquiredAiKey {
  key: string;
  isPoolKey: boolean;
  poolSize: number;
  release: () => void;
  reportSuccess: () => void;
  reportRateLimit: (retryAfterSeconds?: number) => void;
  reportTransientError: () => void;
}

export type KeyAcquireResult =
  | { ok: true; slot: AcquiredAiKey }
  | { ok: false; reason: 'NO_KEYS' | 'OVERCROWDED'; message: string };

export interface AiKeyPoolStatus {
  nvidiaTotalKeys: number;
  nvidiaHealthyKeys: number;
  nvidiaCooldownKeys: number;
  nvidiaActiveRequests: number;
  groqTotalKeys: number;
  groqHealthyKeys: number;
  groqCooldownKeys: number;
  groqActiveRequests: number;
  openRouterTotalKeys: number;
  openRouterHealthyKeys: number;
  openRouterActiveRequests: number;
  overcrowded: boolean;
}

const MAX_INFLIGHT_PER_KEY = 4;

const g = globalThis as unknown as {
  __probeAiKeyPool?: Record<PoolProvider, Map<string, KeySlot>>;
  __probeAiRoundRobin?: Record<PoolProvider, number>;
};

function getRegistry(): Record<PoolProvider, Map<string, KeySlot>> {
  if (!g.__probeAiKeyPool) {
    g.__probeAiKeyPool = {
      nvidia: new Map(),
      groq: new Map(),
      openrouter: new Map(),
    };
  }
  return g.__probeAiKeyPool;
}

function getRrCursor(provider: PoolProvider): number {
  if (!g.__probeAiRoundRobin) {
    g.__probeAiRoundRobin = { nvidia: 0, groq: 0, openrouter: 0 };
  }
  const idx = g.__probeAiRoundRobin[provider];
  g.__probeAiRoundRobin[provider] = (idx + 1) % 100_000;
  return idx;
}

function parseEnvKeys(provider: PoolProvider): string[] {
  const seen = new Set<string>();
  const add = (raw: string | undefined) => {
    if (!raw) return;
    for (const part of raw.split(/[,;\r\n]+/)) {
      const cleaned = part.trim();
      if (cleaned.length >= 12) seen.add(cleaned);
    }
  };

  if (provider === 'nvidia') {
    add(process.env.NVIDIA_API_KEYS);
    add(process.env.NVIDIA_API_KEY);
    for (let i = 1; i <= 20; i += 1) {
      add(process.env[`NVIDIA_API_KEY_${i}`]);
    }
  } else if (provider === 'groq') {
    add(process.env.GROQ_API_KEYS);
    add(process.env.GROQ_API_KEY);
    for (let i = 1; i <= 10; i += 1) {
      add(process.env[`GROQ_API_KEY_${i}`]);
    }
  } else {
    add(process.env.OPENROUTER_API_KEYS);
    add(process.env.OPENROUTER_API_KEY);
    for (let i = 1; i <= 10; i += 1) {
      add(process.env[`OPENROUTER_API_KEY_${i}`]);
    }
  }

  return Array.from(seen);
}

function syncSlots(provider: PoolProvider): KeySlot[] {
  const map = getRegistry()[provider];
  const envKeys = parseEnvKeys(provider);
  const envSet = new Set(envKeys);

  for (const existing of map.keys()) {
    if (!envSet.has(existing)) map.delete(existing);
  }
  for (const k of envKeys) {
    if (!map.has(k)) {
      map.set(k, {
        key: k,
        inFlight: 0,
        lastUsedAt: 0,
        cooldownUntil: 0,
        consecutiveErrors: 0,
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Selects the healthiest, least-loaded key across up to 10+ NVIDIA NIM / OpenRouter keys.
 * Splits heavy concurrent agent traffic evenly and trips per-key cooldowns on HTTP 429/503.
 */
export function acquireProviderKey(
  provider: PoolProvider,
  overrideKey?: string,
  excludeKeys?: Set<string>
): KeyAcquireResult {
  const trimmedOverride = overrideKey?.trim();
  if (trimmedOverride) {
    return {
      ok: true,
      slot: {
        key: trimmedOverride,
        isPoolKey: false,
        poolSize: 1,
        release: () => {},
        reportSuccess: () => {},
        reportRateLimit: () => {},
        reportTransientError: () => {},
      },
    };
  }

  const slots = syncSlots(provider);
  if (slots.length === 0) {
    const label =
      provider === 'nvidia'
        ? 'NVIDIA_API_KEYS / NVIDIA_API_KEY'
        : provider === 'groq'
          ? 'GROQ_API_KEYS / GROQ_API_KEY'
          : 'OPENROUTER_API_KEY';
    return {
      ok: false,
      reason: 'NO_KEYS',
      message: `${label} is not configured.`,
    };
  }

  const now = Date.now();
  const rrOffset = getRrCursor(provider);
  const candidates = slots
    .map((slot, index) => ({ slot, rrRank: (index + slots.length - (rrOffset % slots.length)) % slots.length }))
    .filter(({ slot }) => slot.cooldownUntil <= now && !excludeKeys?.has(slot.key) && slot.inFlight < MAX_INFLIGHT_PER_KEY)
    .sort((a, b) => {
      if (a.slot.inFlight !== b.slot.inFlight) return a.slot.inFlight - b.slot.inFlight;
      if (a.slot.consecutiveErrors !== b.slot.consecutiveErrors) {
        return a.slot.consecutiveErrors - b.slot.consecutiveErrors;
      }
      if (a.slot.lastUsedAt !== b.slot.lastUsedAt) return a.slot.lastUsedAt - b.slot.lastUsedAt;
      return a.rrRank - b.rrRank;
    });

  const chosen = candidates[0]?.slot;
  if (!chosen) {
    return {
      ok: false,
      reason: 'OVERCROWDED',
      message: `AI traffic is currently overcrowded across all ${slots.length} ${provider.toUpperCase()} key(s). Deterministic QA ran normally—retry AI analysis shortly.`,
    };
  }

  chosen.inFlight += 1;
  chosen.lastUsedAt = now;
  let released = false;

  return {
    ok: true,
    slot: {
      key: chosen.key,
      isPoolKey: true,
      poolSize: slots.length,
      release: () => {
        if (released) return;
        released = true;
        chosen.inFlight = Math.max(0, chosen.inFlight - 1);
      },
      reportSuccess: () => {
        chosen.consecutiveErrors = 0;
        chosen.cooldownUntil = 0;
      },
      reportRateLimit: (retryAfterSeconds?: number) => {
        chosen.consecutiveErrors += 1;
        const sec =
          retryAfterSeconds && Number.isFinite(retryAfterSeconds)
            ? Math.min(180, Math.max(15, retryAfterSeconds))
            : 45;
        chosen.cooldownUntil = Date.now() + sec * 1000;
      },
      reportTransientError: () => {
        chosen.consecutiveErrors += 1;
        if (chosen.consecutiveErrors >= 2) {
          chosen.cooldownUntil = Date.now() + 20_000;
        }
      },
    },
  };
}

/** Safe telemetry for /api/health — exposes only counts, never key material. */
export function getAiPoolStatus(): AiKeyPoolStatus {
  const now = Date.now();
  const nv = syncSlots('nvidia');
  const gq = syncSlots('groq');
  const or = syncSlots('openrouter');

  const nvHealthy = nv.filter((s) => s.cooldownUntil <= now);
  const gqHealthy = gq.filter((s) => s.cooldownUntil <= now);
  const orHealthy = or.filter((s) => s.cooldownUntil <= now);
  const nvActive = nv.reduce((sum, s) => sum + s.inFlight, 0);
  const gqActive = gq.reduce((sum, s) => sum + s.inFlight, 0);
  const orActive = or.reduce((sum, s) => sum + s.inFlight, 0);

  const nvSaturated =
    nv.length > 0 && (nvHealthy.length === 0 || nvActive >= nvHealthy.length * MAX_INFLIGHT_PER_KEY);
  const gqSaturated =
    gq.length > 0 && (gqHealthy.length === 0 || gqActive >= gqHealthy.length * MAX_INFLIGHT_PER_KEY);
  const orSaturated =
    or.length > 0 && (orHealthy.length === 0 || orActive >= orHealthy.length * MAX_INFLIGHT_PER_KEY);

  const overcrowded =
    (nv.length > 0 || gq.length > 0 || or.length > 0) &&
    (nv.length === 0 || nvSaturated) &&
    (gq.length === 0 || gqSaturated) &&
    (or.length === 0 || orSaturated);

  return {
    nvidiaTotalKeys: nv.length,
    nvidiaHealthyKeys: nvHealthy.length,
    nvidiaCooldownKeys: nv.length - nvHealthy.length,
    nvidiaActiveRequests: nvActive,
    groqTotalKeys: gq.length,
    groqHealthyKeys: gqHealthy.length,
    groqCooldownKeys: gq.length - gqHealthy.length,
    groqActiveRequests: gqActive,
    openRouterTotalKeys: or.length,
    openRouterHealthyKeys: orHealthy.length,
    openRouterActiveRequests: orActive,
    overcrowded,
  };
}
