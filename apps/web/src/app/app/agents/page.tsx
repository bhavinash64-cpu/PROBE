'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot,
  Check,
  ClipboardCopy,
  Clock,
  Globe,
  Laptop,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  DEPTH_LIMITS,
  SWARM_BOT_CATALOG,
  useAgentsConfig,
  type AiProviderPref,
  type DepthPreset,
  type SwarmBotId,
} from '@/lib/probe/engine-config';
import { validateScanUrl } from '@/lib/probe/url';
import { cn } from '@/lib/utils';

const TIME_PRESETS = [
  { minutes: 2, depth: 'quick' as DepthPreset, label: '2m', sub: 'Quick sweep' },
  { minutes: 5, depth: 'standard' as DepthPreset, label: '5m', sub: 'Standard' },
  { minutes: 10, depth: 'soak' as DepthPreset, label: '10m', sub: 'Deep audit' },
  { minutes: 30, depth: 'soak' as DepthPreset, label: '30m', sub: 'Hardcore soak' },
];

export default function AgentsControlRoomPage() {
  const router = useRouter();
  const [config, setConfig, resetConfig] = useAgentsConfig();
  const [launchUrl, setLaunchUrl] = useState('');

  const enabledCount = Object.values(config.enabledBots).filter(Boolean).length;
  const budgetMin = Math.max(1, Math.min(30, config.timeBudgetMinutes));
  const perBotSeconds = Math.round((budgetMin * 60) / Math.max(1, enabledCount));
  const perBotLabel =
    perBotSeconds >= 60
      ? `${(perBotSeconds / 60).toFixed(perBotSeconds % 60 === 0 ? 0 : 1)}m / bot`
      : `${perBotSeconds}s / bot`;

  const localCliCommand = useMemo(() => {
    const clean = launchUrl.trim() || 'http://localhost:3000';
    const full = /^https?:\/\//i.test(clean) ? clean : `http://${clean}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const flags = budgetMin >= 10 ? '--stress ' : '';
    return `node packages/cli/dist/index.js scan ${full} ${flags}--repo . --upload ${origin}`;
  }, [launchUrl, budgetMin]);

  function toggleBot(id: SwarmBotId) {
    const currentlyOn = config.enabledBots[id];
    if (currentlyOn && enabledCount <= 1) {
      toast.error('At least one specialist bot must remain enabled.');
      return;
    }
    setConfig({
      ...config,
      enabledBots: { ...config.enabledBots, [id]: !currentlyOn },
    });
  }

  function applyTimePreset(minutes: number, depth: DepthPreset) {
    setConfig({ ...config, timeBudgetMinutes: minutes, defaultDepth: depth });
  }

  function handleLaunchConfigured(e: React.FormEvent) {
    e.preventDefault();
    if (config.executionTarget === 'local') {
      void navigator.clipboard.writeText(localCliCommand);
      toast.success(`Copied ${budgetMin}m local agent runner command`);
      return;
    }
    const check = validateScanUrl(launchUrl);
    if (!check.ok) {
      toast.error(check.error);
      return;
    }
    const preset = DEPTH_LIMITS[budgetMin >= 10 ? 'soak' : budgetMin <= 2 ? 'quick' : 'standard'];
    const params = new URLSearchParams({
      url: check.url,
      maxPages: String(preset.pages),
      maxActions: String(preset.actions),
      timeoutMs: String(budgetMin * 60_000),
      skipSecurity: config.runSecurityAudit ? '0' : '1',
      aiProvider: config.aiProvider,
      ...(budgetMin >= 10 ? { deepSoak: '1' } : {}),
    });
    router.push(`/app/live?${params.toString()}`);
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-foreground">
              Agents &amp; Playbooks
            </h1>
            <span className="rounded-full border border-primary/35 bg-primary/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
              {enabledCount}/6 Active
            </span>
            <span className="rounded-full border border-border-strong/70 bg-card px-2.5 py-0.5 font-mono text-[10px] font-semibold text-foreground/80">
              {budgetMin}m Fixed Budget · {perBotLabel}
            </span>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Run Probe&apos;s 6 specialist browser bots on a strict time budget — locally behind firewalls or on the cloud swarm.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetConfig();
            toast.success('Restored default agent profile');
          }}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary self-start sm:self-auto"
        >
          <RotateCcw className="size-3.5" /> Reset Defaults
        </button>
      </div>

      {/* Quick Launch Strip using Current Fixed-Time Profile */}
      <form
        onSubmit={handleLaunchConfigured}
        className="flex flex-col gap-2.5 rounded-2xl border-2 border-primary/35 bg-card p-3 shadow-soft sm:flex-row sm:items-center focus-within:border-primary"
      >
        <div className="inline-flex shrink-0 items-center rounded-lg border border-border-strong/70 bg-secondary p-0.5 text-[11.5px]">
          <button
            type="button"
            onClick={() => setConfig({ ...config, executionTarget: 'cloud' })}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors',
              config.executionTarget === 'cloud'
                ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                : 'text-foreground/75 hover:text-foreground'
            )}
          >
            <Globe className="size-3" /> Cloud
          </button>
          <button
            type="button"
            onClick={() => setConfig({ ...config, executionTarget: 'local' })}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors',
              config.executionTarget === 'local'
                ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                : 'text-foreground/75 hover:text-foreground'
            )}
          >
            <Laptop className="size-3" /> Local
          </button>
        </div>

        <div className="flex flex-1 items-center gap-2 px-1">
          <Bot className="size-4 shrink-0 text-primary" />
          <input
            value={launchUrl}
            onChange={(e) => setLaunchUrl(e.target.value)}
            placeholder={
              config.executionTarget === 'local'
                ? 'http://localhost:3000 — copy time-boxed local runner command...'
                : 'https://your-app.com — launch immediately with this time budget...'
            }
            className="h-9 min-w-0 flex-1 bg-transparent font-mono text-xs text-foreground outline-hidden placeholder:text-foreground/45"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-95"
        >
          {config.executionTarget === 'local' ? (
            <>
              <ClipboardCopy className="size-3.5" /> Copy {budgetMin}m CLI
            </>
          ) : (
            <>
              <Play className="size-3.5" /> Launch {budgetMin}m Swarm
            </>
          )}
        </button>
      </form>

      {config.executionTarget === 'local' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/35 bg-warning/8 px-3.5 py-2.5 text-xs">
          <code className="truncate font-mono text-[11px] text-foreground">{localCliCommand}</code>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(localCliCommand);
              toast.success('Copied local CLI command');
            }}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-semibold text-warning hover:underline"
          >
            <ClipboardCopy className="size-3" /> Copy
          </button>
        </div>
      )}

      {/* Fixed Time-Budget Controller */}
      <section className="rounded-2xl border border-border-strong/75 bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-7 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <Clock className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">Fixed Time Budget</h2>
              <p className="text-[11.5px] text-muted-foreground">
                Agents cycle through viewports, scroll sweeps, and leak checks until your exact time budget ends (or you abort).
              </p>
            </div>
          </div>
          <span className="rounded-full border border-primary/35 bg-primary/10 px-3 py-1 font-mono text-xs font-bold text-primary tabular">
            {budgetMin} min · {perBotLabel}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TIME_PRESETS.map((p) => {
            const active = budgetMin === p.minutes;
            return (
              <button
                key={p.minutes}
                type="button"
                onClick={() => applyTimePreset(p.minutes, p.depth)}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-all',
                  active
                    ? 'border-primary bg-primary/12 shadow-sm'
                    : 'border-border-strong/65 bg-secondary/40 hover:border-foreground/30 hover:bg-secondary'
                )}
              >
                <p className={cn('font-mono text-sm font-bold', active ? 'text-primary' : 'text-foreground')}>
                  {p.label}
                </p>
                <p className="text-[11px] text-muted-foreground">{p.sub}</p>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-4 pt-1">
          <span className="font-mono text-[10.5px] text-muted-foreground shrink-0">1m</span>
          <input
            type="range"
            min={1}
            max={30}
            step={1}
            value={budgetMin}
            onChange={(e) => {
              const next = Number(e.target.value);
              const depth: DepthPreset = next >= 10 ? 'soak' : next <= 2 ? 'quick' : 'standard';
              setConfig({ ...config, timeBudgetMinutes: next, defaultDepth: depth });
            }}
            aria-label="Custom time budget in minutes"
            className="h-1.5 flex-1 cursor-pointer accent-primary"
          />
          <span className="font-mono text-[10.5px] text-muted-foreground shrink-0">30m</span>
        </div>
      </section>

      {/* 6 Specialist Bot Cards */}
      <section className="space-y-2.5">
        <h2 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-foreground/75">
          Specialist Swarm Roster (Saved Locally · Auto-Synced)
        </h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {SWARM_BOT_CATALOG.map((bot) => {
            const on = config.enabledBots[bot.id];
            return (
              <div
                key={bot.id}
                className={cn(
                  'rounded-xl border bg-card p-4 space-y-3 transition-colors',
                  on ? 'border-border-strong/75' : 'border-border/50 opacity-60'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: bot.color }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{bot.label}</p>
                      <p className="truncate font-mono text-[10px] text-muted-foreground">{bot.role}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    onClick={() => toggleBot(bot.id)}
                    className={cn(
                      'inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors',
                      on ? 'bg-primary' : 'bg-secondary border border-border'
                    )}
                  >
                    <span
                      className={cn(
                        'size-4 rounded-full bg-white transition-transform',
                        on ? 'translate-x-4' : 'translate-x-0'
                      )}
                    />
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground">
                  {bot.description}
                </p>

                <ul className="space-y-1 border-t border-border/60 pt-2.5">
                  {bot.checks.map((c) => (
                    <li key={c} className="flex items-center gap-1.5 font-mono text-[10.5px] text-foreground/75">
                      <Check className="size-3 shrink-0 text-primary" />
                      <span className="truncate">{c}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* Engine Defaults + Site Brain Playbooks */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Execution & AI Critic Policy */}
        <section className="rounded-xl border border-border-strong/75 bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-success" />
            <h2 className="text-sm font-semibold text-foreground">Execution &amp; Security Policy</h2>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-foreground">Passive Security Audit</p>
              <p className="text-[11px] text-muted-foreground">
                Inspect headers, weak CSP, cookies, secrets &amp; tabnabbing
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.runSecurityAudit}
              onClick={() => setConfig({ ...config, runSecurityAudit: !config.runSecurityAudit })}
              className={cn(
                'inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors',
                config.runSecurityAudit ? 'bg-success' : 'bg-secondary border border-border'
              )}
            >
              <span
                className={cn(
                  'size-4 rounded-full bg-white transition-transform',
                  config.runSecurityAudit ? 'translate-x-4' : 'translate-x-0'
                )}
              />
            </button>
          </div>

          <div className="space-y-2">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Vision AI Critic Provider
            </p>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'auto', label: 'Auto Fallback' },
                { id: 'nvidia', label: 'NVIDIA NIM' },
                { id: 'openrouter', label: 'OpenRouter' },
              ] as Array<{ id: AiProviderPref; label: string }>).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setConfig({ ...config, aiProvider: p.id })}
                  className={cn(
                    'cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                    config.aiProvider === p.id
                      ? 'border-primary bg-primary/12 text-foreground font-semibold'
                      : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Site Brain Safe Search Playbooks */}
        <section className="rounded-xl border border-border-strong/75 bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Site Brain Search Playbooks</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Safe, non-destructive queries Probe types automatically when a landing page requires search before revealing real UI (like YouTube or docs portals).
          </p>

          <div className="space-y-3">
            {([
              { key: 'video_search_platform', label: 'Video & Search Platforms (YouTube, Vimeo)' },
              { key: 'search_directory', label: 'Search & Directory Engines' },
              { key: 'docs_knowledge', label: 'Docs & Knowledge Portals' },
            ] as const).map((item) => (
              <label key={item.key} className="block space-y-1">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {item.label}
                </span>
                <input
                  value={config.playbookQueries[item.key]}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      playbookQueries: { ...config.playbookQueries, [item.key]: e.target.value },
                    })
                  }
                  className="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-hidden focus:border-primary"
                />
              </label>
            ))}

            <label className="block space-y-1">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Custom AI Critic Note (Optional)
              </span>
              <textarea
                value={config.customCriticNote}
                onChange={(e) => setConfig({ ...config, customCriticNote: e.target.value })}
                rows={2}
                placeholder="e.g. Pay extra attention to mobile pricing card alignment..."
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground outline-hidden focus:border-primary"
              />
            </label>
          </div>
        </section>
      </div>
    </div>
  );
}
