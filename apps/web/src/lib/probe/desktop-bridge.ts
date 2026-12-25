import type { CodeReviewReport } from '@probe/reviewer';
import type { AuditReport } from '@probe/schemas';

export interface ProbeDesktopBridge {
  isDesktop: true;
  getInfo: () => Promise<{
    version: string;
    platform: string;
    arch: string;
    electronVersion: string;
  }>;
  getServerUrl: () => Promise<string>;
  setServerUrl: (url: string) => Promise<string>;
  pickFolder: () => Promise<string | null>;
  runCodeReview: (
    folderPath: string,
    options?: { aiReview?: boolean; aiProvider?: 'auto' | 'openrouter' | 'nvidia' | 'groq'; deepMode?: boolean }
  ) => Promise<CodeReviewReport>;
  runLocalScan: (params: {
    url: string;
    stress?: boolean;
    deepSoak?: boolean;
    maxPages?: number;
    maxActions?: number;
  }) => Promise<AuditReport>;
  setTheme: (theme: 'light' | 'dark') => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  writeClipboard?: (text: string) => Promise<void>;
}

declare global {
  interface Window {
    probeDesktop?: ProbeDesktopBridge;
  }
}
