import Link from 'next/link';
import { ProbeLogo } from '@/components/probe/logo';

export const metadata = {
  title: 'Privacy Policy — Probe™',
};

export default function PrivacyPage() {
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
        <h1 className="text-3xl font-semibold tracking-tight">Privacy Policy</h1>
        <p className="text-muted-foreground">Effective: December 26, 2026 · Probe™ (Independent Developer-Tools SaaS)</p>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">1. What Probe Collects</h2>
          <p className="text-muted-foreground">
            When you submit a public URL or upload CLI telemetry, Probe stores the target URL, scan status, structured findings, performance/SEO metadata, passive security header checks, and temporary viewport screenshots needed to display your report.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">2. Local CLI &amp; Repository Privacy</h2>
          <p className="text-muted-foreground">
            The Probe CLI runs Playwright locally on your machine. It never requires exposing localhost through a public tunnel, never uploads full source repositories by default, and redacts detected secret patterns before reporting. Use <code>--local-only</code> for zero external telemetry.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">3. Retention &amp; Visibility</h2>
          <p className="text-muted-foreground">
            Private reports use unpredictable identifiers. Screenshot and raw log artifacts are configured with automatic expiration. API keys for AI analysis remain strictly server-side.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">4. Contact</h2>
          <p className="text-muted-foreground">
            For data deletion or privacy requests, contact the Probe team before or after beta signup.
          </p>
        </section>
      </main>
    </div>
  );
}
