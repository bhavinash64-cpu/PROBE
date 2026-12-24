import type { ExecutionMode, Viewport } from '@probe/schemas';
import type { SiteIntelligenceProfile } from './site-brain.js';
import type { VisualDepthMetrics } from './visual-depth.js';
import type { VibeCoderAuditMetrics } from './vibe-audit.js';

export type { SiteArchetype, SiteIntelligenceProfile } from './site-brain.js';
export type {
  ImageSizingIssue,
  LogoAuditResult,
  TypographyAuditResult,
  VisualDepthMetrics,
} from './visual-depth.js';
export type { LeakedPlaceholderHit, VibeCoderAuditMetrics } from './vibe-audit.js';

export type SwarmAgentId = 'explorer' | 'clicker' | 'forms' | 'layout' | 'network' | 'a11y';

export interface SwarmCursorPoint {
  agentId: SwarmAgentId;
  label: string;
  color: string;
  x: number;
  y: number;
  action: string;
  clicking?: boolean;
  alert?: boolean;
}

export interface AgentFindingEvent {
  agentId: SwarmAgentId;
  severity: 'critical' | 'warning' | 'polish';
  message: string;
  detail?: string;
  x?: number;
  y?: number;
  timestamp: string;
}

export interface ScanProgressEvent {
  stage:
    | 'connecting'
    | 'exploring'
    | 'console_network'
    | 'screenshots'
    | 'performance_seo'
    | 'security'
    | 'ai_critic'
    | 'complete'
    | 'blocked';
  message: string;
  progress: number;
  timestamp: string;
  currentUrl?: string;
  viewport?: Viewport['name'];
  action?: string;
  cursor?: { x: number; y: number };
  agentId?: SwarmAgentId;
  agentLabel?: string;
  agentColor?: string;
  cursors?: SwarmCursorPoint[];
  finding?: AgentFindingEvent;
  screenshotBase64?: string;
  counts?: {
    pagesVisited: number;
    actionsRun: number;
    consoleErrors: number;
    networkFailures: number;
    deadControls: number;
  };
}

export interface ScanOptions {
  targetUrl: string;
  executionMode?: ExecutionMode;
  viewports?: Viewport[];
  maxActions?: number;
  maxPages?: number;
  timeoutMs?: number;
  captureScreenshots?: boolean;
  captureLiveFrames?: boolean;
  skipSecurity?: boolean;
  stressMode?: boolean;
  deepSoak?: boolean;
  storageStatePath?: string;
  signal?: AbortSignal;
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

export interface ElementBox {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth?: number;
  viewportHeight?: number;
}

export interface ViewportMetrics {
  viewport: Viewport['name'];
  width: number;
  height: number;
  scrollWidth: number;
  overflowX: number;
  clippedElements: number;
  brokenImages: string[];
  smallTapTargets: number;
  screenshotBase64?: string;
  firstOverflowBox?: ElementBox;
  firstClippedBox?: ElementBox;
  firstSmallTapBox?: ElementBox;
  firstBrokenImageBox?: ElementBox;
}

export interface DeadControlRecord {
  label: string;
  selector: string;
  url: string;
  reason: string;
  boundingBox?: ElementBox;
}

export interface OverlapRecord {
  firstLabel: string;
  secondLabel: string;
  url: string;
  viewport: Viewport['name'];
  boundingBox?: ElementBox;
}

export interface HeavyAssetRecord {
  url: string;
  resourceType: string;
  sizeKb: number;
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
  inpMs: number | null;
  domContentLoadedMs: number | null;
}

export interface DeepSoakMetrics {
  assertionsExecuted: number;
  heapStartMb: number | null;
  heapEndMb: number | null;
  heapDeltaMb: number | null;
  domNodesStart: number | null;
  domNodesEnd: number | null;
  domNodesDelta: number | null;
  consoleWarningsCount: number;
  duplicateApiCalls: Array<{ key: string; count: number }>;
  brokenInternalLinks: Array<{ url: string; status: number }>;
  unlabeledInputs: number;
  duplicateIds: number;
  missingMainLandmark: boolean;
  stuckSpinners: number;
  oversizedScripts: Array<{ url: string; sizeKb: number }>;
  reverseTabnabbingLinks?: number;
  insecureForms?: number;
  missingHtmlLang?: boolean;
  missingViewportMeta?: boolean;
  zoomDisabledMeta?: boolean;
  buttonsMissingType?: number;
  giantInlineSvgs?: number;
  nonLazyBelowFoldImages?: number;
  oversizedStickyHeaderPx?: number;
  redirectHops?: number;
  outlineNoneControls?: number;
  blockingOverlayDetected?: boolean;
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
  pagesVisited: string[];
  actionsExecuted: string[];
  deadControls: DeadControlRecord[];
  overlaps: OverlapRecord[];
  heavyAssets: HeavyAssetRecord[];
  consoleRecords: ConsoleRecord[];
  pageErrors: PageErrorRecord[];
  networkRecords: NetworkRecord[];
  viewportMetrics: ViewportMetrics[];
  securityHeaders: HeaderFinding[];
  cookieFindings: CookieFinding[];
  secretFindings: SecretFinding[];
  securitySkipped?: boolean;
  mixedContentUrls: string[];
  sourceMapUrls: string[];
  blockedEgressUrls: string[];
  seo: SeoMetrics | null;
  performance: PerformanceMetrics | null;
  deepSoakMetrics?: DeepSoakMetrics;
  siteIntelligence?: SiteIntelligenceProfile;
  visualDepth?: VisualDepthMetrics;
  vibeAudit?: VibeCoderAuditMetrics;
}
