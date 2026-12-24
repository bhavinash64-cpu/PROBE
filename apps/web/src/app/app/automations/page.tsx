import React from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarClock, Sparkles } from 'lucide-react';

export default function AutomationsComingSoonPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
      <div className="max-w-md space-y-4">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
          <CalendarClock className="size-6" />
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-foreground/80">
          <Sparkles className="size-3 text-primary" />
          Coming Soon
        </div>
        <h1 className="text-[24px] font-semibold tracking-tight text-foreground">
          Scheduled Monitors &amp; Automations
        </h1>
        <p className="text-[13.5px] leading-relaxed text-muted-foreground">
          Recurring background watchers and PR gates are scheduled for an upcoming release. Launch on-demand audits anytime from Target Bay or via Code Review.
        </p>
        <div className="pt-2">
          <Link
            href="/app"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground hover:opacity-95"
          >
            <ArrowLeft className="size-3.5" /> Back to Target Bay
          </Link>
        </div>
      </div>
    </div>
  );
}
