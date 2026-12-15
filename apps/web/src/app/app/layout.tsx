'use client';

import React from 'react';
import { PrecisionShell } from '@/components/probe/precision-shell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <PrecisionShell>{children}</PrecisionShell>;
}
