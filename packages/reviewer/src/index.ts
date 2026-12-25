import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { acquireProviderKey, getAiPoolStatus } from '@probe/ai';
import { SeveritySchema, type Severity } from '@probe/schemas';
import { analyzeFileWithAst, type FileComplexityStats } from './ast-analyzer.js';
import {
  aggregateComplexity,
  buildRoastSummary,
  computeHotspots,
  detectCircularDependencies,
  detectDuplicateBlocks,
} from './cross-file.js';
import {
  extractSourceFilesFromTarGz,
  fetchGitHubTargetFiles,
  normalizeGitHubRepoInput,
  parseGitHubUrl,
  type ParsedGitHubTarget,
} from './github.js';
import {
  ARCHIVE_EXT_RE,
  CODE_EXT,
  IGNORE_DIRS,
  MAX_FILE_BYTES,
  MAX_LOCAL_FILES,
  MAX_WEB_UPLOAD_BYTES,
  isSensitiveFilename,
  isTestOrGeneratedFile,
  makeFixPrompt,
  type CodeReviewCategory,
  type CodeReviewCoverage,
  type CodeReviewFinding,
  type CodeReviewReport,
  type CollectedSourceFile,
  type ReviewOptions,
} from './types.js';

export type {
  CodeReviewCategory,
  CodeReviewCoverage,
  CodeReviewFinding,
  CodeReviewHotspot,
  CodeReviewReport,
  CircularDependencyCycle,
  CodeComplexityMetrics,
  DuplicateCodeBlock,
  ReviewOptions,
  SourceReviewMode,
} from './types.js';

export type { ParsedGitHubTarget };
export {
  ARCHIVE_EXT_RE,
  CODE_EXT,
  IGNORE_DIRS,
  MAX_FILE_BYTES,
  MAX_WEB_UPLOAD_BYTES,
  extractSourceFilesFromTarGz,
  isSensitiveFilename,
  isTestOrGeneratedFile,
  normalizeGitHubRepoInput,
  parseGitHubUrl,
};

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
  whatAppDoes: z.string().optional(),
  coreFlows: z.array(z.string()).optional(),
  appGlitches: z.array(z.string()).optional(),
  findings: z.array(AiFindingSchema),
});

/**
 * Single-file entry point backed by the real TypeScript Compiler API AST engine.
 * Preserves backwards compatibility with existing CLI/test callers.
 */
export function reviewSingleFileContent(relPath: string, content: string): CodeReviewFinding[] {
  if (isTestOrGeneratedFile(relPath)) return [];
  return analyzeFileWithAst(relPath, content).findings;
}

async function collectDirectoryFiles(
  rootDir: string,
  limit = MAX_LOCAL_FILES,
  onlyFiles?: string[]
): Promise<{ files: CollectedSourceFile[]; coverage: CodeReviewCoverage }> {
  const collected: CollectedSourceFile[] = [];
  const allowSet =
    onlyFiles && onlyFiles.length > 0
      ? new Set(onlyFiles.map((f) => f.replace(/\\/g, '/').replace(/^\.\//, '')))
      : null;

  let totalFilesSeen = 0;
  let skippedLargeFiles = 0;
  let skippedSensitiveFiles = 0;
  let skippedBinaryOrVendorFiles = 0;
  let truncated = false;

  async function walk(dir: string): Promise<void> {
    if (collected.length >= limit) {
      truncated = true;
      return;
    }
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const ent of entries) {
      if (collected.length >= limit) {
        truncated = true;
        break;
      }
      const full = path.join(dir, ent.name);
      const rel = path.relative(rootDir, full);
      const normRel = rel.replace(/\\/g, '/');

      if (ent.isDirectory()) {
        if (!IGNORE_DIRS.has(ent.name)) await walk(full);
      } else if (ent.isFile()) {
        totalFilesSeen++;
        if (isSensitiveFilename(normRel)) {
          skippedSensitiveFiles++;
          continue;
        }
        if (isTestOrGeneratedFile(normRel)) {
          skippedBinaryOrVendorFiles++;
          continue;
        }
        if (!CODE_EXT.has(path.extname(ent.name).toLowerCase())) {
          skippedBinaryOrVendorFiles++;
          continue;
        }
        if (allowSet && !allowSet.has(normRel)) continue;
        const stat = await fs.stat(full).catch(() => null);
        if (!stat) continue;
        if (stat.size > MAX_FILE_BYTES) {
          skippedLargeFiles++;
          continue;
        }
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
  return {
    files: collected,
    coverage: {
      sourceMode: 'local',
      totalFilesSeen,
      filesScanned: collected.length,
      skippedLargeFiles,
      skippedSensitiveFiles,
      skippedBinaryOrVendorFiles,
      truncated,
    },
  };
}

async function runAiCodeReviewBatch(params: {
  snippets: Array<{ relPath: string; content: string; label?: string }>;
  provider: 'auto' | 'openrouter' | 'nvidia' | 'groq';
  nvidiaKey?: string;
  groqKey?: string;
  openRouterKey?: string;
  charLimit: number;
  deepMode?: boolean;
}): Promise<{
  summary?: string;
  whatAppDoes?: string;
  coreFlows: string[];
  appGlitches: string[];
  findings: CodeReviewFinding[];
  provider?: 'nvidia' | 'groq' | 'openrouter';
  tokens: number;
  overcrowded?: boolean;
}> {
  const pool = getAiPoolStatus();
  const hasNvidia = Boolean(params.nvidiaKey?.trim()) || pool.nvidiaTotalKeys > 0;
  const hasGroq = Boolean(params.groqKey?.trim()) || pool.groqTotalKeys > 0;
  const hasOpenRouter = Boolean(params.openRouterKey?.trim()) || pool.openRouterTotalKeys > 0;
  if ((!hasNvidia && !hasGroq && !hasOpenRouter) || params.snippets.length === 0) {
    return { coreFlows: [], appGlitches: [], findings: [], tokens: 0 };
  }

  const prompt = [
    `You are Probe's Principal Security, Architecture & UX Code Reviewer.`,
    `Inspect EVERY numbered line below carefully (line-by-line) and identify:`,
    `1. whatAppDoes: 1-2 crisp sentences describing what this application or module actually does ("use of app").`,
    `2. coreFlows: 2-5 key user/system flows present in the code (e.g. "Checkout API", "Auth Session", "GitHub Ingestion").`,
    `3. appGlitches: 1-6 concrete user-facing product glitches, half-wired features, broken states, or crash paths in these lines.`,
    `4. findings: real engineering defects (auth/IDOR bypasses, SQL/cmd injection, SSRF, swallowed fetch errors, dead onClick handlers, race conditions, null dereferences, accessibility gaps).`,
    `Ignore formatting nitpicks and NEVER invent files or lines not shown below.`,
    `Return ONLY strict JSON matching: { "summary": string, "whatAppDoes": string, "coreFlows": string[], "appGlitches": string[], "findings": [{ "title": string, "description": string, "category": "security"|"reliability"|"accessibility"|"maintainability", "severity": "critical"|"warning"|"polish", "filePath": string, "line": number, "confidence": number, "suggestedFix": string }] }.`,
    ``,
    ...params.snippets.map((s) => `=== FILE: ${s.label ?? s.relPath} ===\n${s.content.slice(0, params.charLimit)}`),
  ].join('\n\n');

  const tryCall = async (
    prov: 'nvidia' | 'groq' | 'openrouter',
    endpoint: string,
    apiKey: string,
    model: string,
    useResponseFormat = prov === 'openrouter' || prov === 'groq',
    disableThinking = prov === 'nvidia' && /nemotron-3|qwen4/i.test(model)
  ): Promise<{
    summary?: string;
    whatAppDoes?: string;
    coreFlows: string[];
    appGlitches: string[];
    findings: CodeReviewFinding[];
    provider?: 'nvidia' | 'groq' | 'openrouter';
    tokens: number;
    status?: number;
  } | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const payload: Record<string, unknown> = {
        model,
        temperature: 0.1,
        max_tokens: 2400,
        messages: [{ role: 'user', content: prompt }],
      };
      if (useResponseFormat) {
        payload.response_format = { type: 'json_object' };
      }
      if (disableThinking) {
        // Fast JSON mode for Nemotron-3.5 / Qwen4 models (~2.6-3.3s on NVIDIA NIM)
        payload.chat_template_kwargs = { enable_thinking: false };
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 400 && (useResponseFormat || disableThinking)) {
        return tryCall(prov, endpoint, apiKey, model, false, false);
      }
      if (!res.ok) return { coreFlows: [], appGlitches: [], findings: [], tokens: 0, status: res.status };
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const msg = data.choices?.[0]?.message;
      const raw = ((msg?.content ?? '').trim() || (msg?.reasoning_content ?? ''))
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .trim();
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

      return {
        summary: parsed.data.summary,
        whatAppDoes: parsed.data.whatAppDoes,
        coreFlows: parsed.data.coreFlows ?? [],
        appGlitches: parsed.data.appGlitches ?? [],
        findings,
        provider: prov,
        tokens,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  let hitOvercrowded = false;

  const tryGroqTier = async () => {
    if (!hasGroq) return null;
    const groqModels = process.env.GROQ_CODE_MODEL
      ? [process.env.GROQ_CODE_MODEL]
      : ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
    const acq = acquireProviderKey('groq', params.groqKey);
    if (!acq.ok) {
      if (acq.reason === 'OVERCROWDED') hitOvercrowded = true;
      return null;
    }
    try {
      for (const model of groqModels) {
        const res = await tryCall(
          'groq',
          'https://api.groq.com/openai/v1/chat/completions',
          acq.slot.key,
          model,
          model !== 'openai/gpt-oss-20b',
          false
        );
        if (res?.summary) {
          acq.slot.reportSuccess();
          return res;
        }
        if (res?.status === 429 || res?.status === 503) {
          acq.slot.reportRateLimit(20);
          hitOvercrowded = true;
          break;
        }
      }
    } finally {
      acq.slot.release();
    }
    return null;
  };

  const tryNvidiaTier = async () => {
    if (!hasNvidia) return null;
    const nvidiaModels = process.env.NVIDIA_CODE_MODEL
      ? [process.env.NVIDIA_CODE_MODEL]
      : params.deepMode
        ? ['nvidia/nemotron-3.5-super-vl-120b-a12b', 'nvidia/nemotron-3.5-lightning-30b-a3b']
        : ['nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia/nemotron-3.5-super-vl-120b-a12b'];

    for (const model of nvidiaModels) {
      const tried = new Set<string>();
      const maxAttempts = params.nvidiaKey ? 1 : Math.min(Math.max(pool.nvidiaTotalKeys, 1), 5);
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const acq = acquireProviderKey('nvidia', params.nvidiaKey, tried);
        if (!acq.ok) {
          if (acq.reason === 'OVERCROWDED') hitOvercrowded = true;
          break;
        }
        tried.add(acq.slot.key);
        try {
          const res = await tryCall('nvidia', 'https://integrate.api.nvidia.com/v1/chat/completions', acq.slot.key, model);
          if (res?.summary) {
            acq.slot.reportSuccess();
            return res;
          }
          if (res?.status === 429 || res?.status === 503) {
            acq.slot.reportRateLimit();
            hitOvercrowded = true;
            continue;
          }
          if (res?.status === 404 || res?.status === 410) {
            break;
          }
          acq.slot.reportTransientError();
          break;
        } finally {
          acq.slot.release();
        }
      }
    }
    return null;
  };

  const tryOpenRouterTier = async () => {
    if (!hasOpenRouter) return null;
    const models = process.env.OPENROUTER_CODE_MODEL
      ? [process.env.OPENROUTER_CODE_MODEL]
      : ['nvidia/nemotron-3.5-lightning:free', 'nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-26b-a4b-it:free'];
    const acq = acquireProviderKey('openrouter', params.openRouterKey);
    if (!acq.ok) {
      if (acq.reason === 'OVERCROWDED') hitOvercrowded = true;
      return null;
    }
    try {
      for (const model of models) {
        const res = await tryCall('openrouter', 'https://openrouter.ai/api/v1/chat/completions', acq.slot.key, model);
        if (res?.summary) {
          acq.slot.reportSuccess();
          return res;
        }
        if (res?.status === 429 || res?.status === 503) {
          acq.slot.reportRateLimit();
          hitOvercrowded = true;
        }
      }
    } finally {
      acq.slot.release();
    }
    return null;
  };

  if (params.provider === 'groq') {
    const r = await tryGroqTier();
    if (r) return r;
  } else if (params.provider === 'nvidia') {
    const r = await tryNvidiaTier();
    if (r) return r;
  } else if (params.provider === 'openrouter') {
    const r = await tryOpenRouterTier();
    if (r) return r;
  } else {
    // Auto routing: Standard single-batch runs use sub-second Groq 120B first; Deep multi-batch fan-out uses 10-key NVIDIA NIM first to avoid single-key TPM bottlenecks
    const order = params.deepMode
      ? [tryNvidiaTier, tryGroqTier, tryOpenRouterTier]
      : [tryGroqTier, tryNvidiaTier, tryOpenRouterTier];
    for (const runTier of order) {
      const r = await runTier();
      if (r) return r;
    }
  }
  return { coreFlows: [], appGlitches: [], findings: [], tokens: 0, ...(hitOvercrowded ? { overcrowded: true } : {}) };
}

function buildLineChunks(
  files: CollectedSourceFile[],
  maxChunks: number,
  linesPerChunk = 150
): {
  chunks: Array<{ relPath: string; content: string; label: string; linesCount: number }>;
  linesInspected: number;
  filesInspected: number;
} {
  const chunks: Array<{ relPath: string; content: string; label: string; linesCount: number }> = [];
  const fileSet = new Set<string>();
  let linesInspected = 0;

  for (const file of files) {
    if (chunks.length >= maxChunks) break;
    const rawLines = file.content.split(/\r?\n/);
    for (let start = 0; start < rawLines.length; start += linesPerChunk) {
      if (chunks.length >= maxChunks) break;
      const slice = rawLines.slice(start, start + linesPerChunk);
      const numbered = slice.map((ln, idx) => `${start + idx + 1}: ${ln}`).join('\n');
      const endLine = start + slice.length;
      chunks.push({
        relPath: file.relPath,
        label: rawLines.length > linesPerChunk ? `${file.relPath} (L${start + 1}-L${endLine})` : file.relPath,
        content: numbered,
        linesCount: slice.length,
      });
      fileSet.add(file.relPath);
      linesInspected += slice.length;
    }
  }
  return { chunks, linesInspected, filesInspected: fileSet.size };
}

async function runAiCodeReview(params: {
  files: CollectedSourceFile[];
  provider: 'auto' | 'openrouter' | 'nvidia' | 'groq';
  nvidiaKey?: string;
  groqKey?: string;
  openRouterKey?: string;
  deepMode?: boolean;
  maxChunks?: number;
}): Promise<{
  summary?: string;
  whatAppDoes?: string;
  coreFlows: string[];
  appGlitches: string[];
  linesInspectedByAi: number;
  filesInspectedByAi: number;
  findings: CodeReviewFinding[];
  provider?: 'nvidia' | 'groq' | 'openrouter';
  tokens: number;
}> {
  const charLimit = params.deepMode ? 6_800 : 5_200;
  const { chunks, linesInspected, filesInspected } = buildLineChunks(
    params.files,
    params.maxChunks ?? (params.deepMode ? 24 : 10),
    params.deepMode ? 170 : 140
  );
  if (chunks.length === 0) {
    return { coreFlows: [], appGlitches: [], linesInspectedByAi: 0, filesInspectedByAi: 0, findings: [], tokens: 0 };
  }

  if (chunks.length <= 2) {
    const single = await runAiCodeReviewBatch({
      snippets: chunks,
      provider: params.provider,
      nvidiaKey: params.nvidiaKey,
      groqKey: params.groqKey,
      openRouterKey: params.openRouterKey,
      charLimit,
      deepMode: params.deepMode,
    });
    if (!single.summary && single.overcrowded) {
      return {
        summary: 'AI engines are currently overcrowded (rate limit/concurrency cap); deterministic AST + cross-file review completed in full.',
        coreFlows: [],
        appGlitches: [],
        linesInspectedByAi: 0,
        filesInspectedByAi: 0,
        findings: [],
        tokens: 0,
      };
    }
    return {
      ...single,
      linesInspectedByAi: single.summary ? linesInspected : 0,
      filesInspectedByAi: single.summary ? filesInspected : 0,
    };
  }

  // Parallel line-chunk fan-out across our multi-key pool (2 chunks per worker request)
  const batches: Array<Array<{ relPath: string; content: string; label: string }>> = [];
  for (let i = 0; i < chunks.length; i += 2) {
    batches.push(chunks.slice(i, i + 2));
  }
  const settled = await Promise.allSettled(
    batches.map((batch) =>
      runAiCodeReviewBatch({
        snippets: batch,
        provider: params.provider,
        nvidiaKey: params.nvidiaKey,
        groqKey: params.groqKey,
        openRouterKey: params.openRouterKey,
        charLimit,
        deepMode: true,
      })
    )
  );

  const combined: CodeReviewFinding[] = [];
  const dedup = new Set<string>();
  const summaries: string[] = [];
  const purposeParts: string[] = [];
  const flowSet = new Set<string>();
  const glitchSet = new Set<string>();
  let tokens = 0;
  let providerUsed: 'nvidia' | 'groq' | 'openrouter' | undefined;
  let anyOvercrowded = false;

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled') continue;
    const r = outcome.value;
    tokens += r.tokens;
    if (!providerUsed && r.provider) providerUsed = r.provider;
    if (r.overcrowded) anyOvercrowded = true;
    if (r.summary) summaries.push(r.summary);
    if (r.whatAppDoes && !purposeParts.includes(r.whatAppDoes)) purposeParts.push(r.whatAppDoes);
    for (const fl of r.coreFlows) if (fl.trim()) flowSet.add(fl.trim());
    for (const gl of r.appGlitches) if (gl.trim()) glitchSet.add(gl.trim());
    for (const f of r.findings) {
      const k = `${f.filePath}:${f.line}:${f.title.toLowerCase()}`;
      if (dedup.has(k)) continue;
      dedup.add(k);
      combined.push(f);
    }
  }

  let finalSummary = summaries[0];
  if (summaries.length > 1) {
    finalSummary = `${summaries[0]} (Line-by-line AI inspected ${linesInspected.toLocaleString()} lines across ${filesInspected} file(s) in ${summaries.length} worker batch(es).)`;
  } else if (!finalSummary && anyOvercrowded) {
    finalSummary = 'AI key pool hit temporary capacity limit (overcrowded); deterministic AST + cross-file review completed across all files.';
  }
  return {
    ...(finalSummary ? { summary: finalSummary } : {}),
    ...(purposeParts[0] ? { whatAppDoes: purposeParts.slice(0, 2).join(' ') } : {}),
    coreFlows: Array.from(flowSet).slice(0, 8),
    appGlitches: Array.from(glitchSet).slice(0, 10),
    linesInspectedByAi: summaries.length > 0 ? linesInspected : 0,
    filesInspectedByAi: summaries.length > 0 ? filesInspected : 0,
    findings: combined,
    ...(providerUsed ? { provider: providerUsed } : {}),
    tokens,
  };
}

function finalizeReport(params: {
  targetName: string;
  startedAt: number;
  filesScanned: number;
  linesScanned: number;
  findings: CodeReviewFinding[];
  coverage: CodeReviewCoverage;
  statsList: FileComplexityStats[];
  cycles: ReturnType<typeof detectCircularDependencies>;
  duplicates: ReturnType<typeof detectDuplicateBlocks>;
  aiSummary?: string;
  aiProviderUsed?: 'nvidia' | 'groq' | 'openrouter' | 'skipped';
  aiTokens: number;
  appOverview?: {
    whatAppDoes: string;
    coreFlows: string[];
    appGlitches: string[];
    linesInspectedByAi: number;
    filesInspectedByAi: number;
  };
  deepMode?: boolean;
}): CodeReviewReport {
  const weights: Array<{ category: CodeReviewCategory; label: string; weight: number }> = [
    { category: 'security', label: 'Security', weight: 0.35 },
    { category: 'reliability', label: 'Reliability', weight: 0.35 },
    { category: 'accessibility', label: 'Accessibility', weight: 0.15 },
    { category: 'maintainability', label: 'Maintainability', weight: 0.15 },
  ];

  if (params.filesScanned === 0) {
    const emptyMsg = `No scannable source files found in "${params.targetName}" (${params.coverage.totalFilesSeen} total entries seen: ${params.coverage.skippedBinaryOrVendorFiles} excluded/binary/unsupported, ${params.coverage.skippedLargeFiles} >450KB, ${params.coverage.skippedSensitiveFiles} secret files). Select a folder containing source code files.`;
    const emptyFinding: CodeReviewFinding = {
      id: `cr_empty_${crypto.createHash('sha1').update(params.targetName).digest('hex').slice(0, 8)}`,
      ruleId: 'rev-no-scannable-files',
      category: 'reliability',
      severity: 'warning',
      title: 'Zero scannable source files found in target',
      description: emptyMsg,
      filePath: params.targetName,
      line: 1,
      snippet: `${params.coverage.totalFilesSeen} total entries seen, 0 matching source files`,
      confidence: 1,
      source: 'static',
      suggestedFix: 'Select your repository root or src/ folder directly (do not upload empty directories or .zip archives).',
      copyFixPrompt: emptyMsg,
    };
    return {
      id: `rev_${crypto.randomBytes(6).toString('hex')}`,
      targetName: params.targetName,
      reviewedAt: new Date().toISOString(),
      durationMs: Date.now() - params.startedAt,
      filesScanned: 0,
      linesScanned: 0,
      overallScore: 0,
      categoryScores: weights.map((w) => ({ ...w, score: 0 })),
      summary: emptyMsg,
      roastSummary: emptyMsg,
      coverage: params.coverage,
      complexity: aggregateComplexity(params.statsList),
      hotspots: [],
      circularDependencies: [],
      duplicateBlocks: [],
      aiProviderUsed: 'skipped',
      aiTokens: 0,
      findings: [emptyFinding],
    };
  }

  const categoryScores = weights.map((w) => {
    const items = params.findings.filter((f) => f.category === w.category);
    const hasCritical = items.some((f) => f.severity === 'critical');
    const ruleHits = new Map<string, number>();
    let score = 100;
    for (const f of items) {
      const count = (ruleHits.get(f.ruleId) ?? 0) + 1;
      ruleHits.set(f.ruleId, count);
      if (f.severity === 'critical') {
        score -= count === 1 ? 24 : 14;
      } else if (f.severity === 'warning') {
        score -= count === 1 ? 8 : count === 2 ? 4 : 1.5;
      } else {
        score -= count === 1 ? 3 : 1;
      }
    }
    const floor = hasCritical ? 0 : 28;
    return { ...w, score: Math.max(floor, Math.min(100, Math.round(score))) };
  });

  let overallScore = Math.round(categoryScores.reduce((sum, c) => sum + c.score * c.weight, 0));
  let scoreCapApplied: string | undefined;
  if (params.findings.some((f) => f.category === 'security' && f.severity === 'critical') && overallScore > 59) {
    overallScore = 59;
    scoreCapApplied = 'Capped at 59 due to critical security vulnerability or secret exposure.';
  }

  const complexity = aggregateComplexity(params.statsList);
  const hotspots = computeHotspots(params.findings, params.statsList, params.deepMode ? 12 : 5);
  const roastSummary = buildRoastSummary({
    overallScore,
    findings: params.findings,
    coverage: params.coverage,
    hotspots,
    cycles: params.cycles,
    duplicates: params.duplicates,
    complexity,
  });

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
      `Reviewed ${params.filesScanned} file(s) (${params.linesScanned.toLocaleString()} lines); found ${params.findings.length} issue(s) across AST + cross-file checks.`,
    roastSummary,
    coverage: params.coverage,
    complexity,
    hotspots,
    circularDependencies: params.cycles,
    duplicateBlocks: params.duplicates,
    aiProviderUsed: params.aiProviderUsed ?? 'skipped',
    aiTokens: params.aiTokens,
    ...(params.appOverview ? { appOverview: params.appOverview } : {}),
    findings: params.findings,
  };
}

async function analyzeCollectedFiles(params: {
  targetName: string;
  startedAt: number;
  files: CollectedSourceFile[];
  coverage: CodeReviewCoverage;
  options?: ReviewOptions;
}): Promise<CodeReviewReport> {
  const allFindings: CodeReviewFinding[] = [];
  const statsList: FileComplexityStats[] = [];
  let linesScanned = 0;

  for (const f of params.files) {
    linesScanned += f.lines;
    if (isTestOrGeneratedFile(f.relPath)) continue;
    const result = analyzeFileWithAst(f.relPath, f.content);
    allFindings.push(...result.findings);
    statsList.push(result.stats);
  }

  // Cross-file architecture checks (skip on single snippet)
  const cycles = params.files.length >= 2 ? detectCircularDependencies(params.files) : [];
  for (const cyc of cycles) {
    const entry = cyc.chain[0]!;
    const chainStr = cyc.chain.join(' → ');
    const id = `cr_cyc_${crypto.createHash('sha1').update(chainStr).digest('hex').slice(0, 8)}`;
    allFindings.push({
      id,
      ruleId: 'arch-circular-import',
      category: 'maintainability',
      severity: 'warning',
      title: `Circular dependency cycle (${cyc.chain.length - 1} modules)`,
      description: `Relative import cycle detected: ${chainStr}. Circular imports cause undefined module initialization traps and slow bundles.`,
      filePath: entry,
      line: 1,
      snippet: chainStr.slice(0, 220),
      confidence: 0.94,
      source: 'cross_file',
      suggestedFix: 'Extract shared types/constants into a neutral leaf module imported by both sides.',
      copyFixPrompt: makeFixPrompt({
        title: `Circular dependency cycle (${cyc.chain.length - 1} modules)`,
        severity: 'warning',
        filePath: entry,
        line: 1,
        snippet: chainStr,
        suggestedFix: 'Break the import cycle by extracting shared interfaces/helpers into a leaf module.',
      }),
    });
  }

  const deepMode = Boolean(params.options?.deepMode);
  const duplicates = params.files.length >= 2 ? detectDuplicateBlocks(params.files) : [];
  for (const dup of duplicates.slice(0, deepMode ? 12 : 3)) {
    const entry = dup.files[0]!;
    const id = `cr_dup_${crypto.createHash('sha1').update(dup.files.join('|') + dup.preview).digest('hex').slice(0, 8)}`;
    allFindings.push({
      id,
      ruleId: 'maint-duplicate-block',
      category: 'maintainability',
      severity: 'polish',
      title: `Duplicate code block across ${dup.files.length} files`,
      description: `Matched ~${dup.lineCount} normalized lines across: ${dup.files.join(', ')}.`,
      filePath: entry,
      line: 1,
      snippet: dup.preview,
      confidence: 0.85,
      source: 'cross_file',
      suggestedFix: 'Consolidate duplicated logic into a shared helper utility.',
      copyFixPrompt: makeFixPrompt({
        title: `Duplicate code block across ${dup.files.length} files`,
        severity: 'polish',
        filePath: entry,
        line: 1,
        snippet: dup.preview,
        suggestedFix: `Extract shared logic duplicated in ${dup.files.join(', ')} into a single reusable module.`,
      }),
    });
  }

  let aiSummary: string | undefined;
  let aiProviderUsed: 'nvidia' | 'groq' | 'openrouter' | 'skipped' = 'skipped';
  let aiTokens = 0;
  let appWhatDoes: string | undefined;
  let aiCoreFlows: string[] = [];
  let aiGlitches: string[] = [];
  let linesInspectedByAi = 0;
  let filesInspectedByAi = 0;

  if (params.options?.aiReview && params.files.length > 0) {
    const flaggedCounts = new Map<string, number>();
    for (const fi of allFindings) {
      flaggedCounts.set(fi.filePath, (flaggedCounts.get(fi.filePath) ?? 0) + (fi.severity === 'critical' ? 10 : 3));
    }
    const hasSingleOverrideKey = Boolean(
      params.options?.nvidiaApiKey?.trim() || params.options?.groqApiKey?.trim() || params.options?.openRouterApiKey?.trim()
    );
    const maxChunks = deepMode ? (hasSingleOverrideKey ? 12 : 24) : hasSingleOverrideKey ? 6 : 12;
    const priorityFiles = [...params.files]
      .sort((a, b) => (flaggedCounts.get(b.relPath) ?? 0) - (flaggedCounts.get(a.relPath) ?? 0));

    const ai = await runAiCodeReview({
      files: priorityFiles,
      provider: params.options.aiProvider ?? 'auto',
      nvidiaKey: params.options.nvidiaApiKey,
      groqKey: params.options.groqApiKey,
      openRouterKey: params.options.openRouterApiKey,
      deepMode,
      maxChunks,
    });
    if (ai.provider) aiProviderUsed = ai.provider;
    aiSummary = ai.summary;
    aiTokens = ai.tokens;
    appWhatDoes = ai.whatAppDoes;
    aiCoreFlows = ai.coreFlows;
    aiGlitches = ai.appGlitches;
    linesInspectedByAi = ai.linesInspectedByAi;
    filesInspectedByAi = ai.filesInspectedByAi;
    allFindings.push(...ai.findings);
  }

  const order: Record<Severity, number> = { critical: 0, warning: 1, polish: 2 };
  allFindings.sort((a, b) => order[a.severity] - order[b.severity]);

  const inferredFlows =
    aiCoreFlows.length > 0
      ? aiCoreFlows
      : params.files
          .slice(0, 5)
          .map((f) => f.relPath)
          .filter(Boolean);
  const inferredGlitches =
    aiGlitches.length > 0
      ? aiGlitches
      : allFindings.slice(0, 5).map((f) => `[${f.severity.toUpperCase()}] ${f.filePath}:${f.line} — ${f.title}`);
  const fallbackAppPurpose =
    appWhatDoes ??
    `Source application across ${params.files.length} file(s) (${linesScanned.toLocaleString()} lines), spanning ${params.files
      .slice(0, 3)
      .map((f) => f.relPath)
      .join(', ')}.`;

  return finalizeReport({
    targetName: params.targetName,
    startedAt: params.startedAt,
    filesScanned: params.files.length,
    linesScanned,
    findings: allFindings,
    coverage: params.coverage,
    statsList,
    cycles,
    duplicates,
    aiSummary,
    aiProviderUsed,
    aiTokens,
    appOverview: {
      whatAppDoes: fallbackAppPurpose,
      coreFlows: inferredFlows,
      appGlitches: inferredGlitches.length > 0 ? inferredGlitches : ['No major app logic glitches flagged across inspected paths.'],
      linesInspectedByAi,
      filesInspectedByAi,
    },
    deepMode,
  });
}

export async function reviewSourceDirectory(
  rootDir: string,
  options?: ReviewOptions
): Promise<CodeReviewReport> {
  const startedAt = Date.now();
  const { files, coverage } = await collectDirectoryFiles(
    rootDir,
    options?.maxFiles ?? MAX_LOCAL_FILES,
    options?.onlyFiles
  );
  return analyzeCollectedFiles({
    targetName: path.basename(path.resolve(rootDir)) || rootDir,
    startedAt,
    files,
    coverage,
    options,
  });
}

export async function reviewGitHubTarget(params: {
  repoUrl: string;
  options?: ReviewOptions;
  githubToken?: string;
}): Promise<CodeReviewReport> {
  const startedAt = Date.now();
  const fetched = await fetchGitHubTargetFiles({
    repoUrl: params.repoUrl,
    maxFiles: params.options?.maxFiles,
    githubToken: params.githubToken,
  });
  return analyzeCollectedFiles({
    targetName: fetched.targetName,
    startedAt,
    files: fetched.files,
    coverage: fetched.coverage,
    options: params.options,
  });
}

export async function reviewUploadedFiles(params: {
  targetName: string;
  files: Array<{ relPath: string; content: string }>;
  totalFilesSeen?: number;
  skippedBinaryOrVendorFiles?: number;
  skippedSensitiveFiles?: number;
  skippedLargeFiles?: number;
  truncated?: boolean;
  options?: ReviewOptions;
}): Promise<CodeReviewReport> {
  const startedAt = Date.now();
  const limit = Math.min(params.options?.maxFiles ?? MAX_LOCAL_FILES, MAX_LOCAL_FILES);
  const collected: CollectedSourceFile[] = [];
  let totalSeen = params.totalFilesSeen ?? params.files.length;
  let skippedSensitive = params.skippedSensitiveFiles ?? 0;
  let skippedVendor = params.skippedBinaryOrVendorFiles ?? 0;
  let skippedLarge = params.skippedLargeFiles ?? 0;
  let truncated = Boolean(params.truncated);

  for (const item of params.files) {
    if (collected.length >= limit) {
      truncated = true;
      break;
    }
    const normRel = item.relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normRel) continue;
    const segments = normRel.split('/');
    if (segments.some((s) => IGNORE_DIRS.has(s))) {
      skippedVendor++;
      continue;
    }
    if (isSensitiveFilename(normRel)) {
      skippedSensitive++;
      continue;
    }
    if (isTestOrGeneratedFile(normRel) || !CODE_EXT.has(path.extname(normRel).toLowerCase())) {
      skippedVendor++;
      continue;
    }
    if (Buffer.byteLength(item.content, 'utf8') > MAX_FILE_BYTES) {
      skippedLarge++;
      continue;
    }
    if (item.content.length > 0) {
      collected.push({
        relPath: normRel,
        content: item.content,
        lines: item.content.split(/\r?\n/).length,
      });
    }
  }
  totalSeen = Math.max(totalSeen, collected.length + skippedSensitive + skippedVendor + skippedLarge);

  return analyzeCollectedFiles({
    targetName: params.targetName || 'uploaded-folder',
    startedAt,
    files: collected,
    coverage: {
      sourceMode: 'web_folder',
      totalFilesSeen: totalSeen,
      filesScanned: collected.length,
      skippedLargeFiles: skippedLarge,
      skippedSensitiveFiles: skippedSensitive,
      skippedBinaryOrVendorFiles: skippedVendor,
      truncated,
    },
    options: params.options,
  });
}

export async function reviewCodeSnippet(params: {
  filename: string;
  code: string;
  options?: ReviewOptions;
}): Promise<CodeReviewReport> {
  const startedAt = Date.now();
  const lines = params.code.split(/\r?\n/).length;
  return analyzeCollectedFiles({
    targetName: params.filename,
    startedAt,
    files: [{ relPath: params.filename, content: params.code, lines }],
    coverage: {
      sourceMode: 'snippet',
      totalFilesSeen: 1,
      filesScanned: 1,
      skippedLargeFiles: 0,
      skippedSensitiveFiles: 0,
      skippedBinaryOrVendorFiles: 0,
      truncated: false,
    },
    options: params.options,
  });
}
