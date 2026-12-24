'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, RotateCcw } from 'lucide-react';

export default function AppWorkspaceErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
      <div className="max-w-md space-y-4">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" />
        </div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Workspace view encountered an error
        </h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {error?.message || 'Unexpected render error inside Probe workspace.'}
        </p>
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-95"
          >
            <RotateCcw className="size-3.5" /> Recover view
          </button>
          <Link
            href="/app"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <ArrowLeft className="size-3.5" /> Back to Target Bay
          </Link>
        </div>
      </div>
    </div>
  );
}
