'use client';

import * as React from 'react';
import { ThemeProvider as NextThemesProvider, useTheme as useNextTheme } from 'next-themes';

export type Theme = 'light' | 'dark' | 'system';

export function useTheme() {
  const ctx = useNextTheme();
  return {
    theme: (ctx.theme as Theme | undefined) ?? 'system',
    resolvedTheme: ctx.resolvedTheme,
    resolved: (ctx.resolvedTheme as 'light' | 'dark' | undefined) ?? 'dark',
    setTheme: (value: Theme) => ctx.setTheme(value),
  };
}

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}
