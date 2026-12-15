import Link from 'next/link';
import { ProbeLogo } from '@/components/probe/logo';

export const metadata = {
  title: 'ProbeQA-Bot — Probe™',
};

export default function BotPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/80">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="min-h-11 inline-flex items-center">
            <ProbeLogo size={22} />
          </Link>
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
            Back to home
          </Link>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-6 py-16 space-y-6 text-sm leading-relaxed">
        <h1 className="text-3xl font-semibold tracking-tight">About ProbeQA-Bot/1.0</h1>
        <p className="text-muted-foreground">
          <code>ProbeQA-Bot/1.0 (+https://probe.dev/bot)</code> is the transparent user-agent used by Probe™ when a developer explicitly runs a Safe Mode pre-flight audit on a web application.
        </p>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">What it does</h2>
          <ul className="list-disc pl-5 text-muted-foreground space-y-1">
            <li>Loads the requested URL in an isolated headless Chromium browser.</li>
            <li>Observes console errors, failed requests, Core Web Vitals, SEO tags, and passive security headers.</li>
            <li>Blocks destructive actions and HTTP DELETE/PUT/PATCH mutations in Safe Mode.</li>
            <li>Stops immediately upon encountering CAPTCHA or anti-bot challenges (never bypasses).</li>
          </ul>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">Opting Out</h2>
          <p className="text-muted-foreground">
            To prevent cloud audits against your origin, block user-agent <code>ProbeQA-Bot/1.0</code> in your WAF/CDN or return HTTP <code>403</code>.
          </p>
        </section>
      </main>
    </div>
  );
}
