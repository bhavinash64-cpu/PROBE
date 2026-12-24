'use client';

import React, { Suspense } from 'react';
import { PrecisionShell } from '@/components/probe/precision-shell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-card" />}>
      <PrecisionShell>{children}</PrecisionShell>
    </Suspense>
  );
}
