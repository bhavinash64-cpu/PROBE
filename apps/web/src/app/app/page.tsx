'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowUp,
  Code2,
  FolderOpen,
  GitBranch,
  Laptop,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';

import { ProbeMark } from '@/components/probe/logo';
import { TargetBay } from '@/components/probe/target-bay';
import '@/lib/probe/desktop-bridge';
import { useWorkspaceRuns } from '@/lib/probe/queries';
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

const DRAFT_KEY = 'probe_codereview_draft_v1';

function HomeCanvasInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mode = searchParams?.get('mode') === 'code' ? 'code' : 'qa';

  // Code Review mode state
  const [codeTab, setCodeTab] = useState<CodeSourceTab>('computer');
  const [codeValue, setCodeValue] = useState('');
  const [aiEngine, setAiEngine] = useState<'auto' | 'nvidia' | 'openrouter'>('auto');

  const { data: runs = [] } = useWorkspaceRuns();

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
      <div className="flex flex-1 flex-col items-center justify-center px-4 sm:px-6 py-10 min-h-[calc(100vh-48px)]">
        <div className="flex w-full max-w-[700px] flex-col items-center gap-8 -mt-6">
          <div className="flex flex-col items-center text-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl text-muted-foreground/80">
              <ProbeMark size={38} className="text-muted-foreground/85" />
            </div>
            <h1 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.03em] text-foreground">
              What should we review?
            </h1>
            <p className="text-[13px] text-muted-foreground">
              AST v2 engine · 1-request GitHub tarball · zero full-repo uploads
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
            className="rounded-[20px] border border-border bg-card shadow-lift p-3.5 space-y-3 transition-colors focus-within:border-foreground/25"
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
    <div className="flex flex-1 flex-col items-center justify-center px-4 sm:px-6 py-12 min-h-[calc(100vh-48px)]">
      <div className="flex w-full max-w-[720px] flex-col items-center space-y-6 -mt-6">
        {/* Active live run quiet indicator */}
        {activeRuns.length > 0 && (
          <Link
            href={`/app/live?runId=${encodeURIComponent(activeRuns[0]!.id)}`}
            className="inline-flex h-8 items-center gap-2 rounded-full border border-primary/25 bg-primary/8 px-3.5 text-[12px] font-medium text-foreground hover:bg-primary/12 transition-colors"
          >
            <span className="size-1.5 rounded-full bg-lime ring-2 ring-primary/40 animate-pulse" />
            <span>{activeRuns.length} swarm running</span>
            <span className="text-primary">Watch live →</span>
          </Link>
        )}

        {/* Signature Probe Pre-Flight Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <h1 className="text-[30px] sm:text-[34px] font-medium tracking-[-0.025em] text-foreground">
            Lock a target. Find what breaks.
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Drop any URL, <span className="font-mono">localhost</span> port, GitHub repo/PR, or code snippet — Probe switches engines automatically.
          </p>
        </div>

        {/* Probe's Own Signature Diagnostic Target Bay */}
        <TargetBay runs={runs} />

        {/* Quiet 1-line real status footer */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground pt-1">
          <span className="tabular">{completedRuns.length} completed audits</span>
          <span aria-hidden="true">·</span>
          <span className="tabular">
            {averageScore !== null ? `avg ${averageScore}/100` : 'No scores yet'}
          </span>
          <span aria-hidden="true">·</span>
          <Link
            href="/app/billing"
            className="font-medium text-foreground/85 hover:text-primary transition-colors"
          >
            Plan &amp; quotas
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            href="/app/history"
            className="font-medium text-foreground/85 hover:text-primary transition-colors"
          >
            Open Library →
          </Link>
        </div>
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
