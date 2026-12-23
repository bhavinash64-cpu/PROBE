'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bot,
  Code2,
  SearchCheck,
  Timer,
} from 'lucide-react';

import { trackPointer } from '@/components/probe/fx';
import {
  ScorecardsAndFindingsGrid,
  ShortcutDock,
  SwarmRosterRail,
  TelemetryDeck,
} from '@/components/probe/instrument-elements';
import '@/lib/probe/desktop-bridge';
import {
  useRecentFindings,
  useWorkspaceHealth,
  useWorkspaceProjects,
  useWorkspaceRuns,
} from '@/lib/probe/queries';
import type { WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

const SWARM_DOT_COLORS = ['#4E5BFF', '#84CC16', '#F59E0B', '#06B6D4', '#F43F5E', '#A855F7'];

const CAPABILITY_TILES = [
  {
    href: '/app/agents',
    icon: Bot,
    badge: 'Site Brain',
    title: '6 Specialist Agents',
    desc: 'Classifies site intent across 10 archetypes and runs safe playbooks sequentially.',
  },
  {
    href: '/app/new-scan',
    icon: Timer,
    badge: 'Soak Engine',
    title: '30m Hardcore Mode',
    desc: 'Multi-round viewport sweeps, scroll passes, JS heap leak & spinner detection.',
  },
  {
    href: '/app/fixes',
    icon: SearchCheck,
    badge: 'Vibe Audit',
    title: 'Hidden Mistakes',
    desc: 'Catches Lorem/NaN leaks, dead # links, logo blur, and better alternatives.',
  },
  {
    href: '/app?mode=code',
    icon: Code2,
    badge: 'Static AST',
    title: 'Zero-Upload Review',
    desc: 'Local folders, 1-request GitHub tarballs, JWT/CORS checks & unified .patch.',
  },
];

export default function AnalysePage() {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    setIsDesktop(Boolean(typeof window !== 'undefined' && window.probeDesktop?.isDesktop));
  }, []);

  const { data: runs = [] } = useWorkspaceRuns();
  const { data: projects = [] } = useWorkspaceProjects();
  const { data: findings = [] } = useRecentFindings();
  const { data: health = null } = useWorkspaceHealth();

  const completedRuns = useMemo(() => runs.filter((r) => r.status === 'completed'), [runs]);
  const activeRuns = useMemo(
    () => runs.filter((r) => r.status === 'running' || r.status === 'queued'),
    [runs]
  );
  const scoredRuns = useMemo(
    () =>
      completedRuns.filter(
        (r): r is WorkspaceRun & { overallScore: number } => r.overallScore !== null
      ),
    [completedRuns]
  );
  const averageScore = useMemo(() => {
    if (scoredRuns.length === 0) return null;
    return Math.round(scoredRuns.reduce((sum, r) => sum + r.overallScore, 0) / scoredRuns.length);
  }, [scoredRuns]);

  function openCommandPalette() {
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })
    );
  }

  return (
    <div className="relative flex flex-1 flex-col items-center px-4 sm:px-6 py-8 sm:py-10 min-h-[calc(100vh-48px)] overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-dots opacity-40 [mask-image:radial-gradient(ellipse_78%_55%_at_50%_20%,black_15%,transparent_100%)]"
      />

      <div className="relative z-10 flex w-full max-w-[1040px] flex-col space-y-6">
        {/* Compact Header */}
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border/80 pb-4">
          <div className="space-y-1">
            <Link
              href="/app"
              className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="size-3" /> Target Bay
            </Link>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 items-center justify-center rounded-lg border border-primary/30 bg-primary/12 text-primary">
                <BarChart3 className="size-4" />
              </span>
              <div>
                <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
                  Analyse &amp; Performance
                </h1>
                <p className="text-[12.5px] text-foreground/65">
                  Live telemetry, specialist swarm roster, latest scorecards, and open findings.
                </p>
              </div>
            </div>
          </div>

          {activeRuns.length > 0 ? (
            <Link
              href={`/app/live?runId=${encodeURIComponent(activeRuns[0]!.id)}`}
              className="inline-flex h-8 items-center gap-2 rounded-full border border-primary/35 bg-primary/10 px-3 text-[11.5px] font-medium text-foreground hover:bg-primary/15 transition-colors"
            >
              <span className="size-1.5 rounded-full bg-success animate-pulse" />
              <span>{activeRuns.length} swarm running</span>
              <span className="text-primary font-semibold">Watch live →</span>
            </Link>
          ) : (
            <div className="inline-flex h-8 items-center gap-2.5 rounded-full border border-border-strong/80 bg-card px-3.5 font-mono text-[11px] text-foreground/80 shadow-sm">
              <span className="inline-flex items-center -space-x-1" aria-hidden="true">
                {SWARM_DOT_COLORS.map((hex) => (
                  <span
                    key={hex}
                    className="size-2 rounded-full ring-1 ring-card"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </span>
              <span className="font-bold text-foreground">6 Bots Armed</span>
              <span aria-hidden="true" className="text-foreground/35">·</span>
              <span className="inline-flex items-center gap-1 font-semibold">
                <span
                  className={cn(
                    'size-1.5 rounded-full',
                    health?.database === 'connected' ? 'bg-success' : 'bg-warning'
                  )}
                />
                {health?.database === 'connected' ? 'Synced' : 'Local'}
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-foreground/35">·</span>
              <span className="hidden sm:inline tabular font-medium">
                {completedRuns.length} audits{averageScore !== null ? ` · avg ${averageScore}` : ''}
              </span>
            </div>
          )}
        </header>

        {/* Real 4-Tile Telemetry Deck */}
        <TelemetryDeck
          runs={runs}
          projects={projects}
          findings={findings}
          health={health}
        />

        {/* Real 6-Agent Specialist Swarm Roster Rail */}
        <SwarmRosterRail />

        {/* Real 2-Column Latest Scorecards + Recent Findings Feed */}
        <ScorecardsAndFindingsGrid runs={runs} findings={findings} />

        {/* 4-Card Signature Capability Bento with Pointer Spotlight */}
        <section aria-label="Probe diagnostic modules" className="w-full grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {CAPABILITY_TILES.map((tile) => (
            <Link
              key={tile.title}
              href={tile.href}
              onPointerMove={trackPointer}
              className="probe-spotlight group flex flex-col justify-between rounded-xl border border-border-strong/75 bg-card p-3.5 transition-all duration-150 hover:border-primary/55 shadow-soft"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex size-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                    <tile.icon className="size-4" />
                  </span>
                  <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-foreground/75">
                    {tile.badge}
                  </span>
                </div>
                <div>
                  <p className="text-[13.5px] font-semibold text-foreground">{tile.title}</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-foreground/70">
                    {tile.desc}
                  </p>
                </div>
              </div>
              <span className="mt-2.5 inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-primary">
                Open <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </section>

        {/* Interactive Shortcut & Sync Status Dock */}
        <ShortcutDock isDesktop={isDesktop} onOpenPalette={openCommandPalette} />
      </div>
    </div>
  );
}
