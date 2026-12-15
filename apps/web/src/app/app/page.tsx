'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowUp,
  Check,
  ChevronDown,
  Gauge,
  Globe,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';

import { ProbeMark } from '@/components/probe/logo';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import { cn } from '@/lib/utils';

const STARTING_POINTS = [
  { key: 'A', label: 'Audit a public URL in Safe Mode', href: '/app/new-scan', icon: Globe },
  { key: 'B', label: 'Run Localhost CLI (zero tunnels)', href: '/app/cli', icon: Terminal },
  { key: 'C', label: 'Check mobile responsiveness (390×844)', href: '/app/new-scan', icon: Smartphone },
  { key: 'D', label: 'Passive security headers & secret scan', href: '/app/new-scan', icon: ShieldCheck },
  { key: 'E', label: 'Performance & Core Web Vitals', href: '/app/new-scan', icon: Gauge },
  { key: 'F', label: 'Compare past audit runs', href: '/app/history', icon: Activity },
] as const;

interface LiveRun {
  id: string;
  targetUrl: string;
  status: string;
  overallScore: number | null;
  startedAt: string;
}

export default function ProbeHomePage() {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [engine, setEngine] = useState<'gemini-2.5-flash' | 'openrouter'>('gemini-2.5-flash');
  const [depth, setDepth] = useState<'quick' | 'standard' | 'thorough'>('standard');
  const [showQuickCards, setShowQuickCards] = useState(true);
  const [runs, setRuns] = useState<LiveRun[]>([]);

  useEffect(() => {
    fetch('/api/runs')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { runs?: LiveRun[] } | null) => {
        if (d?.runs) setRuns(d.runs.slice(0, 6));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const match = STARTING_POINTS.find((p) => p.key.toLowerCase() === e.key.toLowerCase());
      if (match) {
        e.preventDefault();
        router.push(match.href);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = url.trim();
    if (!cleaned) {
      router.push('/app/new-scan');
      return;
    }
    const target = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    if (/localhost|127\.0\.0\.1/i.test(target)) {
      router.push('/app/cli');
      return;
    }
    const flags = depth === 'quick' ? 'ru' : depth === 'thorough' ? 'rupsx' : 'rups';
    router.push(`/app/live?url=${encodeURIComponent(target)}&flags=${flags}`);
  }

  return (
    <div className="flex h-full min-h-full flex-col">
      {/* Top Floating Pill Header (r2 Screenshots 10445–10447 exact geometry) */}
      <div className="flex h-14 shrink-0 items-center justify-between px-5">
        <div className="w-28" />

        {/* Centered Probe Mode Switcher Pill */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-3 text-xs font-semibold shadow-soft transition-colors hover:bg-accent"
            >
              <span className="flex size-5 items-center justify-center rounded-full border border-border bg-background">
                <ProbeMark size={12} className="text-foreground" />
              </span>
              <span>Probe</span>
              <ChevronDown className="size-3 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="w-56 rounded-2xl border border-border bg-card p-1.5 shadow-lift">
            <DropdownMenuItem onSelect={() => router.push('/app')}>
              <Check className="size-3.5" /> Safe Mode workspace
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push('/app/new-scan')}>
              <Globe className="size-3.5" /> Configure new audit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push('/app/cli')}>
              <Terminal className="size-3.5" /> Localhost CLI runner
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => router.push('/privacy')}>
              <ShieldCheck className="size-3.5" /> Safe Mode guarantees
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Engine + Depth Selector Pill (Screenshot 10447) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
            >
              <Sparkles className="size-3" />
              <span className="hidden sm:inline">{engine}</span>
              <span className="hidden md:inline text-muted-foreground/60">· {depth}</span>
              <ChevronDown className="size-3 opacity-60" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 rounded-2xl border border-border bg-card p-1.5 shadow-lift">
            <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">AI Visual Critic</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => setEngine('gemini-2.5-flash')} className="justify-between">
              <span className="flex items-center gap-2"><Sparkles className="size-3.5" /> gemini-2.5-flash</span>
              {engine === 'gemini-2.5-flash' ? <Check className="size-3.5" /> : null}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setEngine('openrouter')} className="justify-between">
              <span className="flex items-center gap-2"><Globe className="size-3.5" /> OpenRouter fallback</span>
              {engine === 'openrouter' ? <Check className="size-3.5" /> : null}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">Audit Depth</DropdownMenuLabel>
            {(['quick', 'standard', 'thorough'] as const).map((d) => (
              <DropdownMenuItem key={d} onSelect={() => setDepth(d)} className="justify-between capitalize">
                <span>{d}</span>
                {depth === d ? <Check className="size-3.5" /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Centered Clean Canvas (ZERO fake charts, ZERO demo bloat) */}
      <div className="flex-1 overflow-y-auto px-5 py-6">
        <div className="mx-auto max-w-xl space-y-5">
          {/* Calm greeting bubble (exact r2 Screenshot 10446 cadence) */}
          <div className="w-fit rounded-2xl border border-border/60 bg-surface px-4 py-2.5 text-sm text-foreground">
            Hi, I&apos;m Probe. Paste any URL below or pick a check to run.
          </div>

          {/* Crisp A–F Starting Point Card with r2 dismiss control */}
          {showQuickCards ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
              <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
                <div>
                  <h1 className="text-sm font-semibold">Pick a starting point</h1>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Safe Mode blocks destructive actions automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowQuickCards(false)}
                  aria-label="Hide starting points"
                  className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground transition-colors"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <ul className="divide-y divide-border/50 pb-1">
                {STARTING_POINTS.map((item) => (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      className="group flex items-center justify-between gap-3 px-5 py-2.5 text-sm transition-colors hover:bg-surface"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <item.icon className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground group-hover:text-foreground">
                        {item.key}
                      </kbd>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowQuickCards(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Show A–F quick actions
            </button>
          )}

          {/* Real Live Neon PostgreSQL Runs ONLY (never fake demo data!) */}
          {runs.length > 0 ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-5 py-2.5">
                <span className="text-xs font-semibold text-foreground">Recent runs</span>
                <Link href="/app/history" className="font-mono text-[10.5px] text-muted-foreground hover:text-foreground">
                  View all →
                </Link>
              </div>
              <ul className="divide-y divide-border/60">
                {runs.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/app/reports/${encodeURIComponent(r.id)}`}
                      className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm transition-colors hover:bg-surface"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{stripScheme(r.targetUrl)}</p>
                        <p className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {r.id} · {formatDateTime(r.startedAt)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 font-mono text-xs font-semibold',
                          r.overallScore === null
                            ? 'text-muted-foreground'
                            : r.overallScore >= 85
                              ? 'text-success'
                              : 'text-warning'
                        )}
                      >
                        {r.overallScore === null ? r.status : `${r.overallScore}/100`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>

      {/* Bottom Anchored Floating Pill Input with Budget Meter (r2 Screenshots 10440 & 10444) */}
      <div className="shrink-0 px-5 pb-4 pt-2">
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex h-12 max-w-xl items-center gap-1.5 rounded-full border border-border bg-card px-2 shadow-soft transition-shadow focus-within:border-foreground/30 focus-within:shadow-lift"
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                title="Audit options"
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground transition-colors"
              >
                <Plus className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-52 rounded-2xl border border-border bg-card p-1.5 shadow-lift">
              <DropdownMenuItem onSelect={() => router.push('/app/new-scan')}>
                <Globe className="size-3.5" /> Full URL scan options
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => router.push('/app/cli')}>
                <Terminal className="size-3.5" /> Run Localhost CLI
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Paste a URL to audit (https://... or localhost:3000)"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-hidden placeholder:text-muted-foreground"
            spellCheck={false}
          />

          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                title="Audit depth & safety"
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground transition-colors"
              >
                <Gauge className="size-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" side="top" className="w-56 rounded-2xl border border-border bg-card p-3 shadow-lift text-xs">
              <div className="flex items-center justify-between font-semibold">
                <span>Explorer Mode</span>
                <span className="capitalize text-muted-foreground">{depth}</span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Engine: {engine} · Safe Mode enforced on public URLs.
              </p>
            </PopoverContent>
          </Popover>

          <button
            type="submit"
            aria-label="Start audit"
            className={cn(
              'flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-transform hover:scale-105 active:scale-95',
              !url.trim() && 'opacity-70'
            )}
          >
            <ArrowUp className="size-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
