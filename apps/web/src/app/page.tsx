'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Terminal, Globe, ArrowRight, Activity, Wrench, CheckCircle2 } from 'lucide-react';
import { ProbeLogo } from '@/components/probe/logo';
import { DesktopShowcase } from '@/components/probe/landing/desktop-showcase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export default function HomePage() {
  const router = useRouter();
  const [mode, setMode] = useState<'web' | 'cli'>('web');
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
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="min-h-11 inline-flex items-center focus-visible:outline-hidden">
            <ProbeLogo size={24} />
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <a href="#workflow" className="hidden sm:inline-flex min-h-11 items-center hover:text-foreground transition-colors">
              Workflow
            </a>
            <Link href="/app/cli" className="hidden sm:inline-flex min-h-11 items-center hover:text-foreground transition-colors">
              CLI
            </Link>
            <Link href="/app" className="inline-flex min-h-11 items-center px-2 hover:text-foreground transition-colors">
              Workspace
            </Link>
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
            <div className="inline-flex items-center p-1 rounded-lg border border-border bg-muted/40">
              <button
                type="button"
                onClick={() => { setMode('web'); setError(null); }}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 px-4 py-2 text-sm rounded-md transition-colors ${
                  mode === 'web'
                    ? 'bg-background text-foreground shadow-sm font-medium'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Web URL
              </button>
              <button
                type="button"
                onClick={() => { setMode('cli'); setError(null); }}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 px-4 py-2 text-sm rounded-md transition-colors ${
                  mode === 'cli'
                    ? 'bg-background text-foreground shadow-sm font-medium'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Localhost CLI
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
            ) : (
              <div className="rounded-lg border border-border bg-card p-4 text-left font-mono text-sm flex items-center justify-between gap-3">
                <code className="truncate text-foreground">
                  $ npx probe http://localhost:3000 --repo .
                </code>
                <Button asChild size="sm" variant="outline">
                  <Link href="/app/cli">Setup CLI</Link>
                </Button>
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
        </section>

        <DesktopShowcase />
      </main>

      {/* Footer */}
      <footer className="border-t border-border/80 py-6 px-6 text-xs text-muted-foreground">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>Probe™ — Independent developer-tools SaaS • Find what breaks before your users do.</span>
          <div className="flex items-center gap-5">
            <Link href="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
            <Link href="/terms" className="hover:text-foreground transition-colors">Terms</Link>
            <Link href="/bot" className="hover:text-foreground transition-colors font-mono text-[11px]">ProbeQA-Bot</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
