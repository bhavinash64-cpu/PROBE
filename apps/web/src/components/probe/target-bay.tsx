'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Code2,
  FolderOpen,
  GitBranch,
  GitPullRequest,
  Globe,
  Plus,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import '@/lib/probe/desktop-bridge';
import { copyTextReliable } from '@/lib/probe/clipboard';
import { stripScheme } from '@/lib/probe/format';
import { validateScanUrl } from '@/lib/probe/url';
import { useVaultState } from '@/lib/probe/vault';
import type { WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

type TargetKind = 'empty' | 'web' | 'localhost' | 'github_repo' | 'github_pr' | 'snippet';
type DepthPreset = 'quick' | 'standard' | 'soak';

const DEPTH_PRESETS: Record<DepthPreset, { label: string; pages: number; actions: number; hint: string }> = {
  quick: { label: 'Quick', pages: 2, actions: 10, hint: '~45s' },
  standard: { label: 'Standard', pages: 5, actions: 24, hint: '~2m' },
  soak: { label: 'Deep', pages: 15, actions: 80, hint: '~4m' },
};

const DRAFT_KEY = 'probe_codereview_draft_v1';

function detectTargetKind(raw: string): TargetKind {
  const s = raw.trim();
  if (!s) return 'empty';
  if (/(?:^|\n)\s*(?:import |export |const |function |class |'use client'|"use client"|<[A-Za-z])/.test(s)) {
    return 'snippet';
  }
  if (/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+/i.test(s)) return 'github_pr';
  if (/github\.com\/[^/\s]+\/[^/\s]+/i.test(s)) return 'github_repo';
  if (/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/i.test(s)) return 'localhost';
  return 'web';
}

const KIND_META: Record<
  TargetKind,
  { badge: string; actionLabel: string; hint: string; icon: typeof Globe; accentClass: string }
> = {
  empty: {
    badge: 'STANDBY',
    actionLabel: 'Lock & Launch',
    hint: 'URL · localhost · GitHub repo · PR · code',
    icon: Radio,
    accentClass: 'text-muted-foreground',
  },
  web: {
    badge: 'WEB TARGET',
    actionLabel: 'Launch 6-Agent Swarm',
    hint: 'Site Brain · Security Audit · Visual Depth · 3 viewports',
    icon: Globe,
    accentClass: 'text-primary',
  },
  localhost: {
    badge: 'LOCALHOST',
    actionLabel: 'Copy CLI Command',
    hint: 'Zero-tunnel local runner · reads local repo',
    icon: Terminal,
    accentClass: 'text-warning',
  },
  github_repo: {
    badge: 'GITHUB TARBALL',
    actionLabel: 'Stream & Roast Repo',
    hint: '1-request .tar.gz · up to 250 files · AST v2',
    icon: GitBranch,
    accentClass: 'text-success',
  },
  github_pr: {
    badge: 'PR DIFF',
    actionLabel: 'Audit PR Changes',
    hint: 'Scoped head tarball · changed files only',
    icon: GitPullRequest,
    accentClass: 'text-success',
  },
  snippet: {
    badge: 'CODE SNIPPET',
    actionLabel: 'Run AST Analysis',
    hint: 'Zero upload · line-by-line security & React checks',
    icon: Code2,
    accentClass: 'text-primary',
  },
};

function scoreDotColor(score: number | null): string {
  if (score === null) return 'bg-muted-foreground/50';
  if (score >= 85) return 'bg-success';
  if (score >= 65) return 'bg-warning';
  return 'bg-destructive';
}

export function TargetBay({ runs }: { runs: WorkspaceRun[] }) {
  const router = useRouter();
  const { vault } = useVaultState();
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [depth, setDepth] = useState<DepthPreset>('standard');
  const [error, setError] = useState<string | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);

  // Sync Target Bay entered text across Browser <-> Probe Desktop for the same user
  useEffect(() => {
    const loadDraft = () => {
      try {
        const saved = window.localStorage.getItem('probe_target_draft_v1');
        if (typeof saved === 'string' && saved.length > 0) setValue(saved);
      } catch {
        // ignore
      }
    };
    loadDraft();
    window.addEventListener('probe-sync-applied', loadDraft);
    return () => window.removeEventListener('probe-sync-applied', loadDraft);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem('probe_target_draft_v1', value);
        window.dispatchEvent(new Event('probe-local-changed'));
      } catch {
        // ignore
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [value]);

  const kind = useMemo(() => detectTargetKind(value), [value]);
  const meta = KIND_META[kind];
  const KindIcon = meta.icon;

  const localCliCommand = useMemo(() => {
    const clean = value.trim() || 'http://localhost:3000';
    const full = /^https?:\/\//i.test(clean) ? clean : `http://${clean}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `node packages/cli/dist/index.js scan ${full} --stress --repo . --upload ${origin}`;
  }, [value]);

  const recentDials = useMemo(() => {
    const hidden = new Set([...vault.archivedRunIds, ...vault.lockedRunIds]);
    const seen = new Set<string>();
    const list: Array<{ label: string; url: string; score: number | null }> = [];
    for (const r of runs) {
      if (hidden.has(r.id)) continue;
      const label = stripScheme(r.targetUrl).replace(/\/$/, '');
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ label, url: r.targetUrl, score: r.overallScore });
      if (list.length >= 3) break;
    }
    return list;
  }, [runs, vault.archivedRunIds, vault.lockedRunIds]);

  async function pasteFromClipboard() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        toast.info('Clipboard is empty');
        return;
      }
      setValue(text);
      setError(null);
      toast.success('Target loaded from clipboard');
    } catch {
      toast.error('Clipboard permission unavailable — paste directly with Ctrl+V');
    }
  }

  function handleLaunch(e: React.FormEvent) {
    e.preventDefault();
    const raw = value.trim();
    if (!raw) {
      setError('Aim at a public URL, localhost:3000, GitHub repo/PR, or paste code.');
      return;
    }

    if (kind === 'localhost') {
      void copyTextReliable(localCliCommand).then((ok) => {
        if (ok) toast.success('Copied zero-tunnel localhost CLI command');
        else toast.error('Copy failed');
      });
      return;
    }

    if (kind === 'github_repo' || kind === 'github_pr') {
      try {
        window.sessionStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ mode: 'github', repoUrl: raw.startsWith('http') ? raw : `https://${raw}` })
        );
      } catch {
        // ignore storage errors
      }
      router.push('/app/code-review');
      return;
    }

    if (kind === 'snippet') {
      try {
        window.sessionStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ mode: 'snippet', code: raw })
        );
      } catch {
        // ignore storage errors
      }
      router.push('/app/code-review');
      return;
    }

    const check = validateScanUrl(raw);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    const preset = DEPTH_PRESETS[depth];
    router.push(
      `/app/live?url=${encodeURIComponent(check.url)}&maxPages=${preset.pages}&maxActions=${preset.actions}${depth === 'soak' ? '&deepSoak=1' : ''}`
    );
  }

  const preflightItems =
    kind === 'github_repo' || kind === 'github_pr'
      ? ['1-Request Tarball', 'Zip-Bomb Guard', 'AST v2 Engine', 'Cross-File Graph']
      : kind === 'localhost'
        ? ['Zero Tunnel', 'Local Repo Map', 'Secret Redaction', 'Stress Ready']
        : kind === 'snippet'
          ? ['Zero Upload', 'Multi-Line AST', 'React Hook Audit', 'Unified .patch']
          : ['Site Brain', 'Security Audit', 'Visual Depth', 'SSRF Guard'];

  const isLocked = focused || kind !== 'empty';

  return (
    <div className="w-full max-w-[720px] space-y-3">
      {/* Signature Probe Corner-Bracket Locking Target Bay */}
      <form
        onSubmit={handleLaunch}
        className={cn(
          'group relative rounded-[20px] border-2 bg-card shadow-lift transition-all duration-150',
          error
            ? 'border-destructive ring-2 ring-destructive/20'
            : isLocked
              ? 'border-primary ring-4 ring-primary/15'
              : 'border-primary/45 hover:border-primary/75'
        )}
      >
        {/* Four Signature Geometric Corner Scanning Brackets */}
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -left-[2px] -top-[2px] size-5 rounded-tl-[20px] border-l-[3px] border-t-[3px] transition-colors duration-150',
            error ? 'border-destructive' : 'border-primary'
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -right-[2px] -top-[2px] size-5 rounded-tr-[20px] border-r-[3px] border-t-[3px] transition-colors duration-150',
            error ? 'border-destructive' : 'border-primary'
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -bottom-[2px] -left-[2px] size-5 rounded-bl-[20px] border-b-[3px] border-l-[3px] transition-colors duration-150',
            error ? 'border-destructive' : 'border-primary'
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -bottom-[2px] -right-[2px] size-5 rounded-br-[20px] border-b-[3px] border-r-[3px] transition-colors duration-150',
            error ? 'border-destructive' : 'border-primary'
          )}
        />

        {/* Top Telemetry Rail inside the Bay */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-[18px] border-b border-border/80 bg-secondary/55 px-4 py-2 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase',
                kind === 'localhost'
                  ? 'border-warning/35 bg-warning/15 text-warning'
                  : kind === 'github_repo' || kind === 'github_pr'
                    ? 'border-success/35 bg-success/15 text-success'
                    : 'border-primary/35 bg-primary/15 text-primary'
              )}
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  kind === 'localhost'
                    ? 'bg-warning'
                    : kind === 'github_repo' || kind === 'github_pr'
                      ? 'bg-success'
                      : 'bg-primary animate-pulse'
                )}
              />
              {meta.badge}
            </span>
            <span className="hidden sm:inline text-foreground/75 font-medium truncate">
              {meta.hint}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void pasteFromClipboard()}
              aria-label="Paste target from clipboard"
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border-strong/70 bg-card px-2 font-mono text-[10px] font-semibold text-foreground/85 hover:border-primary/50 hover:text-primary transition-colors"
            >
              <ClipboardPaste className="size-3" /> Paste
            </button>
          </div>
        </div>

        {/* Main Input Bay */}
        <div className="flex items-start gap-3 px-4 py-3.5">
          <div
            className={cn(
              'mt-1 flex size-9 shrink-0 items-center justify-center rounded-xl border',
              kind === 'localhost'
                ? 'border-warning/35 bg-warning/15 text-warning'
                : kind === 'github_repo' || kind === 'github_pr'
                  ? 'border-success/35 bg-success/15 text-success'
                  : 'border-primary/35 bg-primary/12 text-primary'
            )}
          >
            <KindIcon className="size-4.5" />
          </div>

          {kind === 'snippet' ? (
            <textarea
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              rows={4}
              spellCheck={false}
              placeholder="Paste code to inspect..."
              aria-label="Target URL, GitHub repo, or code snippet"
              className="min-w-0 flex-1 resize-none bg-transparent py-1 font-mono text-[13.5px] font-medium leading-relaxed text-foreground outline-hidden placeholder:text-foreground/45"
            />
          ) : (
            <input
              type="text"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              spellCheck={false}
              autoComplete="off"
              placeholder="https://your-app.com · localhost · github.com/owner/repo"
              aria-label="Target URL, GitHub repo, or code snippet"
              className="h-11 min-w-0 flex-1 bg-transparent font-mono text-[14.5px] sm:text-[15px] font-medium text-foreground outline-hidden placeholder:font-sans placeholder:text-[13.5px] sm:placeholder:text-[14.5px] placeholder:font-normal placeholder:text-foreground/50"
            />
          )}
        </div>

        {/* Bottom Launch & Depth Control Rail */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/80 bg-secondary/50 px-3.5 py-2.5 rounded-b-[18px]">
          <div className="flex flex-wrap items-center gap-2">
            <Popover open={plusOpen} onOpenChange={setPlusOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Quick target presets"
                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border-strong/80 bg-card text-foreground hover:border-primary/50 hover:text-primary transition-colors shadow-sm"
                >
                  <Plus className="size-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setValue('https://orm.drizzle.team');
                    setError(null);
                    setPlusOpen(false);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-foreground hover:bg-secondary"
                >
                  <Sparkles className="size-4 text-primary" />
                  <span>Demo: orm.drizzle.team</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setValue('https://github.com/bhavinash64-cpu/PROBE');
                    setError(null);
                    setPlusOpen(false);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-foreground hover:bg-secondary"
                >
                  <GitBranch className="size-4 text-success" />
                  <span>Roast Probe GitHub repo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setValue('http://localhost:3000');
                    setError(null);
                    setPlusOpen(false);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-foreground hover:bg-secondary"
                >
                  <Terminal className="size-4 text-warning" />
                  <span>Audit localhost via CLI</span>
                </button>
                <Link
                  href="/app/code-review"
                  onClick={() => setPlusOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-foreground hover:bg-secondary"
                >
                  <FolderOpen className="size-4 text-muted-foreground" />
                  <span>Open local folder reviewer</span>
                </Link>
                <Link
                  href="/app/new-scan"
                  onClick={() => setPlusOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-foreground hover:bg-secondary"
                >
                  <SlidersHorizontal className="size-4 text-muted-foreground" />
                  <span>Full scan configuration</span>
                </Link>
              </PopoverContent>
            </Popover>

            {/* Show Depth Selector for Web/Empty targets */}
            {(kind === 'empty' || kind === 'web') && (
              <div className="inline-flex items-center rounded-lg border border-border-strong/75 bg-card p-0.5 text-[11.5px] shadow-sm">
                {(Object.keys(DEPTH_PRESETS) as DepthPreset[]).map((key) => {
                  const p = DEPTH_PRESETS[key];
                  const active = depth === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDepth(key)}
                      className={cn(
                        'cursor-pointer rounded-md px-2.5 py-1 transition-all',
                        active
                          ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                          : 'text-foreground/75 font-medium hover:text-foreground hover:bg-secondary/70'
                      )}
                    >
                      {p.label}
                      <span className={cn('hidden sm:inline ml-1 font-mono text-[9.5px]', active ? 'opacity-90' : 'opacity-65')}>
                        {p.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {(kind === 'github_repo' || kind === 'github_pr' || kind === 'snippet') && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-success/35 bg-success/12 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-success">
                <ShieldCheck className="size-3.5" />
                Read-only · Secrets redacted
              </span>
            )}
          </div>

          <button
            type="submit"
            className={cn(
              'inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold shadow-sm transition-all hover:opacity-95 active:scale-[0.98]',
              kind === 'github_repo' || kind === 'github_pr'
                ? 'bg-foreground text-background'
                : 'bg-primary text-primary-foreground'
            )}
          >
            {kind === 'localhost' ? (
              <ClipboardCopy className="size-3.5" />
            ) : null}
            <span>{meta.actionLabel}</span>
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="text-center text-[12px] text-destructive">
          {error}
        </p>
      )}

      {/* Copyable Zero-Tunnel CLI Drawer when localhost is aimed */}
      {kind === 'localhost' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/5 px-3.5 py-2.5 text-xs">
          <code className="truncate font-mono text-[11px] text-foreground">{localCliCommand}</code>
          <button
            type="button"
            onClick={() => {
              void copyTextReliable(localCliCommand).then((ok) => {
                if (ok) toast.success('Copied CLI command');
                else toast.error('Copy failed');
              });
            }}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium text-warning hover:underline"
          >
            <Check className="size-3" /> Copy
          </button>
        </div>
      )}

      {/* Pre-Flight Readiness Strip — Signature Probe Instrument Feel */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center gap-1.5 pt-0.5 font-mono text-[10.5px]">
        {preflightItems.map((item) => (
          <span
            key={item}
            className="inline-flex items-center justify-center gap-1 rounded-full border border-border-strong/65 bg-card px-2.5 py-0.5 font-medium text-foreground/85"
          >
            <span className="text-success font-bold">✓</span>
            <span>{item}</span>
          </span>
        ))}
      </div>

      {/* Quick-Dial Recent Targets (real Neon PG data only) */}
      {recentDials.length > 0 && kind === 'empty' && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground/65 mr-1">
            Quick aim:
          </span>
          {recentDials.map((d) => (
            <button
              key={d.url}
              type="button"
              onClick={() => {
                setValue(d.url);
                setError(null);
              }}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border-strong/75 bg-card px-3 font-mono text-[11px] font-medium text-foreground hover:border-primary/60 hover:bg-primary/8 transition-colors shadow-sm"
            >
              <span className={cn('size-1.5 rounded-full', scoreDotColor(d.score))} />
              <span className="max-w-[170px] truncate">{d.label}</span>
              {d.score !== null && (
                <span className="tabular text-[10.5px] font-semibold text-foreground/75">{d.score}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
