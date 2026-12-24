'use client';

import { useEffect, useState } from 'react';

export type SwarmBotId = 'explorer' | 'clicker' | 'forms' | 'layout' | 'network' | 'a11y';
export type DepthPreset = 'quick' | 'standard' | 'soak';
export type AiProviderPref = 'auto' | 'nvidia' | 'openrouter';
export type AutomationCadence = 'manual' | 'hourly' | 'daily' | 'weekly';

export interface SwarmBotMeta {
  id: SwarmBotId;
  label: string;
  role: string;
  color: string;
  description: string;
  checks: string[];
}

export const SWARM_BOT_CATALOG: SwarmBotMeta[] = [
  {
    id: 'explorer',
    label: 'Explorer',
    role: 'Routes & Site Brain',
    color: '#4E5BFF',
    description: 'Classifies site intent across 10 archetypes, runs safe search pre-plans, crawls internal routes, and measures redirect chains.',
    checks: ['10-archetype classification', 'Consent wall detection', 'Internal route crawl', 'HTTP redirect hops'],
  },
  {
    id: 'clicker',
    label: 'Clicker',
    role: 'Buttons & Interactions',
    color: '#84CC16',
    description: 'Moves real mouse cursor to safe buttons, tabs, and modals; detects dead controls and measures INP latency.',
    checks: ['Live mouse clicking', 'Dead/no-op button detection', 'Modal Escape recovery', 'INP pointer latency'],
  },
  {
    id: 'forms',
    label: 'Forms',
    role: 'Inputs & Search Playbooks',
    color: '#F59E0B',
    description: 'Executes search playbooks on YouTube/search-first sites, probes safe inputs, and catches unlabeled fields or HTTP form actions.',
    checks: ['Safe search playbooks', 'Unlabeled input audit', 'Plaintext HTTP form actions', 'Form button missing type'],
  },
  {
    id: 'layout',
    label: 'Layout',
    role: 'Responsive & Visual Depth',
    color: '#06B6D4',
    description: 'Sweeps 1440×900, 768×1024, and 390×844; audits logo clarity, typography scale, image distortion, sticky headers, and overlays.',
    checks: ['Logo sizing & blur check', 'H1/body/min text scale', 'Mobile iOS <16px zoom trap', 'Overflow, clips & overlaps'],
  },
  {
    id: 'network',
    label: 'Errors',
    role: 'Console, Network & Security',
    color: '#F43F5E',
    description: 'Captures uncaught crashes, React hydration errors, 4xx/5xx APIs, polling storms, CSP weaknesses, headers, and leaked secrets.',
    checks: ['WeakMap timing & 4xx/5xx', 'Hydration mismatch traps', 'CSP/HSTS/COOP & secrets', 'Reverse tabnabbing links'],
  },
  {
    id: 'a11y',
    label: 'A11y',
    role: 'Contrast, SEO & Vitals',
    color: '#A855F7',
    description: 'Computes WCAG AA luminance contrast, checks <html lang>, focus rings, viewport zoom, Core Web Vitals, and OG tags.',
    checks: ['WCAG AA luminance contrast', 'Suppressed focus outlines', 'LCP / CLS / TTFB vitals', 'Meta, H1, alt & og:image'],
  },
];

export type ExecutionTarget = 'cloud' | 'local';

export interface AgentsConfig {
  enabledBots: Record<SwarmBotId, boolean>;
  defaultDepth: DepthPreset;
  /** Fixed autonomous time budget per scan in minutes (1–30). */
  timeBudgetMinutes: number;
  /** Where agent runs execute by default: hosted cloud swarm or local zero-tunnel runner. */
  executionTarget: ExecutionTarget;
  runSecurityAudit: boolean;
  aiProvider: AiProviderPref;
  playbookQueries: {
    video_search_platform: string;
    search_directory: string;
    docs_knowledge: string;
  };
  customCriticNote: string;
}

export const DEFAULT_AGENTS_CONFIG: AgentsConfig = {
  enabledBots: {
    explorer: true,
    clicker: true,
    forms: true,
    layout: true,
    network: true,
    a11y: true,
  },
  defaultDepth: 'standard',
  timeBudgetMinutes: 5,
  executionTarget: 'cloud',
  runSecurityAudit: true,
  aiProvider: 'auto',
  playbookQueries: {
    video_search_platform: 'lofi music',
    search_directory: 'typescript',
    docs_knowledge: 'getting started',
  },
  customCriticNote: '',
};

export interface AutomationRule {
  id: string;
  name: string;
  targetUrl: string;
  cadence: AutomationCadence;
  depth: DepthPreset;
  scoreGate: number;
  enabled: boolean;
  createdAt: string;
  lastRunId?: string;
  lastRunStatus?: string;
  lastRunScore?: number | null;
  lastRunAt?: string;
  runCount: number;
}

const AGENTS_KEY = 'probe-agents-config-v1';
const AUTOMATIONS_KEY = 'probe-automations-v1';

export const DEPTH_LIMITS: Record<DepthPreset, { label: string; pages: number; actions: number; eta: string }> = {
  quick: { label: 'Quick', pages: 2, actions: 10, eta: '~45s' },
  standard: { label: 'Standard', pages: 5, actions: 24, eta: '~2m' },
  soak: { label: '30m Hardcore', pages: 60, actions: 500, eta: 'up to 30m' },
};

export const CADENCE_SPEC: Record<AutomationCadence, { label: string; cron: string }> = {
  manual: { label: 'Manual / On PR', cron: 'workflow_dispatch' },
  hourly: { label: 'Hourly', cron: '0 * * * *' },
  daily: { label: 'Daily 09:00', cron: '0 9 * * *' },
  weekly: { label: 'Weekly Mon', cron: '0 9 * * 1' },
};

export function useAgentsConfig(): [AgentsConfig, (next: AgentsConfig) => void, () => void] {
  const [config, setConfigState] = useState<AgentsConfig>(DEFAULT_AGENTS_CONFIG);

  useEffect(() => {
    const load = () => {
      try {
        const raw = window.localStorage.getItem(AGENTS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AgentsConfig>;
          setConfigState({
            ...DEFAULT_AGENTS_CONFIG,
            ...parsed,
            timeBudgetMinutes: Math.max(1, Math.min(30, Number(parsed.timeBudgetMinutes ?? DEFAULT_AGENTS_CONFIG.timeBudgetMinutes))),
            executionTarget: parsed.executionTarget === 'local' ? 'local' : 'cloud',
            enabledBots: { ...DEFAULT_AGENTS_CONFIG.enabledBots, ...(parsed.enabledBots ?? {}) },
            playbookQueries: { ...DEFAULT_AGENTS_CONFIG.playbookQueries, ...(parsed.playbookQueries ?? {}) },
          });
        }
      } catch {
        // ignore corrupted storage
      }
    };
    load();
    window.addEventListener('probe-sync-applied', load);
    return () => window.removeEventListener('probe-sync-applied', load);
  }, []);

  const setConfig = (next: AgentsConfig) => {
    setConfigState(next);
    try {
      window.localStorage.setItem(AGENTS_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('probe-local-changed'));
    } catch {
      // ignore quota errors
    }
  };

  const resetConfig = () => setConfig(DEFAULT_AGENTS_CONFIG);

  return [config, setConfig, resetConfig];
}

export function useAutomations(): [AutomationRule[], (next: AutomationRule[]) => void] {
  const [rules, setRulesState] = useState<AutomationRule[]>([]);

  useEffect(() => {
    const load = () => {
      try {
        const raw = window.localStorage.getItem(AUTOMATIONS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as AutomationRule[];
          if (Array.isArray(parsed)) setRulesState(parsed);
        }
      } catch {
        // ignore corrupted storage
      }
    };
    load();
    window.addEventListener('probe-sync-applied', load);
    return () => window.removeEventListener('probe-sync-applied', load);
  }, []);

  const setRules = (next: AutomationRule[]) => {
    setRulesState(next);
    try {
      window.localStorage.setItem(AUTOMATIONS_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('probe-local-changed'));
    } catch {
      // ignore quota errors
    }
  };

  return [rules, setRules];
}
