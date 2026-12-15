'use client';

import React from 'react';
import { R2Shell } from '@/components/probe/r2-shell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <R2Shell>{children}</R2Shell>;
}
