import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { SeveritySchema, type Severity } from '@probe/schemas';

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  '.turbo',
  'coverage',
  'versions',
  'out',
]);

const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.css', '.html']);
const MAX_FILES = 350;
const MAX_FILE_BYTES = 260_000;

export type CodeReviewCategory = 'security' | 'reliability' | 'accessibility' | 'maintainability';

export interface CodeReviewFinding {
  id: string;
  ruleId: string;
  category: CodeReviewCategory;
  severity: Severity;
  title: string;
  description: string;
  filePath: string;
  line: number;
  snippet: string;
  confidence: number;
  source: 'static' | 'ai_review';
  suggestedFix: string;
  unifiedDiff?: string;
  copyFixPrompt: string;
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
  aiProviderUsed?: 'nvidia' | 'openrouter' | 'skipped';
  aiTokens: number;
  findings: CodeReviewFinding[];
}

export interface ReviewOptions {
  aiReview?: boolean;
  aiProvider?: 'auto' | 'openrouter' | 'nvidia';
  nvidiaApiKey?: string;
  openRouterApiKey?: string;
  maxFiles?: number;
  onlyFiles?: string[];
}

const AiFindingSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  category: z
    .string()
    .transform((v) => v.toLowerCase().trim())
    .pipe(z.enum(['security', 'reliability', 'accessibility', 'maintainability']).catch('reliability')),
  severity: z
    .string()
    .transform((v) => v.toLowerCase().trim())
    .pipe(SeveritySchema.catch('warning')),
  filePath: z.string().min(1).default('snippet.ts'),
  line: z.coerce
    .number()
    .catch(1)
    .transform((n) => (Number.isFinite(n) && n >= 1 ? Math.round(n) : 1)),
  confidence: z.coerce
    .number()
    .catch(0.85)
    .transform((c) => {
      const norm = c > 1 && c <= 100 ? c / 100 : c;
      return Math.max(0, Math.min(1, norm));
    }),
  suggestedFix: z.string().min(1),
});

const AiCodeReviewSchema = z.object({
  summary: z.string().min(1),
  findings: z.array(AiFindingSchema),
});

function isSensitiveFilename(relPath: string): boolean {
  const base = path.basename(relPath).toLowerCase();
  if (base.startsWith('.env')) return true;
  if (/\.(pem|key|crt|p12|pfx|secret)$/i.test(base)) return true;
  return false;
}

function redactSecret(raw: string): string {
  if (raw.length <= 10) return '[REDACTED]';
  return `${raw.slice(0, 6)}...${raw.slice(-4)}`;
}

function makeFixPrompt(params: {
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
    `- Code Snippet: ${params.snippet.trim().slice(0, 180)}`,
    `- Recommended Fix: ${params.suggestedFix}`,
    `- After applying the fix, preserve existing interfaces/tests and re-run Probe Code Review + typecheck.`,
  ].join('\n');
}

export function reviewSingleFileContent(relPath: string, content: string): CodeReviewFinding[] {
  const out: CodeReviewFinding[] = [];
  const lines = content.split(/\r?\n/);
  const norm = relPath.replace(/\\/g, '/');
  const isClientComponent = /^['"]use client['"]/.test(content.trimStart());
  const isTestFile = /\.(test|spec)\.[jt]sx?$/i.test(norm);
  if (isTestFile) return [];

  const push = (
    ruleId: string,
    category: CodeReviewCategory,
    severity: Severity,
    line: number,
    title: string,
    description: string,
    suggestedFix: string,
    confidence = 0.95,
    unifiedDiff?: string
  ) => {
    const snippet = (lines[line - 1] ?? '').trim().slice(0, 220);
    const id = `cr_${crypto.createHash('sha1').update(`${norm}:${line}:${ruleId}`).digest('hex').slice(0, 10)}`;
    out.push({
      id,
      ruleId,
      category,
      severity,
      title,
      description,
      filePath: norm,
      line,
      snippet,
      confidence,
      source: 'static',
      suggestedFix,
      ...(unifiedDiff ? { unifiedDiff } : {}),
      copyFixPrompt: makeFixPrompt({ title, severity, filePath: norm, line, snippet, suggestedFix }),
    });
  };

  // Oversized module maintainability check
  if (!isTestFile && lines.length > 550) {
    push(
      'maint-oversized-module',
      'maintainability',
      'polish',
      1,
      `Large source module (${lines.length} lines)`,
      `${norm} spans ${lines.length} lines, increasing review complexity and state coupling.`,
      'Split cohesive sub-components or domain utilities into separate single-purpose modules.',
      0.9
    );
  }

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

    // 1. Hardcoded secret literals in non-test source files
    if (!isTestFile) {
      const secretMatch = raw.match(
        /(sk_live_[A-Za-z0-9]{16,}|sk-or-v1-[A-Za-z0-9]{16,}|nvapi-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|-----BEGIN (?:RSA|EC|PRIVATE) KEY-----)/
      );
      if (secretMatch?.[1] && !/test|dummy|example|placeholder/i.test(raw)) {
        const redacted = redactSecret(secretMatch[1]);
        push(
          'sec-hardcoded-secret',
          'security',
          'critical',
          lineNum,
          `Hardcoded private credential literal (${redacted})`,
          `Detected literal secret token ${redacted} inside source code.`,
          'Revoke/rotate the exposed token immediately and read it strictly via server-side environment variables.',
          0.99
        );
      }
    }

    // 2. Private server env leak in "use client" module
    if (isClientComponent) {
      const envMatch = raw.match(/\bprocess\.env\.([A-Z0-9_]+)\b/);
      if (envMatch?.[1] && !envMatch[1].startsWith('NEXT_PUBLIC_') && envMatch[1] !== 'NODE_ENV') {
        push(
          'sec-client-env-leak',
          'security',
          'critical',
          lineNum,
          `Private env variable "${envMatch[1]}" referenced in Client Component`,
          `Client modules cannot safely read process.env.${envMatch[1]} and risk exposing secrets or resolving undefined.`,
          `Move access to a server Route Handler / Server Component or pass only sanitized non-secret flags.`,
          0.95
        );
      }
    }

    // 3. Dangerous DOM injection or dynamic eval
    if (
      (/(?:<[^>]*\bdangerouslySetInnerHTML\s*=|\beval\s*\(|new\s+Function\s*\()/.test(raw)) &&
      !/['"`]\s*(?:dangerouslySetInnerHTML|dynamic eval)/.test(raw)
    ) {
      push(
        'sec-unsafe-html',
        'security',
        'warning',
        lineNum,
        'Unsafe HTML injection or dynamic code evaluation',
        `Found ${raw.includes('dangerouslySetInnerHTML') ? 'dangerouslySetInnerHTML' : 'dynamic eval/Function'} call which can introduce XSS if input is unvalidated.`,
        'Render structured JSX directly or sanitize untrusted HTML with DOMPurify before rendering.',
        0.9
      );
    }

    // 4. Raw SQL string interpolation
    if (/(?:sql\.raw|\.query|\.execute)\s*\(\s*`[^`]*\$\{/.test(raw)) {
      push(
        'sec-sql-interpolation',
        'security',
        'critical',
        lineNum,
        'Unparameterized SQL template interpolation',
        'SQL query interpolates dynamic expressions directly into a template string, creating SQL injection risk.',
        'Use Drizzle ORM builders or parameterized placeholders instead of template interpolation.',
        0.92
      );
    }

    // 5. Swallowed empty catch block without intentional comment
    if (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(raw)) {
      push(
        'rel-empty-catch',
        'reliability',
        'warning',
        lineNum,
        'Empty catch block silently swallows errors',
        'An empty catch block hides runtime failures from logs and error boundaries.',
        'Surface an actionable error state/log, or explicitly comment why ignoring this failure is safe.',
        0.85
      );
    }

    // 6. Unchecked (await fetch(...)).json() without response.ok check
    if (/\(\s*await\s+fetch\s*\([^)]+\)\s*\)\.json\s*\(/.test(raw)) {
      push(
        'rel-unchecked-fetch-json',
        'reliability',
        'warning',
        lineNum,
        'Unchecked fetch().json() call bypasses HTTP status check',
        'Calling .json() directly on await fetch(...) throws opaque parse errors on HTML 500/404 responses.',
        'Assign `const res = await fetch(...)`, check `if (!res.ok) throw ...`, then parse JSON cleanly.',
        0.9
      );
    }

    // 7. Dead placeholder onClick={() => {}} handler (avoid matching doc/description strings)
    if (/<[^>]*\bonClick=\{\s*\(\s*\)\s*=>\s*\{\s*\}\s*\}/.test(raw)) {
      push(
        'rel-noop-handler',
        'reliability',
        'warning',
        lineNum,
        'Dead no-op button handler: onClick={() => {}}',
        'Control renders an interactive click handler whose body is empty.',
        'Implement the real click action or disable/remove the placeholder control.',
        0.95
      );
    }

    // 8. Missing alt text on <img>
    if (/<img\s+/i.test(raw) && !/\balt\s*=/.test(raw) && raw.includes('>')) {
      const fixed = raw.replace(/<img\s+/i, '<img alt="" ');
      const diff = `--- a/${norm}\n+++ b/${norm}\n@@ -${lineNum},1 +${lineNum},1 @@\n-${raw}\n+${fixed}`;
      push(
        'a11y-img-alt',
        'accessibility',
        'warning',
        lineNum,
        'Image element missing alt attribute',
        '<img> lacks an alt attribute required for screen readers.',
        'Add meaningful alt text (or alt="" for purely decorative images).',
        0.96,
        diff
      );
    }

    // 9. Unprotected SSR localStorage/sessionStorage read outside effect/window guard
    if (
      /\.(tsx|jsx|ts|js)$/.test(norm) &&
      !isTestFile &&
      /\b(?:localStorage|sessionStorage)\./.test(raw) &&
      !/typeof\s+window|useEffect/.test(content.slice(Math.max(0, content.indexOf(raw) - 240), content.indexOf(raw) + raw.length))
    ) {
      push(
        'perf-ssr-storage',
        'reliability',
        'warning',
        lineNum,
        'Unchecked Web Storage access risks SSR ReferenceError',
        'Accessing localStorage/sessionStorage without checking `typeof window !== "undefined"` or inside `useEffect` crashes SSR.',
        'Move storage access inside `useEffect` or guard with `typeof window !== "undefined"`.',
        0.82
      );
    }

    // 10. Unvalidated open redirect from query/searchParams
    if (
      !isTestFile &&
      /(?:NextResponse\.redirect|window\.location\.href\s*=)\s*.*(?:searchParams\.get|req\.nextUrl\.searchParams|query\.)/.test(raw)
    ) {
      push(
        'sec-unvalidated-redirect',
        'security',
        'critical',
        lineNum,
        'Unvalidated redirect from URL query parameter',
        'Redirecting directly using user-controlled query parameters enables open-redirect phishing attacks.',
        'Validate redirect targets against an explicit relative path prefix (`/`) or allowlisted origin before redirecting.',
        0.93
      );
    }

    // 11. External target="_blank" without rel="noopener noreferrer"
    if (
      /<a\b[^>]*\btarget\s*=\s*["']_blank["'][^>]*>/i.test(raw) &&
      !/\brel\s*=\s*["'][^"']*noopener/i.test(raw)
    ) {
      const fixed = raw.replace(/\btarget\s*=\s*(["'])_blank\1/i, 'target="_blank" rel="noopener noreferrer"');
      const diff = `--- a/${norm}\n+++ b/${norm}\n@@ -${lineNum},1 +${lineNum},1 @@\n-${raw}\n+${fixed}`;
      push(
        'sec-unsafe-target-blank',
        'security',
        'polish',
        lineNum,
        'External target="_blank" link missing rel="noopener noreferrer"',
        'Links opening a new tab without `rel="noopener noreferrer"` expose `window.opener` tabnabbing risks.',
        'Add `rel="noopener noreferrer"` alongside `target="_blank"`.',
        0.95,
        diff
      );
    }

    // 12. Synchronous res.json() / response.json() missing await
    if (
      !isTestFile &&
      /(?:const|let)\s+[A-Za-z_$][\w$]*\s*=\s*(?:res|response|resp)\.json\s*\(\s*\)/.test(raw)
    ) {
      push(
        'rel-unawaited-fetch-json',
        'reliability',
        'warning',
        lineNum,
        'Response.json() called without await',
        '`res.json()` returns a Promise; assigning it without `await` treats a Promise object as parsed payload.',
        'Await `res.json()` before reading payload fields and verify `res.ok` first.',
        0.91
      );
    }

    // 13. Non-semantic clickable <div> or <span> without ARIA role
    if (
      /<(?:div|span)\b[^>]*\bonClick\s*=/.test(raw) &&
      !/\brole\s*=/.test(raw)
    ) {
      push(
        'a11y-clickable-div',
        'accessibility',
        'warning',
        lineNum,
        'Non-semantic clickable <div>/<span> lacks ARIA role',
        'Interactive handlers on `<div>` or `<span>` are unreachable via keyboard Tab/Enter and invisible to screen readers.',
        'Use a semantic `<button type="button">` element instead of `<div onClick>`, or add `role="button"`, `tabIndex={0}`, and keyboard handler.',
        0.92
      );
    }

    // 14. React array index key in .map() JSX render
    if (
      /\.(tsx|jsx)$/.test(norm) &&
      /\.map\s*\(\s*\([^,)]+,\s*(idx|index|i)\s*\)\s*=>/.test(raw) &&
      /key=\{\s*(?:idx|index|i)\s*\}/.test(raw)
    ) {
      push(
        'rel-react-index-key',
        'reliability',
        'polish',
        lineNum,
        'Array index used as React key in dynamic list',
        'Using array indices as React `key` props causes state mismatches and rendering bugs when items reorder or delete.',
        'Use a stable unique entity ID (`item.id`) as the `key` prop instead of the array index.',
        0.88
      );
    }

    // 15. Leftover console.log / console.debug in UI component code
    if (
      /\.(tsx|jsx)$/.test(norm) &&
      !isTestFile &&
      (isClientComponent || /(?:components|app)\//.test(norm)) &&
      !/\bapi\//.test(norm) &&
      /\bconsole\.(?:log|debug)\s*\(/.test(raw)
    ) {
      push(
        'maint-console-leak',
        'maintainability',
        'polish',
        lineNum,
        'Debug console.log left in UI component',
        'Debug `console.log`/`console.debug` statements add browser console noise and can expose internal state.',
        'Remove leftover debug logging or gate behind structured telemetry.',
        0.87
      );
    }
  }

  return out;
}

async function collectDirectoryFiles(
  rootDir: string,
  limit = MAX_FILES,
  onlyFiles?: string[]
): Promise<Array<{ relPath: string; content: string; lines: number }>> {
  const collected: Array<{ relPath: string; content: string; lines: number }> = [];
  const allowSet =
    onlyFiles && onlyFiles.length > 0
      ? new Set(onlyFiles.map((f) => f.replace(/\\/g, '/').replace(/^\.\//, '')))
      : null;

  async function walk(dir: string): Promise<void> {
    if (collected.length >= limit) return;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const ent of entries) {
      if (collected.length >= limit) break;
      const full = path.join(dir, ent.name);
      const rel = path.relative(rootDir, full);
      if (ent.isDirectory()) {
        if (!IGNORE_DIRS.has(ent.name)) await walk(full);
      } else if (ent.isFile()) {
        if (isSensitiveFilename(rel)) continue;
        if (!CODE_EXT.has(path.extname(ent.name).toLowerCase())) continue;
        const normRel = rel.replace(/\\/g, '/');
        if (allowSet && !allowSet.has(normRel)) continue;
        const stat = await fs.stat(full).catch(() => null);
        if (!stat || stat.size > MAX_FILE_BYTES) continue;
        const content = await fs.readFile(full, 'utf8').catch(() => '');
        if (content) {
          collected.push({
            relPath: normRel,
            content,
            lines: content.split(/\r?\n/).length,
          });
        }
      }
    }
  }

  await walk(path.resolve(rootDir));
  return collected;
}

async function runAiCodeReview(params: {
  snippets: Array<{ relPath: string; content: string }>;
  provider: 'auto' | 'openrouter' | 'nvidia';
  nvidiaKey?: string;
  openRouterKey?: string;
}): Promise<{ summary?: string; findings: CodeReviewFinding[]; provider?: 'nvidia' | 'openrouter'; tokens: number }> {
  const nvidiaKey = params.nvidiaKey ?? process.env.NVIDIA_API_KEY;
  const openRouterKey = params.openRouterKey ?? process.env.OPENROUTER_API_KEY;
  if ((!nvidiaKey && !openRouterKey) || params.snippets.length === 0) {
    return { findings: [], tokens: 0 };
  }

  const prompt = [
    `You are Probe's Staff Security & Code Reviewer. Review ONLY the sanitized code excerpts below.`,
    `Identify genuine concurrency races, security risks, null dereferences, or UX bugs.`,
    `Ignore formatting preferences and avoid inventing files/lines that are not shown.`,
    `Return strict JSON: { "summary": string, "findings": [{ "title": string, "description": string, "category": "security"|"reliability"|"accessibility"|"maintainability", "severity": "critical"|"warning"|"polish", "filePath": string, "line": number, "confidence": number, "suggestedFix": string }] }.`,
    ``,
    ...params.snippets.map((s) => `=== FILE: ${s.relPath} ===\n${s.content.slice(0, 3_600)}`),
  ].join('\n\n');

  const tryCall = async (
    prov: 'nvidia' | 'openrouter',
    endpoint: string,
    apiKey: string,
    model: string
  ) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 4096,
          messages: [{ role: 'user', content: prompt }],
          ...(prov === 'openrouter' ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const raw = (data.choices?.[0]?.message?.content ?? '').trim();
      const sIdx = raw.indexOf('{');
      const eIdx = raw.lastIndexOf('}');
      if (sIdx < 0 || eIdx <= sIdx) return null;
      const parsed = AiCodeReviewSchema.safeParse(JSON.parse(raw.slice(sIdx, eIdx + 1)));
      if (!parsed.success) return null;

      const tokens = (data.usage?.prompt_tokens ?? 0) + (data.usage?.completion_tokens ?? 0);
      const findings: CodeReviewFinding[] = parsed.data.findings
        .filter((f) => f.confidence >= 0.75)
        .map((f, idx) => ({
          id: `crai_${idx}_${crypto.createHash('sha1').update(`${f.filePath}:${f.title}`).digest('hex').slice(0, 8)}`,
          ruleId: 'ai-deep-review',
          category: f.category,
          severity: f.severity,
          title: f.title,
          description: f.description,
          filePath: f.filePath,
          line: f.line,
          snippet: '',
          confidence: f.confidence,
          source: 'ai_review',
          suggestedFix: f.suggestedFix,
          copyFixPrompt: makeFixPrompt({
            title: f.title,
            severity: f.severity,
            filePath: f.filePath,
            line: f.line,
            snippet: f.description,
            suggestedFix: f.suggestedFix,
          }),
        }));

      return { summary: parsed.data.summary, findings, provider: prov, tokens };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  if (params.provider !== 'openrouter' && nvidiaKey) {
    const res = await tryCall(
      'nvidia',
      'https://integrate.api.nvidia.com/v1/chat/completions',
      nvidiaKey,
      process.env.NVIDIA_CODE_MODEL ?? 'meta/llama-3.1-70b-instruct'
    );
    if (res) return res;
  }
  if (params.provider !== 'nvidia' && openRouterKey) {
    const res = await tryCall(
      'openrouter',
      'https://openrouter.ai/api/v1/chat/completions',
      openRouterKey,
      process.env.OPENROUTER_CODE_MODEL ?? 'nvidia/nemotron-3.5-super-vl:free'
    );
    if (res) return res;
  }
  return { findings: [], tokens: 0 };
}

function finalizeReport(params: {
  targetName: string;
  startedAt: number;
  filesScanned: number;
  linesScanned: number;
  findings: CodeReviewFinding[];
  aiSummary?: string;
  aiProviderUsed?: 'nvidia' | 'openrouter' | 'skipped';
  aiTokens: number;
}): CodeReviewReport {
  const weights: Array<{ category: CodeReviewCategory; label: string; weight: number }> = [
    { category: 'security', label: 'Security', weight: 0.35 },
    { category: 'reliability', label: 'Reliability', weight: 0.35 },
    { category: 'accessibility', label: 'Accessibility', weight: 0.15 },
    { category: 'maintainability', label: 'Maintainability', weight: 0.15 },
  ];

  const categoryScores = weights.map((w) => {
    const items = params.findings.filter((f) => f.category === w.category);
    let score = 100;
    for (const f of items) {
      score -= f.severity === 'critical' ? 24 : f.severity === 'warning' ? 9 : 3;
    }
    return { ...w, score: Math.max(0, Math.min(100, score)) };
  });

  let overallScore = Math.round(categoryScores.reduce((sum, c) => sum + c.score * c.weight, 0));
  let scoreCapApplied: string | undefined;
  if (params.findings.some((f) => f.category === 'security' && f.severity === 'critical') && overallScore > 59) {
    overallScore = 59;
    scoreCapApplied = 'Capped at 59 due to critical security vulnerability or secret exposure.';
  }

  return {
    id: `rev_${crypto.randomBytes(6).toString('hex')}`,
    targetName: params.targetName,
    reviewedAt: new Date().toISOString(),
    durationMs: Date.now() - params.startedAt,
    filesScanned: params.filesScanned,
    linesScanned: params.linesScanned,
    overallScore,
    ...(scoreCapApplied ? { scoreCapApplied } : {}),
    categoryScores,
    summary:
      params.aiSummary ??
      `Reviewed ${params.filesScanned} file(s) (${params.linesScanned} lines); identified ${params.findings.length} finding(s).`,
    aiProviderUsed: params.aiProviderUsed ?? 'skipped',
    aiTokens: params.aiTokens,
    findings: params.findings,
  };
}

async function analyzeCollectedFiles(params: {
  targetName: string;
  startedAt: number;
  files: Array<{ relPath: string; content: string; lines: number }>;
  options?: ReviewOptions;
}): Promise<CodeReviewReport> {
  const allFindings: CodeReviewFinding[] = [];
  let linesScanned = 0;

  for (const f of params.files) {
    linesScanned += f.lines;
    allFindings.push(...reviewSingleFileContent(f.relPath, f.content));
  }

  let aiSummary: string | undefined;
  let aiProviderUsed: 'nvidia' | 'openrouter' | 'skipped' = 'skipped';
  let aiTokens = 0;

  if (params.options?.aiReview && params.files.length > 0) {
    const flaggedPaths = new Set(allFindings.map((f) => f.filePath));
    const priorityFiles = [
      ...params.files.filter((f) => flaggedPaths.has(f.relPath)),
      ...params.files.filter((f) => !flaggedPaths.has(f.relPath)),
    ].slice(0, 3);

    const ai = await runAiCodeReview({
      snippets: priorityFiles,
      provider: params.options.aiProvider ?? 'auto',
      nvidiaKey: params.options.nvidiaApiKey,
      openRouterKey: params.options.openRouterApiKey,
    });
    if (ai.provider) aiProviderUsed = ai.provider;
    aiSummary = ai.summary;
    aiTokens = ai.tokens;
    allFindings.push(...ai.findings);
  }

  const order: Record<Severity, number> = { critical: 0, warning: 1, polish: 2 };
  allFindings.sort((a, b) => order[a.severity] - order[b.severity]);

  return finalizeReport({
    targetName: params.targetName,
    startedAt: params.startedAt,
    filesScanned: params.files.length,
    linesScanned,
    findings: allFindings,
    aiSummary,
    aiProviderUsed,
    aiTokens,
  });
}

export async function reviewSourceDirectory(
  rootDir: string,
  options?: ReviewOptions
): Promise<CodeReviewReport> {
  const startedAt = Date.now();
  const files = await collectDirectoryFiles(rootDir, options?.maxFiles ?? MAX_FILES, options?.onlyFiles);
  return analyzeCollectedFiles({
    targetName: path.basename(path.resolve(rootDir)) || rootDir,
    startedAt,
    files,
    options,
  });
}

export interface ParsedGitHubTarget {
  owner: string;
  repo: string;
  kind: 'repo' | 'tree' | 'blob';
  ref?: string;
  subPath?: string;
}

export function parseGitHubUrl(rawUrl: string): ParsedGitHubTarget | null {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.hostname.toLowerCase() !== 'github.com') {
    return null;
  }
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0]!;
  const repo = parts[1]!.replace(/\.git$/i, '');
  if (!/^[A-Za-z0-9_.-]{1,80}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) {
    return null;
  }
  if (parts.length >= 4 && (parts[2] === 'blob' || parts[2] === 'tree')) {
    const ref = parts[3]!;
    const subPath = parts.slice(4).join('/');
    if (!/^[A-Za-z0-9_.-]{1,120}$/.test(ref)) return null;
    return {
      owner,
      repo,
      kind: parts[2],
      ref,
      ...(subPath ? { subPath } : {}),
    };
  }
  return { owner, repo, kind: 'repo' };
}

async function fetchGitHubJson<T>(url: string, token?: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ProbeQA-Reviewer/1.0',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) {
      if (res.status === 404) throw new Error('GitHub repository or file not found (or private).');
      if (res.status === 403) throw new Error('GitHub API rate limit reached; set GITHUB_TOKEN or retry later.');
      throw new Error(`GitHub API error (${res.status}).`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGitHubRawText(url: string, token?: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'ProbeQA-Reviewer/1.0',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.length > MAX_FILE_BYTES) return null;
    return text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function reviewGitHubTarget(params: {
  repoUrl: string;
  options?: ReviewOptions;
  githubToken?: string;
}): Promise<CodeReviewReport> {
  const parsed = parseGitHubUrl(params.repoUrl);
  if (!parsed) {
    throw new Error('Provide a valid public https://github.com/owner/repo URL.');
  }
  const startedAt = Date.now();
  const token = params.githubToken ?? process.env.GITHUB_TOKEN;

  if (parsed.kind === 'blob' && parsed.ref && parsed.subPath) {
    const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${parsed.ref}/${parsed.subPath}`;
    const content = await fetchGitHubRawText(rawUrl, token);
    if (!content) {
      throw new Error(`Unable to fetch GitHub file: ${parsed.subPath}`);
    }
    return analyzeCollectedFiles({
      targetName: `${parsed.owner}/${parsed.repo}:${parsed.subPath}`,
      startedAt,
      files: [{ relPath: parsed.subPath, content, lines: content.split(/\r?\n/).length }],
      options: params.options,
    });
  }

  let ref = parsed.ref;
  if (!ref) {
    const repoMeta = await fetchGitHubJson<{ default_branch?: string }>(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
      token
    );
    ref = repoMeta.default_branch || 'main';
  }

  const treeData = await fetchGitHubJson<{
    tree?: Array<{ path?: string; type?: string; size?: number }>;
  }>(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`, token);

  const maxRemoteFiles = Math.min(params.options?.maxFiles ?? 16, 20);
  const subPrefix = parsed.subPath ? `${parsed.subPath.replace(/\/$/, '')}/` : '';
  const candidatePaths = (treeData.tree ?? [])
    .filter((entry) => {
      if (entry.type !== 'blob' || !entry.path) return false;
      if (subPrefix && !entry.path.startsWith(subPrefix)) return false;
      const segs = entry.path.split('/');
      if (segs.some((s) => IGNORE_DIRS.has(s))) return false;
      if (isSensitiveFilename(entry.path)) return false;
      if (/\.(test|spec)\.[jt]sx?$/i.test(entry.path)) return false;
      if (!CODE_EXT.has(path.extname(entry.path).toLowerCase())) return false;
      if (typeof entry.size === 'number' && entry.size > MAX_FILE_BYTES) return false;
      return true;
    })
    .sort((a, b) => {
      const aSrc = /(?:^|\/)src\//.test(a.path!) ? 0 : 1;
      const bSrc = /(?:^|\/)src\//.test(b.path!) ? 0 : 1;
      return aSrc - bSrc;
    })
    .slice(0, maxRemoteFiles)
    .map((e) => e.path!);

  const fetched = await Promise.all(
    candidatePaths.map(async (relPath) => {
      const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${ref}/${relPath}`;
      const content = await fetchGitHubRawText(rawUrl, token);
      if (!content) return null;
      return { relPath, content, lines: content.split(/\r?\n/).length };
    })
  );

  const files = fetched.filter((x): x is NonNullable<typeof x> => x !== null);
  return analyzeCollectedFiles({
    targetName: `${parsed.owner}/${parsed.repo}${parsed.subPath ? `/${parsed.subPath}` : ''} (${ref})`,
    startedAt,
    files,
    options: params.options,
  });
}

export async function reviewCodeSnippet(params: {
  filename: string;
  code: string;
  options?: ReviewOptions;
}): Promise<CodeReviewReport> {
  const startedAt = Date.now();
  return analyzeCollectedFiles({
    targetName: params.filename,
    startedAt,
    files: [{ relPath: params.filename, content: params.code, lines: params.code.split(/\r?\n/).length }],
    options: params.options,
  });
}
