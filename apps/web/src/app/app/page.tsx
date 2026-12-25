'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowUp,
  ArrowUpRight,
  Code2,
  Eye,
  FolderOpen,
  GitBranch,
  Globe,
  Plus,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { trackPointer } from '@/components/probe/fx';
import { CodeReviewQuickBar } from '@/components/probe/instrument-elements';
import { ProbeMark } from '@/components/probe/logo';
import { ScoreRing } from '@/components/probe/primitives';
import { TargetBay } from '@/components/probe/target-bay';
import '@/lib/probe/desktop-bridge';
import {
  prepareFolderUpload,
  type PreparedFolderUpload,
} from '@/lib/probe/folder-upload';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import { useWorkspaceHealth, useWorkspaceRuns } from '@/lib/probe/queries';
import { useVaultState } from '@/lib/probe/vault';
import type { WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

type CodeSourceTab = 'folder' | 'github' | 'snippet';

const CODE_TABS: Array<{
  id: CodeSourceTab;
  label: string;
  shortLabel: string;
  icon: typeof Globe;
}> = [
  { id: 'folder', label: 'Local folder', shortLabel: 'Folder', icon: FolderOpen },
  { id: 'github', label: 'GitHub URL', shortLabel: 'GitHub', icon: GitBranch },
  { id: 'snippet', label: 'Paste snippet', shortLabel: 'Snippet', icon: Code2 },
];

const SWARM_DOT_COLORS = ['#4E5BFF', '#84CC16', '#F59E0B', '#06B6D4', '#F43F5E', '#A855F7'];

const DRAFT_KEY = 'probe_codereview_draft_v1';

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
  const [codeTab, setCodeTab] = useState<CodeSourceTab>('folder');
  const [codeValue, setCodeValue] = useState('');
  const [aiEngine, setAiEngine] = useState<'auto' | 'groq' | 'nvidia' | 'openrouter'>('auto');
  const [isDesktop, setIsDesktop] = useState(false);
  const [uploadedFolder, setUploadedFolder] = useState<PreparedFolderUpload | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setIsDesktop(Boolean(typeof window !== 'undefined' && window.probeDesktop?.isDesktop));
  }, []);

  const { data: runs = [] } = useWorkspaceRuns();
  const { data: health = null } = useWorkspaceHealth();
  const { vault } = useVaultState();

  const visibleRuns = useMemo(() => {
    const hidden = new Set([...vault.archivedRunIds, ...vault.lockedRunIds]);
    return runs.filter((r) => !hidden.has(r.id));
  }, [runs, vault.archivedRunIds, vault.lockedRunIds]);

  const completedRuns = useMemo(() => visibleRuns.filter((r) => r.status === 'completed'), [visibleRuns]);
  const latestThreeRuns = useMemo(() => completedRuns.slice(0, 3), [completedRuns]);
  const activeRuns = useMemo(
    () => visibleRuns.filter((r) => r.status === 'running' || r.status === 'queued'),
    [visibleRuns]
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

  async function handlePickFolder() {
    if (typeof window !== 'undefined' && window.probeDesktop?.isDesktop) {
      const picked = await window.probeDesktop.pickFolder();
      if (picked) {
        setUploadedFolder(null);
        setCodeValue(picked);
        setCodeTab('folder');
        toast.success(`Selected ${picked}`);
      }
      return;
    }
    setCodeTab('folder');
    folderInputRef.current?.click();
  }

  async function handleBrowserFolderSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const prepared = await prepareFolderUpload(fileList);
    if (!prepared.ok) {
      toast.error(prepared.error);
      return;
    }
    setUploadedFolder(prepared);
    setCodeValue(`${prepared.targetName} (${prepared.files.length} files)`);
    setCodeTab('folder');
    toast.success(
      `Loaded ${prepared.files.length} source files (${(prepared.totalBytes / 1024 / 1024).toFixed(2)} MB / 15 MB max)`
    );
  }

  function handleCodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = codeValue.trim();
    if (codeTab === 'folder' && uploadedFolder) {
      (window as unknown as { __probePendingFolderUpload?: PreparedFolderUpload }).__probePendingFolderUpload =
        uploadedFolder;
      try {
        window.sessionStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ mode: 'files', aiProvider: aiEngine, autoRun: true })
        );
      } catch {
        // ignore
      }
      router.push('/app/code-review');
      return;
    }
    if (codeTab === 'folder' && !isDesktop && !trimmed) {
      folderInputRef.current?.click();
      return;
    }
    try {
      const ghUrl =
        codeTab === 'github'
          ? trimmed.startsWith('http')
            ? trimmed
            : trimmed.startsWith('github.com/')
              ? `https://${trimmed}`
              : /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/.test(trimmed)
                ? `https://github.com/${trimmed}`
                : trimmed
          : trimmed;
      const draft =
        codeTab === 'github'
          ? { mode: 'github', repoUrl: ghUrl, aiProvider: aiEngine, autoRun: true }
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
            <div className="space-y-2.5">
              <div className="flex justify-center sm:justify-start">
                <div
                  role="tablist"
                  aria-label="Code review source"
                  className="inline-flex items-center gap-1 rounded-xl border border-border-strong/70 bg-secondary/85 p-1 text-[12px]"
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
                          setCodeTab(tab.id);
                          setCodeValue('');
                        }}
                        className={cn(
                          'inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 sm:px-3 text-[11.5px] sm:text-[12px] transition-all duration-100',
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
                  <div className="flex items-center gap-2">
                    <input
                      ref={(el) => {
                        folderInputRef.current = el;
                        if (el) {
                          el.setAttribute('webkitdirectory', '');
                          el.setAttribute('directory', '');
                        }
                      }}
                      type="file"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        void handleBrowserFolderSelected(e.target.files);
                        e.currentTarget.value = '';
                      }}
                    />
                    <input
                      type="text"
                      value={codeValue}
                      readOnly={Boolean(uploadedFolder)}
                      onChange={(e) => {
                        setUploadedFolder(null);
                        setCodeValue(e.target.value);
                      }}
                      spellCheck={false}
                      placeholder={
                        codeTab === 'github'
                          ? 'https://github.com/owner/repo or owner/repo...'
                          : isDesktop
                            ? 'Local folder path (or click Browse / +)...'
                            : 'Click Browse / + to upload folder (max 15 MB, no zips)...'
                      }
                      aria-label="Code review target"
                      className="h-10 min-w-0 flex-1 bg-transparent px-1 font-mono text-[15px] font-medium text-foreground outline-hidden placeholder:font-sans placeholder:text-[14.5px] placeholder:font-normal placeholder:text-foreground/50"
                    />
                    {uploadedFolder && (
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedFolder(null);
                          setCodeValue('');
                        }}
                        aria-label="Clear uploaded folder"
                        className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                    {codeTab === 'folder' && (
                      <button
                        type="button"
                        onClick={() => void handlePickFolder()}
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-secondary px-2.5 text-[11.5px] font-semibold text-foreground hover:border-primary/50 hover:text-primary transition-colors"
                      >
                        <FolderOpen className="size-3.5" /> {isDesktop ? 'Browse' : 'Upload Folder'}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                  <div className="flex items-center gap-2">
                    {codeTab === 'folder' && (
                      <button
                        type="button"
                        onClick={() => void handlePickFolder()}
                        aria-label="Attach or pick folder"
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-border-strong/75 bg-secondary/70 text-foreground hover:border-primary/50 hover:text-primary transition-colors"
                      >
                        <Plus className="size-4" />
                      </button>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/35 bg-warning/12 px-2.5 py-0.5 text-[11.5px] font-semibold text-warning">
                      <ShieldCheck className="size-3.5" />
                      Read-only review
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={aiEngine}
                      onChange={(e) => setAiEngine(e.target.value as 'auto' | 'groq' | 'nvidia' | 'openrouter')}
                      aria-label="AI review engine"
                      className="h-8 cursor-pointer rounded-full border border-border-strong/70 bg-secondary/70 px-3 text-[12px] font-semibold text-foreground outline-hidden hover:border-primary/50 transition-colors"
                    >
                      <option value="auto">Auto · Fast/Deep</option>
                      <option value="groq">Groq · 120B Fast</option>
                      <option value="nvidia">NVIDIA NIM · 10x</option>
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
                setCodeTab(tab === 'github' ? 'github' : 'folder');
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
    <div className="relative flex flex-1 flex-col items-center justify-center px-4 sm:px-6 py-10 min-h-[calc(100vh-48px)] overflow-hidden">
      {/* Signature Probe Precision Drafting Dot Field */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-dots opacity-55 [mask-image:radial-gradient(ellipse_68%_56%_at_50%_45%,black_18%,transparent_100%)]"
      />

      <div className="relative z-10 flex w-full max-w-[820px] flex-col items-center space-y-6">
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
            <Link
              href="/app/analyse"
              className="inline-flex h-7 items-center gap-2.5 rounded-full border border-border-strong/80 bg-card px-3.5 font-mono text-[11px] text-foreground/80 shadow-sm hover:border-primary/50 transition-colors"
            >
              <span className="inline-flex items-center -space-x-1" aria-hidden="true">
                {SWARM_DOT_COLORS.map((hex) => (
                  <span
                    key={hex}
                    className="size-2.5 rounded-full ring-1 ring-card"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </span>
              <span className="text-foreground font-bold">6 Bots Ready</span>
              <span aria-hidden="true" className="text-foreground/35">·</span>
              <span className="inline-flex items-center gap-1 font-semibold">
                <span
                  className={cn(
                    'size-1.5 rounded-full',
                    health?.database === 'connected'
                      ? 'bg-success'
                      : health
                        ? 'bg-warning'
                        : 'bg-muted-foreground/40'
                  )}
                />
                {health?.database === 'connected' ? 'Synced' : health ? 'Local' : 'Checking'}
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-foreground/35">·</span>
              <span className="hidden sm:inline tabular font-medium">
                {completedRuns.length} audits{averageScore !== null ? ` · avg ${averageScore}` : ''}
              </span>
            </Link>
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

        {/* Sleek Google-clean Capabilities Bar */}
        <div className="w-full max-w-[760px] grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 pt-1">
          {[
            { href: '/app/new-scan', icon: Globe, title: '6-Bot Swarm', sub: 'Links, forms & crashes', accent: 'bg-primary/12 text-primary border-primary/25' },
            { href: '/app/fixes', icon: ShieldCheck, title: 'Vibe & Security', sub: 'CSP, secrets & dead UI', accent: 'bg-warning/12 text-warning border-warning/30' },
            { href: '/app/history?tab=compare', icon: Eye, title: 'Mistake Circles', sub: 'Annotated screenshots', accent: 'bg-destructive/10 text-destructive border-destructive/25' },
            { href: '/app?mode=code', icon: Code2, title: 'Deep AST Review', sub: '32-file AI & .patch', accent: 'bg-success/12 text-success border-success/25' },
          ].map((tile) => (
            <Link
              key={tile.title}
              href={tile.href}
              onPointerMove={trackPointer}
              className="probe-spotlight group flex items-center gap-2.5 rounded-xl border border-border-strong/65 bg-card/95 px-3 py-2.5 shadow-soft transition-all hover:border-primary/60 hover:bg-card"
            >
              <span className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors group-hover:scale-105', tile.accent)}>
                <tile.icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[12px] font-semibold text-foreground">{tile.title}</p>
                <p className="truncate text-[10.5px] text-muted-foreground">{tile.sub}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Compact Latest Scorecards Strip (only renders when real completed scans exist) */}
        {latestThreeRuns.length > 0 && (
          <div className="w-full max-w-[760px] space-y-2 pt-1">
            <div className="flex items-center justify-between px-1">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Recent Scorecards
              </span>
              <Link
                href="/app/analyse"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
              >
                Open Analytics <ArrowUpRight className="size-3" />
              </Link>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {latestThreeRuns.map((run) => (
                <Link
                  key={run.id}
                  href={`/app/reports/${encodeURIComponent(run.id)}`}
                  onPointerMove={trackPointer}
                  className="probe-spotlight group flex items-center gap-3 rounded-xl border border-border-strong/65 bg-card/90 px-3 py-2.5 shadow-soft transition-all hover:border-primary/50"
                >
                  <ScoreRing score={run.overallScore} size={34} stroke={3.5} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[11.5px] font-medium text-foreground group-hover:text-primary transition-colors">
                      {stripScheme(run.targetUrl).replace(/\/$/, '')}
                    </p>
                    <p className="truncate font-mono text-[9.5px] text-muted-foreground">
                      {formatDateTime(run.startedAt)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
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
