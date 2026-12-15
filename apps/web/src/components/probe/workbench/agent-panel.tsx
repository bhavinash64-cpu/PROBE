'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Cloud,
  Gauge,
  Globe,
  Laptop,
  Monitor,
  Power,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';

import { ProbeMark } from '@/components/probe/logo';
import { MissionComposer } from '@/components/probe/workbench/mission-composer';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

type EnvMode = 'auto' | 'cloud' | 'local' | 'desktop' | 'mobile' | 'off';

const ENV_TILES: Array<{
  id: EnvMode;
  label: string;
  sub: string;
  icon: typeof Monitor;
}> = [
  { id: 'auto', label: 'Auto', sub: 'Smart pick', icon: Sparkles },
  { id: 'cloud', label: 'Cloud Safe', sub: 'Isolated', icon: Cloud },
  { id: 'local', label: 'Local CLI', sub: 'No tunnel', icon: Terminal },
  { id: 'desktop', label: 'Desktop', sub: '1440×900', icon: Monitor },
  { id: 'mobile', label: 'Mobile', sub: '390×844', icon: Smartphone },
  { id: 'off', label: 'Off', sub: 'Paused', icon: Power },
];

const iconBtn =
  'flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-3.5';

/**
 * Right-hand native desktop "Probe Browser" panel (inspired by r2 computer panel).
 * Shows active execution environment, live viewport preview frame, and action budget.
 */
export function AgentPanel({
  onClose,
  className,
}: {
  onClose?: () => void;
  className?: string;
}) {
  const [env, setEnv] = useState<EnvMode>('auto');
  const [budgetMax, setBudgetMax] = useState(25);
  const currentTile = ENV_TILES.find((t) => t.id === env) ?? ENV_TILES[0]!;
  const isOff = env === 'off';
  const isMobile = env === 'mobile';

  return (
    <aside
      className={cn('flex min-h-0 w-full flex-col bg-background', className)}
      aria-label="Probe Browser"
    >
      {/* Header */}
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
        <span className="flex size-6 items-center justify-center rounded-full border border-border bg-surface text-foreground">
          <Laptop className="size-3.5" />
        </span>
        <span className="text-sm font-semibold tracking-tight">Probe Browser</span>
        <span
          className={cn(
            'ml-1 size-1.5 rounded-full',
            isOff ? 'bg-muted-foreground/40' : 'bg-success'
          )}
          aria-hidden="true"
        />
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className={cn(iconBtn, 'ml-auto')}
            aria-label="Hide Probe Browser"
          >
            <X />
          </button>
        ) : null}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {/* Live Viewport Frame */}
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="flex min-h-[168px] flex-col items-center justify-center p-4 text-center">
            {isOff ? (
              <>
                <Power className="size-6 text-muted-foreground/60" />
                <p className="mt-2.5 text-xs text-muted-foreground">
                  Browser is paused. Switch mode below to inspect pages.
                </p>
              </>
            ) : (
              <div
                className={cn(
                  'mx-auto flex flex-col items-center justify-center rounded-xl border border-border bg-background p-4 shadow-soft transition-all',
                  isMobile ? 'w-[126px] h-[142px]' : 'w-full h-[132px]'
                )}
              >
                <ProbeMark size={26} className="text-foreground/80" />
                <p className="mt-2.5 text-xs font-medium text-foreground">All clear</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {currentTile.label} · {currentTile.sub}
                </p>
              </div>
            )}
          </div>

          {/* Bottom Pill Browser Chrome */}
          <div className="flex items-center gap-1 border-t border-border bg-background px-2.5 py-2">
            <span className="flex size-6 items-center justify-center rounded-full text-muted-foreground/60">
              <ArrowLeft className="size-3" />
            </span>
            <span className="flex size-6 items-center justify-center rounded-full text-muted-foreground/60">
              <ArrowRight className="size-3" />
            </span>
            <span className="flex size-6 items-center justify-center rounded-full text-muted-foreground/60">
              <RotateCw className="size-3" />
            </span>
            <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[10.5px] text-muted-foreground">
              <Globe className="size-3 shrink-0" />
              <span className="truncate">
                {env === 'local' ? 'localhost:3000' : 'Ready for URL'}
              </span>
            </div>
          </div>
        </div>

        {/* 2×3 Execution Environment Grid */}
        <section>
          <h3 className="px-0.5 text-xs font-semibold text-foreground">Where Probe runs</h3>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {ENV_TILES.map((tile) => {
              const active = env === tile.id;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => setEnv(tile.id)}
                  className={cn(
                    'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition-all focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
                    active
                      ? 'border-foreground bg-accent text-foreground shadow-soft'
                      : 'border-border bg-card text-muted-foreground hover:bg-surface hover:text-foreground'
                  )}
                >
                  <tile.icon className="size-4" />
                  <span className="text-[11px] font-medium leading-tight">{tile.label}</span>
                  <span className="text-[9.5px] leading-tight opacity-70">{tile.sub}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 px-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {env === 'local'
              ? 'Runs Playwright locally with zero tunnels. Ideal for localhost:3000 / 5173.'
              : env === 'cloud'
                ? 'Isolated read-only Safe Mode container with SSRF protection.'
                : env === 'off'
                  ? 'No browser sessions launched until re-enabled.'
                  : 'Automatically picks Safe Mode for public URLs or CLI for localhost.'}
          </p>
        </section>

        {/* Quick Links */}
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-xs">
          <Link
            href="/app/new-scan"
            className="flex items-center justify-between px-3.5 py-2.5 hover:bg-surface transition-colors"
          >
            <span className="flex items-center gap-2 font-medium text-foreground">
              <ShieldCheck className="size-3.5 text-muted-foreground" />
              Safe Mode rules
            </span>
            <ArrowRight className="size-3.5 text-muted-foreground" />
          </Link>
          <Link
            href="/app/cli"
            className="flex items-center justify-between px-3.5 py-2.5 hover:bg-surface transition-colors"
          >
            <span className="flex items-center gap-2 font-medium text-foreground">
              <Terminal className="size-3.5 text-muted-foreground" />
              Localhost CLI setup
            </span>
            <ArrowRight className="size-3.5 text-muted-foreground" />
          </Link>
        </div>
      </div>

      {/* Bottom Composer + Action Budget Popover */}
      <div className="shrink-0 space-y-2 border-t border-border p-3">
        <MissionComposer />
        <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-success" />
            Neon PG live
          </span>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              >
                <Gauge className="size-3" />
                {budgetMax} max actions
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" side="top" className="w-56 rounded-2xl border border-border bg-card p-3 shadow-lift">
              <p className="text-xs font-semibold">Action budget</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Caps Explorer clicks per audit to keep runs under 2 minutes.
              </p>
              <div className="mt-3 flex gap-1.5">
                {[10, 25, 40].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setBudgetMax(n)}
                    className={cn(
                      'flex-1 cursor-pointer rounded-lg border py-1.5 font-mono text-xs transition-colors',
                      budgetMax === n
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border hover:bg-accent'
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </aside>
  );
}
