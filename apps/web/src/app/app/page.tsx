'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  ArrowUp,
  Bot,
  Code2,
  FolderOpen,
  GitBranch,
  Laptop,
  Plus,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Timer,
} from 'lucide-react';
import { toast } from 'sonner';

import { trackPointer } from '@/components/probe/fx';
import {
  CodeReviewQuickBar,
  ScorecardsAndFindingsGrid,
  ShortcutDock,
  SwarmRosterRail,
  TelemetryDeck,
} from '@/components/probe/instrument-elements';
import { ProbeMark } from '@/components/probe/logo';
import { TargetBay } from '@/components/probe/target-bay';
import '@/lib/probe/desktop-bridge';
import {
  useRecentFindings,
  useWorkspaceHealth,
  useWorkspaceProjects,
  useWorkspaceRuns,
} from '@/lib/probe/queries';
import type { WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

type CodeSourceTab = 'computer' | 'folder' | 'github' | 'snippet';

const CODE_TABS: Array<{
  id: CodeSourceTab;
  label: string;
  shortLabel: string;
  icon: typeof Laptop;
}> = [
  { id: 'computer', label: 'This computer', shortLabel: 'Local', icon: Laptop },
  { id: 'folder', label: 'Choose folder', shortLabel: 'Folder', icon: FolderOpen },
  { id: 'github', label: 'GitHub URL', shortLabel: 'GitHub', icon: GitBranch },
  { id: 'snippet', label: 'Paste snippet', shortLabel: 'Snippet', icon: Code2 },
];

const SWARM_DOT_COLORS = ['#4E5BFF', '#84CC16', '#F59E0B', '#06B6D4', '#F43F5E', '#A855F7'];

const DRAFT_KEY = 'probe_codereview_draft_v1';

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

const CODE_CHIPS = [
  { label: 'Secret & env leaks', detail: 'OpenRouter · NVIDIA · Stripe · PEM' },
  { label: 'JWT / SQLi / CORS', detail: 'Auth bypass & wildcard origins' },
  { label: 'Circular imports', detail: 'Cross-file DFS dependency graph' },
  { label: 'Unified .patch fixes', detail: 'One-click Copy Fix Prompt' },
];

function HomeCanvasInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mode = searchParams?.get('mode') === 'code' ? 'code' : 'qa';

  // Code Review mode state
  const [codeTab, setCodeTab] = useState<CodeSourceTab>('computer');
  const [codeValue, setCodeValue] = useState('');
  const [aiEngine, setAiEngine] = useState<'auto' | 'nvidia' | 'openrouter'>('auto');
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

  async function handlePickFolder() {
    if (typeof window !== 'undefined' && window.probeDesktop?.isDesktop) {
      const picked = await window.probeDesktop.pickFolder();
      if (picked) {
        setCodeValue(picked);
        setCodeTab('computer');
        toast.success(`Selected ${picked}`);
      }
      return;
    }
    setCodeTab('folder');
  }

  function handleCodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = codeValue.trim();
    try {
      const draft =
        codeTab === 'github'
          ? { mode: 'github', repoUrl: trimmed, aiProvider: aiEngine, autoRun: true }
          : codeTab === 'snippet'
            ? { mode: 'snippet', code: trimmed, aiProvider: aiEngine, autoRun: true }
            : { mode: 'directory', dirPath: trimmed || '.', aiProvider: aiEngine, autoRun: true };
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage restrictions
    }
    router.push('/app/code-review');
  }

  if (mode === 'code') {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center px-4 sm:px-6 py-10 min-h-[calc(100vh-48px)] overflow-hidden">
        {/* Signature Precision Reticle Dot Field */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-dots opacity-55 [mask-image:radial-gradient(ellipse_62%_58%_at_50%_45%,black_20%,transparent_100%)]"
        />

        {/* Subtle Corner Reticle Marks */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden lg:block absolute top-6 left-6 size-6 border-l border-t border-foreground/15"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none hidden lg:block absolute top-6 right-6 size-6 border-r border-t border-foreground/15"
        />

        <div className="relative z-10 flex w-full max-w-[720px] flex-col items-center gap-6 -mt-2">
          {/* High-Contrast Brand Status Pill */}
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/35 bg-primary/10 px-3.5 py-1 font-mono text-[10.5px] font-medium text-foreground shadow-sm">
            <Sparkles className="size-3 text-primary" />
            <span className="font-bold">AST v2 Static Studio</span>
            <span aria-hidden="true" className="text-foreground/45">·</span>
            <span className="text-foreground/80">Read-only · Local first</span>
          </div>

          <div className="flex flex-col items-center text-center gap-2.5">
            <div className="flex size-12 items-center justify-center rounded-2xl border border-primary/35 bg-primary/10 shadow-sm">
              <ProbeMark size={28} className="text-primary" />
            </div>
            <h1 className="text-[32px] sm:text-[38px] font-semibold tracking-[-0.03em] text-foreground">
              What should we review?
            </h1>
            <p className="text-[13.5px] text-foreground/70 max-w-md">
              Inspect local repos, public GitHub tarballs, PR diffs, or pasted TypeScript snippets — zero full-repo uploads.
            </p>
          </div>

          <div className="w-full max-w-[680px] space-y-4">
            <div>
              <div
                role="tablist"
                aria-label="Code review source"
                className="mx-3 flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-t-[14px] border-2 border-b-0 border-primary/30 bg-secondary px-2 py-1.5 text-[12px]"
              >
                {CODE_TABS.map((tab) => {
                  const active = codeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        if (tab.id === 'folder' && isDesktop) {
                          void handlePickFolder();
                          return;
                        }
                        setCodeTab(tab.id);
                        setCodeValue('');
                      }}
                      className={cn(
                        'inline-flex h-7 flex-1 sm:flex-none shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11.5px] sm:text-[12px] transition-all duration-100',
                        active
                          ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                          : 'text-foreground/75 font-medium hover:text-foreground hover:bg-card/70'
                      )}
                    >
                      <tab.icon className="size-3.5 shrink-0" />
                      <span className="sm:hidden">{tab.shortLabel}</span>
                      <span className="hidden sm:inline">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={handleCodeSubmit}
                className="rounded-[20px] border-2 border-primary/45 bg-card shadow-lift p-4 space-y-3 transition-all focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15"
              >
                {codeTab === 'snippet' ? (
                  <textarea
                    value={codeValue}
                    onChange={(e) => setCodeValue(e.target.value)}
                    rows={3}
                    placeholder="Paste TypeScript, React, or API handler code to audit..."
                    className="w-full resize-none bg-transparent px-1 font-mono text-[13.5px] font-medium leading-relaxed text-foreground outline-hidden placeholder:text-foreground/50"
                  />
                ) : (
                  <input
                    type="text"
                    value={codeValue}
                    onChange={(e) => setCodeValue(e.target.value)}
                    spellCheck={false}
                    placeholder={
                      codeTab === 'github'
                        ? 'https://github.com/owner/repo, .../pull/42, or .../tree/branch/src'
                        : codeTab === 'folder'
                          ? 'Enter local folder path (or click Choose folder in Desktop app)...'
                          : 'Local path (e.g. . or apps/web/src)'
                    }
                    aria-label="Code review target"
                    className="h-10 w-full bg-transparent px-1 font-mono text-[15px] font-medium text-foreground outline-hidden placeholder:font-sans placeholder:text-[14.5px] placeholder:font-normal placeholder:text-foreground/50"
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePickFolder()}
                      aria-label="Attach or pick folder"
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border-strong/75 bg-secondary/70 text-foreground hover:border-primary/50 hover:text-primary transition-colors"
                    >
                      <Plus className="size-4" />
                    </button>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/35 bg-warning/12 px-2.5 py-0.5 text-[11.5px] font-semibold text-warning">
                      <ShieldCheck className="size-3.5" />
                      Read-only review
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={aiEngine}
                      onChange={(e) => setAiEngine(e.target.value as 'auto' | 'nvidia' | 'openrouter')}
                      aria-label="AI review engine"
                      className="h-8 cursor-pointer rounded-full border border-border-strong/70 bg-secondary/70 px-3 text-[12px] font-semibold text-foreground outline-hidden hover:border-primary/50 transition-colors"
                    >
                      <option value="auto">Auto · NIM/OR</option>
                      <option value="nvidia">NVIDIA NIM</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>
                    <button
                      type="submit"
                      aria-label="Open Code Review"
                      className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-all hover:opacity-95 active:scale-95"
                    >
                      <ArrowUp className="size-4.5" />
                    </button>
                  </div>
                </div>
              </form>
            </div>

            {/* Interactive Quick Fill + AST Rule Tags */}
            <CodeReviewQuickBar
              onSelectPreset={(tab, value) => {
                setCodeTab(tab);
                setCodeValue(value);
              }}
            />

            {/* Spotlight Code Review Capabilities Row */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {CODE_CHIPS.map((chip) => (
                <div
                  key={chip.label}
                  onPointerMove={trackPointer}
                  className="probe-spotlight rounded-xl border border-border-strong/75 bg-card px-3.5 py-3 space-y-0.5 shadow-sm transition-colors hover:border-primary/55"
                >
                  <p className="text-[12px] font-semibold text-foreground">{chip.label}</p>
                  <p className="text-[11px] text-foreground/65 leading-snug">{chip.detail}</p>
                </div>
              ))}
            </div>

            <p className="text-center text-[11px] text-muted-foreground">
              Never uploads your full repository · Secrets redacted automatically ·{' '}
              <Link href="/app/code-review" className="hover:text-foreground underline-offset-4 hover:underline">
                Recent reviews
              </Link>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-1 flex-col items-center px-4 sm:px-6 py-9 sm:py-12 min-h-[calc(100vh-48px)] overflow-hidden">
      {/* Signature Probe Precision Drafting Dot Field */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-dots opacity-55 [mask-image:radial-gradient(ellipse_72%_55%_at_50%_26%,black_18%,transparent_100%)]"
      />

      {/* Subtle Corner Reticle Marks — Unmistakable Probe Signature */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden lg:block absolute top-6 left-6 size-6 border-l border-t border-foreground/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none hidden lg:block absolute top-6 right-6 size-6 border-r border-t border-foreground/15"
      />

      <div className="relative z-10 flex w-full max-w-[980px] flex-col items-center space-y-7">
        {/* Live Instrument Telemetry Ribbon */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {activeRuns.length > 0 ? (
            <Link
              href={`/app/live?runId=${encodeURIComponent(activeRuns[0]!.id)}`}
              className="inline-flex h-7 items-center gap-2 rounded-full border border-primary/35 bg-primary/10 px-3 text-[11.5px] font-medium text-foreground hover:bg-primary/15 transition-colors"
            >
              <span className="size-1.5 rounded-full bg-success animate-pulse" />
              <span>{activeRuns.length} swarm running</span>
              <span className="text-primary font-semibold">Watch live →</span>
            </Link>
          ) : (
            <div className="inline-flex h-7 items-center gap-2.5 rounded-full border border-border-strong/80 bg-card px-3.5 font-mono text-[11px] text-foreground/80 shadow-sm">
              <span className="inline-flex items-center -space-x-1" aria-hidden="true">
                {SWARM_DOT_COLORS.map((hex) => (
                  <span
                    key={hex}
                    className="size-2.5 rounded-full ring-1 ring-card"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </span>
              <span className="text-foreground font-bold">6 Bots Armed</span>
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
        </div>

        {/* Hero Title */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <h1 className="text-[34px] sm:text-[42px] font-bold tracking-[-0.035em] leading-[1.06] text-foreground">
            Find what breaks
            <span className="text-primary"> before your users do.</span>
          </h1>
          <p className="text-[14px] text-foreground/75 max-w-xl">
            Drop any URL, <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[12.5px] font-semibold text-foreground">localhost</span> port, GitHub repo/PR, or code snippet — Probe switches engines and exposes hidden mistakes automatically.
          </p>
        </div>

        {/* Probe's Signature Diagnostic Target Bay */}
        <TargetBay runs={runs} />

        {/* Real 4-Tile Telemetry Deck (Avg Score Ring/Sparkline, Findings Bar, Coverage, Quota) */}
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

export default function OverviewPage() {
  return (
    <Suspense fallback={<div className="flex-1 bg-card" />}>
      <HomeCanvasInner />
    </Suspense>
  );
}
