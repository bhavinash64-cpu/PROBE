import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Compass, History } from 'lucide-react';

import { ProbeMark } from '@/components/probe/logo';

export default function NotFoundPage() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-6 text-center text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-dots opacity-45 [mask-image:radial-gradient(ellipse_62%_56%_at_50%_45%,black_20%,transparent_100%)]"
      />

      <div className="relative z-10 max-w-md space-y-5">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary shadow-soft">
          <ProbeMark size={28} />
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-primary">
            404 · Route Not Found
          </p>
          <h1 className="text-[28px] font-bold tracking-[-0.03em] text-foreground">
            This target doesn&apos;t exist.
          </h1>
          <p className="text-[13.5px] leading-relaxed text-muted-foreground">
            The scan report, project, or route you requested may have expired or moved.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <Link
            href="/app"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-sm hover:opacity-95"
          >
            <ArrowLeft className="size-3.5" /> Back to Target Bay
          </Link>
          <Link
            href="/app/history"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <History className="size-3.5" /> Reports
          </Link>
          <Link
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <Compass className="size-3.5" /> Home
          </Link>
        </div>
      </div>
    </div>
  );
}
