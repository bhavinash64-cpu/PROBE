'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot,
  Check,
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

export default function AgentsControlRoomPage() {
  const router = useRouter();
  const [config, setConfig, resetConfig] = useAgentsConfig();
  const [launchUrl, setLaunchUrl] = useState('');

  const enabledCount = Object.values(config.enabledBots).filter(Boolean).length;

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

  function handleLaunchConfigured(e: React.FormEvent) {
    e.preventDefault();
    const check = validateScanUrl(launchUrl);
    if (!check.ok) {
      toast.error(check.error);
      return;
    }
    const preset = DEPTH_LIMITS[config.defaultDepth];
    const params = new URLSearchParams({
      url: check.url,
      maxPages: String(preset.pages),
      maxActions: String(preset.actions),
      skipSecurity: config.runSecurityAudit ? '0' : '1',
      aiProvider: config.aiProvider,
      ...(config.defaultDepth === 'soak' ? { deepSoak: '1' } : {}),
    });
    router.push(`/app/live?${params.toString()}`);
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-foreground">
              Agents &amp; Playbooks
            </h1>
            <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
              {enabledCount}/6 Active
            </span>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Configure Probe&apos;s 6 specialist browser bots, Site Brain search playbooks, security enforcement, and AI Vision provider.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetConfig();
            toast.success('Restored default agent profile');
          }}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary self-start sm:self-auto"
        >
          <RotateCcw className="size-3.5" /> Reset Defaults
        </button>
      </div>

      {/* Quick Launch Strip using Current Profile */}
      <form
        onSubmit={handleLaunchConfigured}
        className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-2 px-2">
          <Bot className="size-4 shrink-0 text-primary" />
          <input
            value={launchUrl}
            onChange={(e) => setLaunchUrl(e.target.value)}
            placeholder="https://your-app.com — launch immediately with this agent profile..."
            className="h-8 min-w-0 flex-1 bg-transparent font-mono text-xs text-foreground outline-hidden placeholder:text-muted-foreground"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-90"
        >
          <Play className="size-3.5" /> Launch Swarm
        </button>
      </form>

      {/* 6 Specialist Bot Cards */}
      <section className="space-y-2.5">
        <h2 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Specialist Swarm Roster (Saved Locally)
        </h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {SWARM_BOT_CATALOG.map((bot) => {
            const on = config.enabledBots[bot.id];
            return (
              <div
                key={bot.id}
                className={cn(
                  'rounded-xl border bg-card p-4 space-y-3 transition-colors',
                  on ? 'border-border' : 'border-border/50 opacity-60'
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
                    <li key={c} className="flex items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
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
        <section className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-success" />
            <h2 className="text-sm font-semibold text-foreground">Execution &amp; Security Policy</h2>
          </div>

          <div className="space-y-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Default Scan Depth
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(['quick', 'standard', 'soak'] as DepthPreset[]).map((key) => {
                const p = DEPTH_LIMITS[key];
                const active = config.defaultDepth === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setConfig({ ...config, defaultDepth: key })}
                    className={cn(
                      'cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors',
                      active ? 'border-primary bg-primary/10' : 'border-border bg-secondary/40 hover:bg-secondary'
                    )}
                  >
                    <p className="text-xs font-semibold text-foreground">{p.label}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {p.pages}p · {p.actions} acts · {p.eta}
                    </p>
                  </button>
                );
              })}
            </div>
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
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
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
                      ? 'border-primary bg-primary/10 text-foreground'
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
        <section className="rounded-xl border border-border bg-card p-5 space-y-4">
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
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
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
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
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
