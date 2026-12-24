import { z } from 'zod';

/**
 * Shared Probe domain contracts (v1.0).
 * Used identically by Probe Web, Cloud Workers, Probe CLI, Scoring, and AI modules.
 */

export const ExecutionModeSchema = z.enum(['safe_cloud', 'local_dev', 'local_only']);
export type ExecutionMode = z.infer<typeof ExecutionModeSchema>;

export const RunStatusSchema = z.enum([
  'queued',
  'running',
  'analyzing',
  'completed',
  'blocked_bot_protection',
  'failed',
  'cancelled',
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const SeveritySchema = z.enum(['critical', 'warning', 'polish']);
export type Severity = z.infer<typeof SeveritySchema>;

export const CategorySchema = z.enum([
  'reliability',
  'ui_ux',
  'performance',
  'security',
  'seo_a11y',
]);
export type Category = z.infer<typeof CategorySchema>;

export const ViewportSchema = z.object({
  name: z.enum(['desktop', 'tablet', 'mobile']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type Viewport = z.infer<typeof ViewportSchema>;

export const DEFAULT_VIEWPORTS: Viewport[] = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
];

export const AuditUrlSchema = z
  .string()
  .url()
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Only http:// and https:// URLs are allowed.' }
  );

export const SourceLocationSchema = z.object({
  filePath: z.string().min(1),
  startLine: z.number().int().positive().optional(),
  endLine: z.number().int().positive().optional(),
});
export type SourceLocation = z.infer<typeof SourceLocationSchema>;

export const EvidenceSchema = z.object({
  type: z.enum([
    'console_error',
    'page_error',
    'network_response',
    'dom_metric',
    'screenshot',
    'header',
    'cookie',
    'bundle_match',
    'cwv_metric',
    'dead_control',
  ]),
  summary: z.string().min(1),
  selector: z.string().optional(),
  requestUrl: z.string().optional(),
  statusCode: z.number().int().optional(),
  stackTrace: z.string().optional(),
  artifactId: z.string().optional(),
  boundingBox: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
      viewportWidth: z.number().optional(),
      viewportHeight: z.number().optional(),
    })
    .optional(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const IssueSchema = z.object({
  id: z.string().min(1),
  category: CategorySchema,
  severity: SeveritySchema,
  title: z.string().min(1),
  description: z.string().min(1),
  url: z.string().url(),
  viewport: ViewportSchema.shape.name.optional(),
  timestamp: z.string().datetime(),
  /** 1.0 = deterministic browser measurement; < 1.0 = AI-assisted observation */
  confidence: z.number().min(0).max(1),
  source: z.enum(['deterministic', 'ai_grounded']),
  evidence: z.array(EvidenceSchema).min(1),
  suggestedFix: z.string().min(1),
  copyFixPrompt: z.string().min(1),
  sourceLocation: SourceLocationSchema.optional(),
});
export type Issue = z.infer<typeof IssueSchema>;

export const CategoryScoreSchema = z.object({
  category: CategorySchema,
  /** null means Not Tested (missing measurements must never count as passing) */
  score: z.number().min(0).max(100).nullable(),
  weight: z.number().min(0).max(1),
  status: z.enum(['measured', 'partial', 'not_tested']),
  notes: z.string().optional(),
});
export type CategoryScore = z.infer<typeof CategoryScoreSchema>;

export const ArtifactSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['screenshot_webp', 'har_summary', 'dom_snapshot', 'report_json']),
  storageKey: z.string().min(1),
  viewport: ViewportSchema.shape.name.optional(),
  expiresAt: z.string().datetime(),
});
export type Artifact = z.infer<typeof ArtifactSchema>;

export const DeepSoakMetricsSchema = z.object({
  assertionsExecuted: z.number().int().min(0),
  heapStartMb: z.number().nullable(),
  heapEndMb: z.number().nullable(),
  heapDeltaMb: z.number().nullable(),
  domNodesStart: z.number().int().nullable(),
  domNodesEnd: z.number().int().nullable(),
  domNodesDelta: z.number().int().nullable(),
  consoleWarningsCount: z.number().int().min(0),
  duplicateApiCalls: z.array(z.object({ key: z.string(), count: z.number().int() })),
  brokenInternalLinks: z.array(z.object({ url: z.string(), status: z.number().int() })),
  unlabeledInputs: z.number().int().min(0),
  duplicateIds: z.number().int().min(0),
  missingMainLandmark: z.boolean(),
  stuckSpinners: z.number().int().min(0),
  oversizedScripts: z.array(z.object({ url: z.string(), sizeKb: z.number() })),
  reverseTabnabbingLinks: z.number().int().min(0).optional(),
  insecureForms: z.number().int().min(0).optional(),
  missingHtmlLang: z.boolean().optional(),
  missingViewportMeta: z.boolean().optional(),
  zoomDisabledMeta: z.boolean().optional(),
  buttonsMissingType: z.number().int().min(0).optional(),
  giantInlineSvgs: z.number().int().min(0).optional(),
  nonLazyBelowFoldImages: z.number().int().min(0).optional(),
  oversizedStickyHeaderPx: z.number().int().min(0).optional(),
  redirectHops: z.number().int().min(0).optional(),
  outlineNoneControls: z.number().int().min(0).optional(),
  blockingOverlayDetected: z.boolean().optional(),
});
export type DeepSoakMetricsSummary = z.infer<typeof DeepSoakMetricsSchema>;

export const SiteArchetypeSchema = z.enum([
  'video_search_platform',
  'search_directory',
  'ecommerce_store',
  'docs_knowledge',
  'social_community',
  'saas_marketing',
  'web_app_dashboard',
  'portfolio_creative',
  'auth_gate',
  'generic_web',
]);

export const SiteIntelligenceSchema = z.object({
  archetype: SiteArchetypeSchema,
  label: z.string().min(1),
  purpose: z.string().min(1),
  confidence: z.number().min(0).max(1),
  signals: z.array(z.string()),
  playbookSteps: z.array(z.string()),
  emptyInitialReason: z.string().optional(),
  searchTriggered: z.boolean(),
  searchQuery: z.string().optional(),
  searchResultCount: z.number().int().min(0).optional(),
});
export type SiteIntelligenceSummary = z.infer<typeof SiteIntelligenceSchema>;

export const VisualDepthSchema = z.object({
  logo: z.object({
    found: z.boolean(),
    kind: z.enum(['img', 'svg']).optional(),
    width: z.number(),
    height: z.number(),
    naturalWidth: z.number().optional(),
    naturalHeight: z.number().optional(),
    issues: z.array(z.string()),
    selector: z.string().optional(),
  }),
  typography: z.object({
    fontFamilies: z.array(z.string()),
    fontFamilyCount: z.number().int().min(0),
    h1SizePx: z.number().nullable(),
    h2SizePx: z.number().nullable(),
    bodySizePx: z.number().nullable(),
    minTextSizePx: z.number().nullable(),
    tinyTextCount: z.number().int().min(0),
    hierarchyInverted: z.boolean(),
    crampedLineHeightCount: z.number().int().min(0),
    overlongLineCount: z.number().int().min(0),
    lowContrastCount: z.number().int().min(0),
    lowContrastSamples: z.array(z.string()),
    mobileSmallInputs: z.number().int().min(0),
  }),
  imageIssues: z.array(
    z.object({
      src: z.string(),
      kind: z.enum(['distorted', 'oversized', 'blurry']),
      detail: z.string(),
    })
  ),
});
export type VisualDepthSummary = z.infer<typeof VisualDepthSchema>;

export const VibeCoderAuditSchema = z.object({
  leakedPlaceholders: z.array(z.object({ token: z.string(), excerpt: z.string() })),
  emptyHashLinks: z.number().int().min(0),
  missingFavicon: z.boolean(),
  missingAuthAutocomplete: z.number().int().min(0),
  nestedScrollTraps: z.number().int().min(0),
  duplicateButtonLabels: z.array(z.string()),
  hiddenErrorElements: z.number().int().min(0),
  nonSemanticClickDivs: z.number().int().min(0),
  consoleLogNoiseCount: z.number().int().min(0),
  betterAlternatives: z.array(
    z.object({
      area: z.string(),
      current: z.string(),
      recommended: z.string(),
    })
  ),
});
export type VibeCoderAuditSummary = z.infer<typeof VibeCoderAuditSchema>;

export const AuditReportSchema = z.object({
  schemaVersion: z.literal('1.0'),
  runId: z.string().min(1),
  projectId: z.string().min(1).optional(),
  targetUrl: AuditUrlSchema,
  executionMode: ExecutionModeSchema,
  status: RunStatusSchema,
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
  overallScore: z.number().min(0).max(100).nullable(),
  scoreCapApplied: z.string().optional(),
  categoryScores: z.array(CategoryScoreSchema),
  issues: z.array(IssueSchema),
  artifacts: z.array(ArtifactSchema),
  summary: z.string().optional(),
  deepSoakMetrics: DeepSoakMetricsSchema.optional(),
  siteIntelligence: SiteIntelligenceSchema.optional(),
  visualDepth: VisualDepthSchema.optional(),
  vibeAudit: VibeCoderAuditSchema.optional(),
});
export type AuditReport = z.infer<typeof AuditReportSchema>;

/** Official Probe v1.0 scoring weights (must sum to 1.0) */
export const SCORING_WEIGHTS: Record<Category, number> = {
  reliability: 0.3,
  ui_ux: 0.25,
  performance: 0.2,
  security: 0.15,
  seo_a11y: 0.1,
};
export * from './url-guard.js';
