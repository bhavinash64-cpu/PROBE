'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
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

import { ProbeMark } from '@/components/probe/logo';
import { TargetBay } from '@/components/probe/target-bay';
import '@/lib/probe/desktop-bridge';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import { useWorkspaceHealth, useWorkspaceRuns } from '@/lib/probe/queries';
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

function scoreToneClasses(score: number | null): string {
  if (score === null) return 'border-border bg-secondary text-muted-foreground';
  if (score >= 85) return 'border-success/30 bg-success/10 text-success';
  if (score >= 60) return 'border-warning/30 bg-warning/10 text-warning';
  return 'border-destructive/30 bg-destructive/10 text-destructive';
}

function HomeCanvasInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mode = searchParams?.get('mode') === 'code' ? 'code' : 'qa';

  // Code Review mode state
  const [codeTab, setCodeTab] = useState<CodeSourceTab>('computer');
  const [codeValue, setCodeValue] = useState('');
  const [aiEngine, setAiEngine] = useState<'auto' | 'nvidia' | 'openrouter'>('auto');

  const { data: runs = [] } = useWorkspaceRuns();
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
  const latestThreeRuns = useMemo(() => completedRuns.slice(0, 3), [completedRuns]);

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

        <div className="relative z-10 flex w-full max-w-[720px] flex-col items-center gap-7 -mt-4">
          {/* Quiet Brand Status Pill */}
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/90 px-3 py-1 font-mono text-[10.5px] text-muted-foreground shadow-soft">
            <Sparkles className="size-3 text-primary" />
            <span className="text-foreground font-medium">AST v2 Static Studio</span>
            <span aria-hidden="true">·</span>
            <span>Read-only · Local first</span>
          </div>

          <div className="flex flex-col items-center text-center gap-2.5">
            <div className="flex size-12 items-center justify-center rounded-2xl border border-border bg-card shadow-soft">
              <ProbeMark size={28} className="text-foreground" />
            </div>
            <h1 className="text-[30px] sm:text-[36px] font-semibold tracking-[-0.03em] text-foreground">
              What should we review?
            </h1>
            <p className="text-[13px] text-muted-foreground max-w-md">
              Inspect local repos, public GitHub tarballs, PR diffs, or pasted TypeScript snippets — zero full-repo uploads.
            </p>
          </div>

          <div className="w-full max-w-[680px]">
            <div
              role="tablist"
              aria-label="Code review source"
              className="mx-3 flex items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-t-[14px] border border-b-0 border-border/70 bg-secondary/75 px-1.5 py-1.5 text-[12px]"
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
                      if (tab.id === 'folder' && typeof window !== 'undefined' && window.probeDesktop?.isDesktop) {
                        void handlePickFolder();
                        return;
                      }
                      setCodeTab(tab.id);
                      setCodeValue('');
                    }}
                    className={cn(
                      'inline-flex h-7 flex-1 sm:flex-none shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 sm:px-2.5 text-[11px] sm:text-[12px] font-medium transition-colors duration-100',
                      active
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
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
              className="rounded-[20px] border border-border bg-card shadow-lift p-3.5 space-y-3 transition-colors focus-within:border-primary/45"
            >
              {codeTab === 'snippet' ? (
                <textarea
                  value={codeValue}
                  onChange={(e) => setCodeValue(e.target.value)}
                  rows={3}
                  placeholder="Paste TypeScript, React, or API handler code to audit..."
                  className="w-full resize-none bg-transparent px-1 font-mono text-[13px] leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground"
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
                  className="h-9 w-full bg-transparent px-1 text-[14px] text-foreground outline-hidden placeholder:text-muted-foreground"
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePickFolder()}
                    aria-label="Attach or pick folder"
                    className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                  >
                    <Plus className="size-4" />
                  </button>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-warning">
                    <ShieldCheck className="size-3.5" />
                    Read-only review
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={aiEngine}
                    onChange={(e) => setAiEngine(e.target.value as 'auto' | 'nvidia' | 'openrouter')}
                    aria-label="AI review engine"
                    className="h-7 cursor-pointer rounded-full bg-transparent px-2 text-[12px] font-medium text-muted-foreground outline-hidden hover:bg-secondary hover:text-foreground transition-colors"
                  >
                    <option value="auto">Auto · NIM/OR</option>
                    <option value="nvidia">NVIDIA NIM</option>
                    <option value="openrouter">OpenRouter</option>
                  </select>
                  <button
                    type="submit"
                    aria-label="Open Code Review"
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    <ArrowUp className="size-4" />
                  </button>
                </div>
              </div>
            </form>

            {/* Compact Code Review Capabilities Row */}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CODE_CHIPS.map((chip) => (
                <div
                  key={chip.label}
                  className="rounded-xl border border-border/75 bg-card/85 px-3 py-2.5 space-y-0.5"
                >
                  <p className="text-[11.5px] font-semibold text-foreground">{chip.label}</p>
                  <p className="text-[10.5px] text-muted-foreground leading-snug">{chip.detail}</p>
                </div>
              ))}
            </div>

            <p className="mt-3 text-center text-[11px] text-muted-foreground">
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
    <div className="relative flex flex-1 flex-col items-center px-4 sm:px-6 py-10 sm:py-14 min-h-[calc(100vh-48px)] overflow-hidden">
      {/* Signature Probe Precision Drafting Dot Field */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-dots opacity-55 [mask-image:radial-gradient(ellipse_68%_55%_at_50%_30%,black_18%,transparent_100%)]"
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

      <div className="relative z-10 flex w-full max-w-[820px] flex-col items-center space-y-7">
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
            <div className="inline-flex h-7 items-center gap-2.5 rounded-full border border-border bg-card/90 px-3 font-mono text-[10.5px] text-muted-foreground shadow-soft">
              <span className="inline-flex items-center -space-x-1" aria-hidden="true">
                {SWARM_DOT_COLORS.map((hex) => (
                  <span
                    key={hex}
                    className="size-2 rounded-full ring-1 ring-card"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </span>
              <span className="text-foreground font-medium">6 Bots Armed</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <span
                  className={cn(
                    'size-1.5 rounded-full',
                    health?.database === 'connected' ? 'bg-success' : 'bg-warning'
                  )}
                />
                {health?.database === 'connected' ? 'Synced' : 'Local'}
              </span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline tabular">
                {completedRuns.length} audits{averageScore !== null ? ` · avg ${averageScore}` : ''}
              </span>
            </div>
          )}
        </div>

        {/* Hero Title with Crisp Probe Mark */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <h1 className="text-[32px] sm:text-[40px] font-semibold tracking-[-0.035em] leading-[1.08] text-foreground">
            Find what breaks
            <span className="text-primary"> before your users do.</span>
          </h1>
          <p className="text-[13.5px] text-muted-foreground max-w-xl">
            Drop any URL, <span className="font-mono text-foreground/85">localhost</span> port, GitHub repo/PR, or code snippet — Probe switches engines and exposes hidden mistakes automatically.
          </p>
        </div>

        {/* Probe's Signature Diagnostic Target Bay */}
        <TargetBay runs={runs} />

        {/* 4-Card Signature Capability Bento (Real Destinations, Zero Clutter) */}
        <section aria-label="Probe diagnostic modules" className="w-full grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 pt-2">
          {CAPABILITY_TILES.map((tile) => (
            <Link
              key={tile.title}
              href={tile.href}
              className="group flex flex-col justify-between rounded-xl border border-border bg-card/90 p-3.5 transition-all duration-150 hover:border-foreground/25 hover:bg-card shadow-soft"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex size-7 items-center justify-center rounded-lg border border-border bg-secondary/70 text-foreground group-hover:border-primary/35 group-hover:text-primary transition-colors">
                    <tile.icon className="size-3.5" />
                  </span>
                  <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {tile.badge}
                  </span>
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-foreground">{tile.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    {tile.desc}
                  </p>
                </div>
              </div>
              <span className="mt-2.5 inline-flex items-center gap-1 font-mono text-[10px] font-medium text-muted-foreground group-hover:text-primary transition-colors">
                Open <ArrowRight className="size-2.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </section>

        {/* Real Latest Scorecards Strip (only shown when real completed scans exist) */}
        {latestThreeRuns.length > 0 && (
          <section aria-label="Latest audit scorecards" className="w-full space-y-2.5 pt-1">
            <div className="flex items-center justify-between px-0.5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Latest Scorecards
              </p>
              <Link
                href="/app/history"
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                All reports <ArrowUpRight className="size-3" />
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {latestThreeRuns.map((run) => (
                <Link
                  key={run.id}
                  href={`/app/reports/${encodeURIComponent(run.id)}`}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card/90 px-3.5 py-3 transition-all hover:border-foreground/25 hover:bg-card shadow-soft"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate font-mono text-[12px] font-medium text-foreground group-hover:text-primary transition-colors">
                      {stripScheme(run.targetUrl).replace(/\/$/, '')}
                    </p>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                      {run.executionMode.replace('_', ' ')} · {formatDateTime(run.startedAt)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'tabular shrink-0 rounded-lg border px-2 py-1 font-mono text-[12px] font-semibold',
                      scoreToneClasses(run.overallScore)
                    )}
                  >
                    {run.overallScore ?? '—'}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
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
