import Link from 'next/link';
import { ProbeLogo } from '@/components/probe/logo';

export const metadata = {
  title: 'Terms of Service — Probe™',
};

export default function TermsPage() {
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
        <h1 className="text-3xl font-semibold tracking-tight">Terms of Service</h1>
        <p className="text-muted-foreground">Effective: December 26, 2026 · Probe™</p>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">1. Authorized Testing Only</h2>
          <p className="text-muted-foreground">
            You may only submit URLs and applications that you own or have explicit permission to inspect. Probe may not be used for unauthorized scanning, abuse, denial-of-service, or exploitation.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">2. Safe Exploration by Default</h2>
          <p className="text-muted-foreground">
            Public cloud audits operate in read-only Safe Mode. They avoid destructive actions (delete, checkout, payment, logout), block unsafe mutation methods, and stop immediately if an anti-bot or CAPTCHA challenge is detected.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">3. Automated Findings &amp; AI Output</h2>
          <p className="text-muted-foreground">
            Findings are backed by captured evidence where possible, and AI-assisted observations include confidence scores. Always review recommended changes before deploying code to production.
          </p>
        </section>
      </main>
    </div>
  );
}
