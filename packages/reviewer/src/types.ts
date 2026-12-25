import type { Severity } from '@probe/schemas';

export type CodeReviewCategory = 'security' | 'reliability' | 'accessibility' | 'maintainability';

export type SourceReviewMode = 'local' | 'github_tarball' | 'github_blob' | 'github_pr' | 'snippet' | 'web_folder';

export interface CodeReviewFinding {
  id: string;
  ruleId: string;
  category: CodeReviewCategory;
  severity: Severity;
  title: string;
  description: string;
  filePath: string;
  line: number;
  column?: number;
  snippet: string;
  confidence: number;
  source: 'static' | 'ai_review' | 'cross_file';
  suggestedFix: string;
  unifiedDiff?: string;
  copyFixPrompt: string;
}

export interface CodeReviewCoverage {
  sourceMode: SourceReviewMode;
  ref?: string;
  totalFilesSeen: number;
  filesScanned: number;
  skippedLargeFiles: number;
  skippedSensitiveFiles: number;
  skippedBinaryOrVendorFiles: number;
  truncated: boolean;
}

export interface CodeReviewHotspot {
  filePath: string;
  score: number;
  critical: number;
  warning: number;
  polish: number;
  maxComplexity: number;
}

export interface CircularDependencyCycle {
  chain: string[];
}

export interface DuplicateCodeBlock {
  files: string[];
  lineCount: number;
  preview: string;
}

export interface CodeComplexityMetrics {
  functionsAnalyzed: number;
  maxFunctionLines: number;
  maxFunctionName?: string;
  maxFunctionFile?: string;
  maxCyclomaticComplexity: number;
  avgCyclomaticComplexity: number;
  anyCount: number;
  tsIgnoreCount: number;
}

export interface CodeReviewReport {
  id: string;
  targetName: string;
  reviewedAt: string;
  durationMs: number;
  filesScanned: number;
  linesScanned: number;
  overallScore: number;
  scoreCapApplied?: string;
  categoryScores: Array<{
    category: CodeReviewCategory;
    label: string;
    score: number;
    weight: number;
  }>;
  summary: string;
  roastSummary: string;
  coverage: CodeReviewCoverage;
  complexity: CodeComplexityMetrics;
  hotspots: CodeReviewHotspot[];
  circularDependencies: CircularDependencyCycle[];
  duplicateBlocks: DuplicateCodeBlock[];
  aiProviderUsed?: 'nvidia' | 'groq' | 'openrouter' | 'skipped';
  aiTokens: number;
  appOverview?: {
    whatAppDoes: string;
    coreFlows: string[];
    appGlitches: string[];
    linesInspectedByAi: number;
    filesInspectedByAi: number;
  };
  findings: CodeReviewFinding[];
}

export interface ReviewOptions {
  aiReview?: boolean;
  aiProvider?: 'auto' | 'openrouter' | 'nvidia' | 'groq';
  nvidiaApiKey?: string;
  groqApiKey?: string;
  openRouterApiKey?: string;
  maxFiles?: number;
  onlyFiles?: string[];
  deepMode?: boolean;
}

export interface CollectedSourceFile {
  relPath: string;
  content: string;
  lines: number;
}

export const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'dist-win',
  'build',
  '.turbo',
  'coverage',
  'versions',
  'out',
  '.cache',
  '.vercel',
  '.output',
  'vendor',
  '__pycache__',
  '.venv',
]);

export const CODE_EXT = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.mts',
  '.cts',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.php',
  '.rb',
  '.cs',
  '.cpp',
  '.cc',
  '.c',
  '.h',
  '.hpp',
  '.dart',
  '.swift',
  '.vue',
  '.svelte',
  '.astro',
  '.prisma',
  '.graphql',
  '.gql',
  '.json',
  '.css',
  '.scss',
  '.sass',
  '.less',
  '.html',
  '.sql',
  '.yml',
  '.yaml',
  '.sh',
]);

export const MAX_LOCAL_FILES = 1000;
export const MAX_GITHUB_FILES = 400;
export const MAX_FILE_BYTES = 450_000;
export const MAX_WEB_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB web folder upload cap
export const ARCHIVE_EXT_RE = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/i;

export function isSensitiveFilename(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/');
  const base = normalized.slice(normalized.lastIndexOf('/') + 1).toLowerCase();
  if (base.startsWith('.env') && base !== '.env.example' && base !== '.env.sample') return true;
  if (base === '.env.example' || base === '.env.sample') return true; // skip env templates too to be conservative
  if (/\.(pem|key|crt|p12|pfx|secret|keystore|jks)$/i.test(base)) return true;
  if (base === 'id_rsa' || base === 'id_ed25519' || base === 'credentials.json') return true;
  return false;
}

export function isTestOrGeneratedFile(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/').toLowerCase();
  if (/\.(test|spec|stories)\.[cm]?[jt]sx?$/i.test(norm)) return true;
  if (/\.d\.ts$/i.test(norm)) return true;
  if (/\.min\.(js|css)$/i.test(norm)) return true;
  if (/\/__tests__\//.test(norm) || /^__tests__\//.test(norm)) return true;
  return false;
}

export function redactSecret(raw: string): string {
  if (raw.length <= 10) return '[REDACTED]';
  return `${raw.slice(0, 6)}...${raw.slice(-4)}`;
}

export function makeFixPrompt(params: {
  title: string;
  severity: Severity;
  filePath: string;
  line: number;
  snippet: string;
  suggestedFix: string;
}): string {
  return [
    `Fix this verified code review issue found by Probe:`,
    `- Title: ${params.title}`,
    `- Severity: ${params.severity.toUpperCase()}`,
    `- File: ${params.filePath}:${params.line}`,
    `- Code Snippet: ${params.snippet.trim().slice(0, 200)}`,
    `- Recommended Fix: ${params.suggestedFix}`,
    `- After applying the fix, preserve existing interfaces/tests and re-run Probe Code Review + typecheck.`,
  ].join('\n');
}
