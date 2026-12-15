import type { ExecutionMode, Viewport } from '@probe/schemas';

export interface ScanProgressEvent {
  stage:
    | 'connecting'
    | 'exploring'
    | 'console_network'
    | 'screenshots'
    | 'performance_seo'
    | 'security'
    | 'complete'
    | 'blocked';
  message: string;
  progress: number;
  timestamp: string;
}

export interface ScanOptions {
  targetUrl: string;
  executionMode?: ExecutionMode;
  viewports?: Viewport[];
  maxActions?: number;
  timeoutMs?: number;
  captureScreenshots?: boolean;
  onProgress?: (event: ScanProgressEvent) => void;
}

export interface ConsoleRecord {
  type: string;
  text: string;
  url: string;
  isHydration: boolean;
  timestamp: string;
}

export interface PageErrorRecord {
  message: string;
  stack?: string;
  url: string;
  timestamp: string;
}

export interface NetworkRecord {
  url: string;
  method: string;
  status: number;
  resourceType: string;
  durationMs: number;
  failed: boolean;
  failureText?: string;
  isSlowApi: boolean;
  isCorsError: boolean;
}

export interface ViewportMetrics {
  viewport: Viewport['name'];
  width: number;
  height: number;
  scrollWidth: number;
  overflowX: number;
  brokenImages: string[];
  smallTapTargets: number;
  screenshotBase64?: string;
}

export interface HeaderFinding {
  header: string;
  present: boolean;
  severity: 'warning' | 'polish';
  message: string;
}

export interface CookieFinding {
  name: string;
  missingFlags: string[];
}

export interface SecretFinding {
  rule: string;
  classification: 'private_secret' | 'public_client_key';
  preview: string;
}

export interface SeoMetrics {
  title: string;
  description: string;
  canonical: string;
  ogTitle: string;
  ogImage: string;
  twitterCard: string;
  h1Count: number;
  imagesMissingAlt: number;
}

export interface PerformanceMetrics {
  ttfbMs: number | null;
  lcpMs: number | null;
  cls: number | null;
  domContentLoadedMs: number | null;
}

export interface RawScanEvidence {
  targetUrl: string;
  finalUrl: string;
  executionMode: ExecutionMode;
  status: 'completed' | 'blocked_bot_protection';
  blockedReason?: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  actionsExecuted: string[];
  consoleRecords: ConsoleRecord[];
  pageErrors: PageErrorRecord[];
  networkRecords: NetworkRecord[];
  viewportMetrics: ViewportMetrics[];
  securityHeaders: HeaderFinding[];
  cookieFindings: CookieFinding[];
  secretFindings: SecretFinding[];
  mixedContentUrls: string[];
  sourceMapUrls: string[];
  seo: SeoMetrics | null;
  performance: PerformanceMetrics | null;
}
