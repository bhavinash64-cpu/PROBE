'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Code2,
  Download,
  Globe,
  Laptop,
  Plus,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { ProbeLogo } from '@/components/probe/logo';
import { PROBE_PLANS } from '@/lib/probe/plans';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type SampleTabId = 'sql' | 'react' | 'mobile' | 'swarm';

const SAMPLES: Record<
  SampleTabId,
  { label: string; prompt: string; code: string; finding: string; fix: string }
> = {
  sql: {
    label: 'SQL & Secret Leak',
    prompt: 'Audit app/api/orders/route.ts for security & injection bugs before shipping',
    code: `export async function GET(req: Request) {
  const orderId = new URL(req.url).searchParams.get('id');
  const rows = await db.raw("SELECT * FROM orders WHERE id = " + orderId);
  return Response.json({ rows, stripeKey: process.env.STRIPE_SECRET_KEY });
}`,
    finding: '[CRITICAL · CAPPED AT 59] Unsanitized SQL concatenation & secret env exposure to API response',
    fix: 'Use parameterized queries (`sql\`... WHERE id = ${orderId}\``) and strip server env keys from JSON payloads.',
  },
  react: {
    label: 'Dead React Handler',
    prompt: 'Find broken clicks, swallowed fetch errors, and accessibility traps in CheckoutCard.tsx',
    code: `export function CheckoutCard() {
  async function pay() {
    try { await fetch('/api/checkout'); } catch {}
  }
  return <button onClick={() => {}}>Pay Now</button>;
}`,
    finding: '[CRITICAL] Empty onClick handler on primary CTA & swallowed promise rejection without user feedback',
    fix: 'Wire `onClick={pay}`, add loading/disabled guard, and surface non-2xx API responses via toast/alert.',
  },
  mobile: {
    label: 'Mobile Overflow 390px',
    prompt: 'Check landing & dashboard responsiveness across 1440x900, 768x1024, and 390x844',
    code: `Viewport 390x844:
  • documentElement.scrollWidth (438px) > innerWidth (390px)
  • Offending element: div.grid-cols-2 > p.truncate ("Links, forms & crash...")
  • Small tap targets (<36px): 3 buttons in hero nav`,
    finding: '[WARNING] +48px horizontal overflow & truncated subtitles at 390px mobile breakpoint',
    fix: 'Stack grid to `grid-cols-1 sm:grid-cols-2` and raise touch targets to `min-h-11`.',
  },
  swarm: {
    label: '6-Bot Swarm Log',
    prompt: 'Watch 6 color-coded specialist agents test every route in isolated browser contexts',
    code: `[#1 Explorer] Mapped 14 internal routes across 3 viewports
[#2 Errors]   Caught HTTP 500 on POST /api/checkout + 1 uncaught TypeError
[#3 Layout]   Verified zero overlap on desktop; flagged 1 clipped card on 390px
[#4 Forms]    Validated empty email & invalid URL error feedback
[#5 A11y]     Flagged 2 unlabelled icon buttons
[#6 Clicker]  Tested 24 CTAs · 1 dead handler -> unified fix prompt generated`,
    finding: 'Score: 76/100 · 1 Critical · 3 Warnings · Exact Copy Fix Prompt ready',
    fix: 'One-click Copy Fix Prompt pastes file paths, selectors & verification steps directly into your IDE.',
  },
};

const FAQ_ITEMS = [
  {
    q: 'How is Probe different from a normal AI chat or linter?',
    a: 'Probe combines six live Playwright browser agents (real clicks, network, console, layout, accessibility, and forms) with AST v2 cross-file static review + multi-provider AI reasoning. Every finding includes real screenshot, selector, or file-line evidence.',
  },
  {
    q: 'How do I test localhost without exposing ports or tunneling?',
    a: 'Download the native Windows Desktop app (Probe-Setup-0.1.0.exe) or run `npx @probe/cli scan http://localhost:3000 --local-only`. Everything runs inside your firewall and mirrors automatically into your Chrome workspace when signed in with the same email.',
  },
  {
    q: 'Which AI engines power Probe and how are my keys protected?',
    a: 'Probe ships with a 10-key NVIDIA NIM + Groq 120B + OpenRouter pool for fast free testing (up to 8 daily AI checks without setup). For unlimited runs, plug in your own API key across 20+ providers in Settings — BYOK keys remain strictly in your browser storage.',
  },
  {
    q: 'Does Probe modify my database or production state during scans?',
    a: 'Safe Mode is enforced by default on public URLs: mutating DELETE/PUT/PATCH actions, checkout submissions, and private/metadata IP ranges (SSRF guard) are blocked automatically.',
  },
];

export default function HomePage() {
  const router = useRouter();
  const [sampleTab, setSampleTab] = useState<SampleTabId>('sql');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [footerInput, setFooterInput] = useState('');

  const activeSample = SAMPLES[sampleTab];

  function handleFooterLaunch(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = footerInput.trim();
    if (!cleaned) {
      router.push('/app');
      return;
    }
    if (/localhost|127\.0\.0\.1/i.test(cleaned)) {
      router.push('/app/cli');
      return;
    }
    const target = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    router.push(`/app/live?url=${encodeURIComponent(target)}`);
  }

  return (
    <div className="min-h-screen flex flex-col text-foreground">
      {/* Editorial Top Header — Clean Milky Translucent */}
      <header className="sticky top-0 z-40 border-b border-border/75 bg-background/94 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-8">
            <Link href="/" className="inline-flex items-center focus-visible:outline-hidden">
              <ProbeLogo size={23} />
            </Link>
            <nav className="hidden md:flex items-center gap-6 text-[13.5px] font-medium text-text-secondary">
              <a href="#samples" className="hover:text-foreground transition-colors">
                Capabilities
              </a>
              <a href="#architecture" className="hover:text-foreground transition-colors">
                Architecture
              </a>
              <a href="#pricing" className="hover:text-foreground transition-colors">
                Pricing
              </a>
              <a href="#faq" className="hover:text-foreground transition-colors">
                FAQ
              </a>
              <Link href="/app/cli" className="hover:text-foreground transition-colors">
                CLI
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link
              href="/auth"
              className="hidden sm:inline-flex h-9 items-center rounded-full px-3.5 text-[13px] font-medium text-text-secondary hover:text-foreground transition-colors"
            >
              Sign in
            </Link>
            <a
              href="/api/download/windows"
              className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-full border border-border-strong/75 bg-card/80 px-3.5 text-[13px] font-medium text-foreground hover:bg-card transition-colors shadow-soft"
            >
              <Download className="size-3.5" />
              <span>Windows .exe</span>
            </a>
            <Button asChild className="h-9 rounded-full px-4 text-[13px] font-semibold gap-1.5">
              <Link href="/app">
                <span>Open Probe</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. Split Editorial Hero — Completely Distinct from /app Workspace */}
        <section className="mx-auto max-w-6xl px-5 pt-14 pb-20 sm:px-8 sm:pt-20 sm:pb-24">
          <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-border-strong/75 milky-glass px-3.5 py-1 text-[12px] font-medium text-foreground shadow-soft">
                <ShieldCheck className="size-3.5 text-primary" />
                <span>Autonomous QA Swarm · AST v2 Code Studio</span>
              </div>

              <h1 className="text-[42px] sm:text-[58px] font-semibold tracking-[-0.04em] leading-[1.03] text-foreground">
                Verify what ships, before your users find it.
              </h1>

              <p className="max-w-lg text-[16px] sm:text-[17.5px] leading-relaxed text-text-secondary">
                Six color-coded browser agents plus cross-file static &amp; AI code auditing. Built for web teams and Windows desktop localhost workflows.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <Button asChild size="lg" className="h-12 rounded-full px-6 text-[14px] font-semibold gap-2 shadow-lift">
                  <Link href="/app">
                    <span>Launch Web Workspace</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <a
                  href="/api/download/windows"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-border-strong/80 milky-glass px-5 text-[14px] font-medium text-foreground hover:bg-card transition-colors shadow-soft"
                >
                  <Laptop className="size-4 text-primary" />
                  <span>Download Windows App (.exe)</span>
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-[12.5px] text-text-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-success" /> Safe Mode non-destructive scans
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-success" /> Zero-tunnel localhost CLI &amp; Desktop
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-success" /> Groq 120B + 10x NVIDIA NIM
                </span>
              </div>
            </div>

            {/* Signature Blur-Gradient Paint Editorial Artwork Cards (OpenAI-inspired Painterly Aesthetics) */}
            <div className="relative">
              <div className="rounded-[24px] border border-border-strong/75 milky-glass p-4 shadow-lift space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Link
                    href="/app/live"
                    className="group relative flex h-44 flex-col justify-between overflow-hidden rounded-2xl border border-white/60 bg-paint-warm p-4 transition-transform hover:-translate-y-0.5"
                  >
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#17161B] backdrop-blur-sm">
                      <span className="size-1.5 rounded-full bg-[#4453FF]" /> 6-BOT SWARM
                    </span>
                    <div>
                      <p className="text-[15px] font-semibold tracking-tight text-[#17161B]">Live Browser Lab</p>
                      <p className="mt-0.5 text-[11.5px] text-[#4C4954]">Desktop, tablet &amp; mobile click sweeps</p>
                    </div>
                  </Link>

                  <Link
                    href="/app/code-review"
                    className="group relative flex h-44 flex-col justify-between overflow-hidden rounded-2xl border border-white/60 bg-paint-sage p-4 transition-transform hover:-translate-y-0.5"
                  >
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#17161B] backdrop-blur-sm">
                      <Sparkles className="size-3 text-[#027A48]" /> AST v2 + AI
                    </span>
                    <div>
                      <p className="text-[15px] font-semibold tracking-tight text-[#17161B]">Code Studio</p>
                      <p className="mt-0.5 text-[11.5px] text-[#4C4954]">Folder, GitHub tarball &amp; .patch diffs</p>
                    </div>
                  </Link>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl border border-white/60 bg-paint-peach p-4">
                  <div className="space-y-0.5">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#665F68]">
                      Native Windows Desktop v0.1.0 · 81.4 MB
                    </span>
                    <p className="text-[15px] font-semibold text-[#17161B]">
                      Probe.exe mirrors seamlessly with Chrome
                    </p>
                  </div>
                  <a
                    href="/api/download/windows"
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#17161B] px-4 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
                  >
                    <Download className="size-3.5" /> Install .exe
                  </a>
                </div>
                <p className="px-1 text-[11px] text-text-secondary">
                  Early-access unsigned Windows build: if Defender SmartScreen prompts, click <strong className="font-medium text-foreground">More info → Run anyway</strong>.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Interactive Samples Showcase (OpenAI Samples Pill Style) */}
        <section id="samples" className="border-t border-border/70 py-20 px-5 sm:px-8">
          <div className="mx-auto max-w-4xl space-y-8">
            <div className="text-center space-y-3">
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight">
                See what Probe exposes
              </h2>
              <p className="text-sm sm:text-base text-text-secondary max-w-xl mx-auto">
                Switch between real engineering checks — from unparameterized SQL and dead React buttons to mobile overflow and live swarm execution.
              </p>
            </div>

            <div className="flex justify-center">
              <div
                role="tablist"
                aria-label="Audit sample tabs"
                className="inline-flex max-w-full flex-wrap justify-center gap-1 rounded-full border border-border-strong/75 milky-glass p-1.5 shadow-soft"
              >
                {(Object.keys(SAMPLES) as SampleTabId[]).map((key) => {
                  const active = sampleTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSampleTab(key)}
                      className={cn(
                        'cursor-pointer rounded-full px-4 py-1.5 text-xs sm:text-[13px] font-medium whitespace-nowrap transition-all',
                        active
                          ? 'bg-foreground text-background shadow-sm'
                          : 'text-text-secondary hover:text-foreground'
                      )}
                    >
                      {SAMPLES[key].label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border-strong/75 bg-[#121216] text-[#F4F2EE] shadow-lift">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-3 text-xs text-white/65">
                <span className="truncate font-mono">{activeSample.prompt}</span>
                <Link
                  href={sampleTab === 'swarm' || sampleTab === 'mobile' ? '/app' : '/app/code-review'}
                  className="shrink-0 font-medium text-white hover:underline ml-3"
                >
                  Try it live →
                </Link>
              </div>
              <pre className="overflow-x-auto p-5 font-mono text-[12.5px] leading-relaxed text-[#E6E4DD]">
                <code>{activeSample.code}</code>
              </pre>
              <div className="space-y-1.5 border-t border-white/10 bg-white/[0.03] px-5 py-4 text-xs">
                <p className="font-mono font-semibold text-[#F97066]">{activeSample.finding}</p>
                <p className="text-white/80">
                  <span className="font-semibold text-[#32D583]">Fix:</span> {activeSample.fix}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Architectural 3-Column Flow (OpenAI Diagram Clarity) */}
        <section id="architecture" className="border-t border-border/70 py-20 px-5 sm:px-8">
          <div className="mx-auto max-w-6xl space-y-10">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-xs uppercase tracking-widest text-primary">Architecture</p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight">
                Deterministic evidence first. AI verification second.
              </h2>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {[
                {
                  step: '01',
                  icon: Globe,
                  title: 'Six Isolated Browser Agents',
                  desc: 'Explorer, Errors, Layout, Forms, Accessibility, and Clicker test 1440×900, 768×1024, and 390×844 independently in parallel.',
                  bg: 'bg-paint-warm',
                },
                {
                  step: '02',
                  icon: Code2,
                  title: 'AST v2 & Multi-Key AI Engine',
                  desc: 'TypeScript compiler AST + cross-file dependency graph paired with Groq 120B (~0.7s) and a 10-key NVIDIA NIM deep pool.',
                  bg: 'bg-paint-sage',
                },
                {
                  step: '03',
                  icon: Terminal,
                  title: 'Localhost Desktop & Cloud Sync',
                  desc: 'Install Probe-Setup-0.1.0.exe on Windows to inspect localhost ports cleanly and sync runs automatically with Chrome.',
                  bg: 'bg-paint-peach',
                },
              ].map((card) => (
                <div
                  key={card.step}
                  className="rounded-2xl border border-border-strong/70 milky-glass p-5 shadow-soft flex flex-col justify-between gap-6"
                >
                  <div className={cn('flex h-28 items-center justify-between rounded-xl px-5 border border-white/60', card.bg)}>
                    <span className="font-mono text-xs font-bold text-[#17161B]/65">STEP {card.step}</span>
                    <span className="flex size-10 items-center justify-center rounded-xl bg-white/85 text-[#17161B] shadow-soft">
                      <card.icon className="size-5" />
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold text-foreground">{card.title}</h3>
                    <p className="text-[13.5px] leading-relaxed text-text-secondary">{card.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Pricing Preview (Claude Pricing Cards Inspired) */}
        <section id="pricing" className="border-t border-border/70 py-20 px-5 sm:px-8">
          <div className="mx-auto max-w-5xl space-y-10">
            <div className="flex flex-col items-center text-center space-y-4">
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight">Simple, developer-first pricing</h2>
              <div className="inline-flex items-center rounded-full border border-border-strong/75 milky-glass p-1 text-xs shadow-soft">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={cn(
                    'cursor-pointer rounded-full px-4 py-1.5 font-medium transition-colors',
                    billingCycle === 'monthly' ? 'bg-foreground text-background' : 'text-text-secondary hover:text-foreground'
                  )}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('annual')}
                  className={cn(
                    'cursor-pointer rounded-full px-4 py-1.5 font-medium transition-colors',
                    billingCycle === 'annual' ? 'bg-foreground text-background' : 'text-text-secondary hover:text-foreground'
                  )}
                >
                  Annual (Save 20%)
                </button>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              {PROBE_PLANS.map((plan) => {
                const price = billingCycle === 'monthly' ? plan.monthlyPriceUsd : plan.annualPriceUsd;
                return (
                  <div
                    key={plan.id}
                    className={cn(
                      'flex flex-col justify-between rounded-2xl border p-6 milky-glass shadow-soft',
                      plan.popular ? 'border-primary/60 shadow-lift ring-1 ring-primary/20' : 'border-border-strong/70'
                    )}
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold text-foreground">{plan.name}</h3>
                        {plan.popular && (
                          <span className="rounded-full bg-primary/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                            MOST POPULAR
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-text-secondary min-h-[34px]">{plan.tagline}</p>
                      <div className="flex items-baseline gap-1">
                        <span className="tabular text-3xl font-semibold tracking-tight text-foreground">
                          ${price}
                        </span>
                        <span className="text-xs text-text-secondary">/ month</span>
                      </div>
                      <ul className="space-y-2 border-t border-border/70 pt-4 text-xs text-foreground/85">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <Button
                      asChild
                      variant={plan.popular ? 'default' : 'outline'}
                      className="mt-6 h-10 w-full rounded-full"
                    >
                      <Link href="/app/billing">
                        {plan.id === 'free' ? 'Start Free' : `Select ${plan.name}`}
                      </Link>
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 5. FAQ Accordion (Claude Hairline + Style) */}
        <section id="faq" className="border-t border-border/70 py-20 px-5 sm:px-8">
          <div className="mx-auto max-w-3xl space-y-8">
            <h2 className="text-center text-3xl sm:text-4xl font-semibold tracking-tight">
              Frequently asked questions
            </h2>
            <div className="divide-y divide-border-strong/65 border-y border-border-strong/65">
              {FAQ_ITEMS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left text-[15px] font-medium text-foreground hover:text-primary transition-colors"
                    >
                      <span>{item.q}</span>
                      <Plus className={cn('size-4 shrink-0 text-text-secondary transition-transform', open && 'rotate-45 text-primary')} />
                    </button>
                    {open && (
                      <p className="pb-5 text-[13.5px] leading-relaxed text-text-secondary">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Multi-Column Editorial Footer (Claude Footer + Quick Launch Bar) */}
      <footer className="border-t border-border/80 milky-glass px-5 py-14 sm:px-8">
        <div className="mx-auto max-w-6xl space-y-12">
          <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div className="space-y-4">
              <ProbeLogo size={22} />
              <p className="text-xs text-text-secondary max-w-xs leading-relaxed">
                Drop a URL or localhost target to launch directly into Probe.
              </p>
              <form
                onSubmit={handleFooterLaunch}
                className="flex max-w-xs items-center rounded-full border border-border-strong/80 bg-card p-1 shadow-soft"
              >
                <input
                  type="text"
                  value={footerInput}
                  onChange={(e) => setFooterInput(e.target.value)}
                  placeholder="https://your-app.com"
                  aria-label="Quick target URL"
                  className="h-8 min-w-0 flex-1 bg-transparent px-3 font-mono text-xs text-foreground outline-hidden"
                />
                <button
                  type="submit"
                  aria-label="Inspect target"
                  className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground hover:opacity-90"
                >
                  <ArrowUp className="size-3.5" />
                </button>
              </form>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-text-secondary">Product</p>
              <ul className="space-y-2 text-foreground/85">
                <li><Link href="/app" className="hover:text-primary">Target Bay</Link></li>
                <li><Link href="/app/code-review" className="hover:text-primary">AST Code Review</Link></li>
                <li><Link href="/app/live" className="hover:text-primary">6-Agent Live Swarm</Link></li>
                <li><a href="/api/download/windows" className="hover:text-primary">Windows App (.exe)</a></li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-text-secondary">Developers</p>
              <ul className="space-y-2 text-foreground/85">
                <li><Link href="/app/cli" className="hover:text-primary">CLI Reference</Link></li>
                <li><Link href="/app/history" className="hover:text-primary">Reports &amp; Diffs</Link></li>
                <li><Link href="/app/billing" className="hover:text-primary">Plans &amp; Quotas</Link></li>
                <li><Link href="/app/settings" className="hover:text-primary">BYOK AI Engines</Link></li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-text-secondary">Trust</p>
              <ul className="space-y-2 text-foreground/85">
                <li><Link href="/privacy" className="hover:text-primary">Privacy Policy</Link></li>
                <li><Link href="/terms" className="hover:text-primary">Terms of Service</Link></li>
                <li><Link href="/bot" className="hover:text-primary font-mono">ProbeQA-Bot</Link></li>
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-6 text-[11.5px] text-text-secondary">
            <span>Probe™ — Independent QA &amp; Code Verification Platform.</span>
            <span className="font-mono">useprobe.vercel.app</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
