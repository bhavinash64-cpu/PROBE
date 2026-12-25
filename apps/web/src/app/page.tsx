'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Terminal, Globe, ArrowRight, Activity, Wrench, CheckCircle2, Laptop, Download } from 'lucide-react';
import { ProbeLogo } from '@/components/probe/logo';
import { LiveScanDemo } from '@/components/probe/landing/live-scan-demo';
import { ScrollStory } from '@/components/probe/landing/scroll-story';
import { FeatureBento } from '@/components/probe/landing/bento';
import { CheckMatrix } from '@/components/probe/landing/check-matrix';
import { DesktopShowcase } from '@/components/probe/landing/desktop-showcase';
import { TerminalDemo } from '@/components/probe/terminal-demo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export default function HomePage() {
  const router = useRouter();
  const [mode, setMode] = useState<'web' | 'cli' | 'desktop'>('web');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = url.trim();
    if (!cleaned) {
      setError('Enter a valid http:// or https:// URL to start a Safe Mode audit.');
      return;
    }
    const target = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    router.push(`/app/live?url=${encodeURIComponent(target)}`);
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="min-h-11 inline-flex items-center focus-visible:outline-hidden">
            <ProbeLogo size={24} />
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <a href="#workflow" className="hidden sm:inline-flex min-h-11 items-center hover:text-foreground transition-colors">
              Workflow
            </a>
            <a href="#cli" className="hidden sm:inline-flex min-h-11 items-center hover:text-foreground transition-colors">
              CLI
            </a>
            <Link href="/app" className="inline-flex min-h-11 items-center px-2 hover:text-foreground transition-colors">
              Workspace
            </Link>
            <a
              href="/api/download/windows"
              className="hidden md:inline-flex min-h-11 items-center gap-1.5 px-2 hover:text-foreground transition-colors"
            >
              <Download className="size-3.5" />
              Windows App
            </a>
            <Button asChild size="lg" className="min-h-11 px-4">
              <Link href="/app/new-scan">
                Open App <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="relative overflow-hidden px-6 pt-24 pb-20">
          <div className="pointer-events-none absolute inset-0 bg-grid mask-[radial-gradient(ellipse_60%_60%_at_50%_30%,black,transparent)]" aria-hidden="true" />
          <div className="relative max-w-2xl mx-auto text-center space-y-6">
            <Badge variant="secondary" className="gap-1.5 font-normal px-3 py-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Safe Mode by default • Independent QA platform
            </Badge>

            <h1 className="text-4xl sm:text-6xl font-semibold tracking-[-0.04em] leading-[1.06]">
              Your application deserves a proper pre-flight check.
            </h1>

            <p className="text-base sm:text-lg text-muted-foreground max-w-xl mx-auto leading-relaxed">
              Paste a URL or run Probe locally. Discover what breaks before your users do.
            </p>

            {/* Mode Toggle */}
            <div className="inline-flex max-w-full items-center p-1 rounded-lg border border-border bg-muted/40">
              <button
                type="button"
                onClick={() => { setMode('web'); setError(null); }}
                className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 sm:px-4 py-2 text-xs sm:text-sm rounded-md transition-colors ${
                  mode === 'web'
                    ? 'bg-background text-foreground shadow-sm font-medium'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                Web URL
              </button>
              <button
                type="button"
                onClick={() => { setMode('cli'); setError(null); }}
                className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 sm:px-4 py-2 text-xs sm:text-sm rounded-md transition-colors ${
                  mode === 'cli'
                    ? 'bg-background text-foreground shadow-sm font-medium'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 shrink-0" />
                Local CLI
              </button>
              <button
                type="button"
                onClick={() => { setMode('desktop'); setError(null); }}
                className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 sm:px-4 py-2 text-xs sm:text-sm rounded-md transition-colors ${
                  mode === 'desktop'
                    ? 'bg-background text-foreground shadow-sm font-medium'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Laptop className="w-3.5 h-3.5 shrink-0" />
                Windows App
              </button>
            </div>

            {/* Action Input */}
            {mode === 'web' ? (
              <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <Input
                  type="text"
                  placeholder="https://your-app.com"
                  value={url}
                  onChange={(e) => { setUrl(e.target.value); setError(null); }}
                  className="h-11 font-mono text-sm flex-1"
                />
                <Button type="submit" size="lg" className="h-11 px-6 gap-2">
                  Run Audit
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </form>
            ) : mode === 'cli' ? (
              <div className="rounded-lg border border-border bg-card p-4 text-left font-mono text-sm flex items-center justify-between gap-3">
                <code className="truncate text-foreground">
                  $ npx @probe/cli scan http://localhost:3000 --local-only
                </code>
                <Button asChild size="sm" variant="outline" className="min-h-11">
                  <Link href="/app/cli">Setup CLI</Link>
                </Button>
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-card p-4 text-left flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-foreground">Probe Windows Desktop (v0.1.0)</p>
                  <p className="text-xs text-muted-foreground">Scan localhost behind firewalls, audit local folders with AI, and sync automatically with web.</p>
                </div>
                <div className="flex w-full sm:w-auto flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Button asChild size="sm" variant="outline" className="min-h-11 w-full sm:w-auto">
                    <Link href="/app/code-review">Code Reviewer</Link>
                  </Button>
                  <Button asChild size="sm" className="min-h-11 w-full sm:w-auto gap-1.5">
                    <a href="/api/download/windows">
                      <Download className="size-3.5" />
                      Download .exe (88.7 MB)
                    </a>
                  </Button>
                </div>
              </div>
            )}

            {error && (
              <p className="text-xs font-mono text-destructive text-left">{error}</p>
            )}
          </div>

          {/* 4-Stage Product Strip */}
          <div
            id="workflow"
            className="relative mt-20 max-w-4xl mx-auto grid grid-cols-2 sm:grid-cols-4 border border-border rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-border bg-card shadow-soft"
          >
            {[
              { icon: Globe, title: 'Scan', desc: 'Safe Playwright exploration across 3 viewports.' },
              { icon: Activity, title: 'Analyze', desc: 'Console, network, perf, passive security & UI.' },
              { icon: Wrench, title: 'Fix', desc: 'Evidence-backed diffs & Copy Fix Prompts.' },
              { icon: CheckCircle2, title: 'Ship Confidently', desc: 'Re-run & verify score jump before release.' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="p-5 space-y-2">
                <Icon className="w-4 h-4 text-foreground" />
                <div className="text-sm font-medium">{title}</div>
                <p className="text-xs text-muted-foreground leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>

          {/* Interactive Hero Preview */}
          <div className="relative mt-16 max-w-5xl mx-auto">
            <LiveScanDemo />
          </div>
        </section>

        <ScrollStory />
        <FeatureBento />
        <CheckMatrix />
        <DesktopShowcase />

        {/* CLI Terminal Section */}
        <section id="cli" className="overflow-x-hidden border-t border-border px-6 py-24">
          <div className="max-w-5xl mx-auto grid gap-10 lg:grid-cols-2 items-center">
            <div className="min-w-0 space-y-4">
              <p className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary">
                <span className="h-px w-6 bg-brand" /> Localhost CLI
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight">
                Audit localhost with zero tunnels.
              </h2>
              <p className="text-muted-foreground leading-relaxed">
                Run Probe directly on your machine against <code>localhost:3000</code> or <code>5173</code>. Keep everything offline with <code>--local-only</code> or upload straight to a shareable report with <code>--upload</code>.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <Button asChild size="lg" className="min-h-11">
                  <Link href="/app/cli">
                    CLI Documentation <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="min-h-11">
                  <Link href="/app">Open Workspace</Link>
                </Button>
              </div>
            </div>
            <div className="min-w-0 overflow-x-auto">
              <TerminalDemo />
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/80 py-6 px-6 text-xs text-muted-foreground">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>Probe™ — Independent developer-tools SaaS • Find what breaks before your users do.</span>
          <div className="flex items-center gap-5">
            <Link href="/privacy" className="inline-flex min-h-11 items-center hover:text-foreground transition-colors">Privacy</Link>
            <Link href="/terms" className="inline-flex min-h-11 items-center hover:text-foreground transition-colors">Terms</Link>
            <Link href="/bot" className="inline-flex min-h-11 items-center hover:text-foreground transition-colors font-mono text-[11px]">ProbeQA-Bot</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
