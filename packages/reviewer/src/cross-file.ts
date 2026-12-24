import crypto from 'node:crypto';
import path from 'node:path';
import type { FileComplexityStats } from './ast-analyzer.js';
import type {
  CircularDependencyCycle,
  CodeComplexityMetrics,
  CodeReviewCoverage,
  CodeReviewFinding,
  CodeReviewHotspot,
  CollectedSourceFile,
  DuplicateCodeBlock,
} from './types.js';

const RELATIVE_IMPORT_RE = /(?:import|export)\s+(?!type\s)(?:[^'"]*?\s+from\s+)?['"](\.\.?\/[^'"]+)['"]|require\s*\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g;
const RESOLVE_EXTS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '/index.ts', '/index.tsx', '/index.js'];

function resolveRelativeImport(fromFile: string, specifier: string, fileSet: Set<string>): string | null {
  const fromDir = path.posix.dirname(fromFile.replace(/\\/g, '/'));
  const cleanSpec = specifier.replace(/\.(js|mjs|cjs)$/, '');
  const base = path.posix.normalize(path.posix.join(fromDir, cleanSpec));
  for (const ext of RESOLVE_EXTS) {
    const candidate = `${base}${ext}`;
    if (fileSet.has(candidate)) return candidate;
  }
  const exact = path.posix.normalize(path.posix.join(fromDir, specifier));
  if (fileSet.has(exact)) return exact;
  return null;
}

export function detectCircularDependencies(files: CollectedSourceFile[]): CircularDependencyCycle[] {
  const fileSet = new Set(files.map((f) => f.relPath.replace(/\\/g, '/')));
  const graph = new Map<string, string[]>();

  for (const f of files) {
    const norm = f.relPath.replace(/\\/g, '/');
    const deps: string[] = [];
    RELATIVE_IMPORT_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = RELATIVE_IMPORT_RE.exec(f.content)) !== null) {
      const spec = m[1] ?? m[2];
      if (!spec) continue;
      const target = resolveRelativeImport(norm, spec, fileSet);
      if (target && target !== norm && !deps.includes(target)) {
        deps.push(target);
      }
    }
    graph.set(norm, deps);
  }

  const visited = new Set<string>();
  const stack = new Set<string>();
  const trail: string[] = [];
  const cycles: CircularDependencyCycle[] = [];
  const cycleKeys = new Set<string>();

  const dfs = (node: string) => {
    if (cycles.length >= 8) return;
    visited.add(node);
    stack.add(node);
    trail.push(node);

    for (const dep of graph.get(node) ?? []) {
      if (stack.has(dep)) {
        const idx = trail.indexOf(dep);
        if (idx >= 0) {
          const chain = [...trail.slice(idx), dep];
          const key = [...chain.slice(0, -1)].sort().join('|');
          if (!cycleKeys.has(key)) {
            cycleKeys.add(key);
            cycles.push({ chain });
          }
        }
      } else if (!visited.has(dep)) {
        dfs(dep);
      }
    }

    trail.pop();
    stack.delete(node);
  };

  for (const file of graph.keys()) {
    if (!visited.has(file)) dfs(file);
  }

  return cycles;
}

export function detectDuplicateBlocks(files: CollectedSourceFile[]): DuplicateCodeBlock[] {
  const WINDOW = 8;
  const seen = new Map<string, { file: string; preview: string }[]>();

  for (const f of files) {
    const norm = f.relPath.replace(/\\/g, '/');
    const cleanedLines = f.content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 8 &&
          !l.startsWith('//') &&
          !l.startsWith('*') &&
          !l.startsWith('import ') &&
          !l.startsWith('export ')
      );
    if (cleanedLines.length < WINDOW) continue;

    for (let i = 0; i <= cleanedLines.length - WINDOW; i += 4) {
      const chunk = cleanedLines.slice(i, i + WINDOW).join('\n');
      if (chunk.length < 180) continue;
      const hash = crypto.createHash('sha1').update(chunk).digest('hex').slice(0, 12);
      const list = seen.get(hash) ?? [];
      if (!list.some((item) => item.file === norm)) {
        list.push({ file: norm, preview: cleanedLines[i]!.slice(0, 90) });
        seen.set(hash, list);
      }
    }
  }

  const results: DuplicateCodeBlock[] = [];
  const pairSeen = new Set<string>();
  for (const list of seen.values()) {
    if (list.length < 2) continue;
    const filesSorted = list.map((x) => x.file).sort();
    const pairKey = filesSorted.slice(0, 3).join('|');
    if (pairSeen.has(pairKey)) continue;
    pairSeen.add(pairKey);
    results.push({
      files: filesSorted.slice(0, 4),
      lineCount: WINDOW,
      preview: list[0]!.preview,
    });
    if (results.length >= 6) break;
  }

  return results;
}

export function aggregateComplexity(statsList: FileComplexityStats[]): CodeComplexityMetrics {
  let functionsAnalyzed = 0;
  let maxFunctionLines = 0;
  let maxFunctionName: string | undefined;
  let maxFunctionFile: string | undefined;
  let maxCyclomaticComplexity = 0;
  let totalCc = 0;
  let anyCount = 0;
  let tsIgnoreCount = 0;

  for (const s of statsList) {
    functionsAnalyzed += s.functionsAnalyzed;
    totalCc += s.totalCyclomaticComplexity;
    anyCount += s.anyCount;
    tsIgnoreCount += s.tsIgnoreCount;
    if (s.maxCyclomaticComplexity > maxCyclomaticComplexity) {
      maxCyclomaticComplexity = s.maxCyclomaticComplexity;
    }
    if (s.maxFunctionLines > maxFunctionLines) {
      maxFunctionLines = s.maxFunctionLines;
      maxFunctionName = s.maxFunctionName;
      maxFunctionFile = s.filePath;
    }
  }

  return {
    functionsAnalyzed,
    maxFunctionLines,
    ...(maxFunctionName ? { maxFunctionName } : {}),
    ...(maxFunctionFile ? { maxFunctionFile } : {}),
    maxCyclomaticComplexity,
    avgCyclomaticComplexity:
      functionsAnalyzed > 0 ? Math.round((totalCc / functionsAnalyzed) * 10) / 10 : 0,
    anyCount,
    tsIgnoreCount,
  };
}

export function computeHotspots(
  findings: CodeReviewFinding[],
  statsList: FileComplexityStats[],
  limit = 5
): CodeReviewHotspot[] {
  const ccByFile = new Map(statsList.map((s) => [s.filePath, s.maxCyclomaticComplexity]));
  const map = new Map<string, CodeReviewHotspot>();

  for (const f of findings) {
    const cur = map.get(f.filePath) ?? {
      filePath: f.filePath,
      score: 0,
      critical: 0,
      warning: 0,
      polish: 0,
      maxComplexity: ccByFile.get(f.filePath) ?? 0,
    };
    if (f.severity === 'critical') {
      cur.critical++;
      cur.score += 10;
    } else if (f.severity === 'warning') {
      cur.warning++;
      cur.score += 3;
    } else {
      cur.polish++;
      cur.score += 1;
    }
    map.set(f.filePath, cur);
  }

  return [...map.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Generates a sharp, brutally honest, evidence-backed 1–2 sentence engineering roast.
 * Quotes ONLY real measured numbers from this audit — zero fabricated hype.
 */
export function buildRoastSummary(params: {
  overallScore: number;
  findings: CodeReviewFinding[];
  coverage: CodeReviewCoverage;
  hotspots: CodeReviewHotspot[];
  cycles: CircularDependencyCycle[];
  duplicates: DuplicateCodeBlock[];
  complexity: CodeComplexityMetrics;
}): string {
  const crits = params.findings.filter((f) => f.severity === 'critical').length;
  const warns = params.findings.filter((f) => f.severity === 'warning').length;
  const top = params.hotspots[0];

  const parts: string[] = [];
  if (params.overallScore >= 95 && crits === 0 && warns === 0) {
    parts.push(
      `Clean ship — ${params.coverage.filesScanned} file(s) scanned with zero critical or warning traps.`
    );
  } else if (crits > 0) {
    parts.push(
      `Hold the deploy: ${crits} critical landmine(s) and ${warns} warning(s) capped this repo at ${params.overallScore}/100.`
    );
  } else if (warns > 0) {
    parts.push(
      `Passing on vibes — ${warns} verified warning(s) across ${params.coverage.filesScanned} file(s) dragged this score to ${params.overallScore}/100.`
    );
  } else {
    parts.push(
      `Solid baseline (${params.overallScore}/100) across ${params.coverage.filesScanned} file(s) — only polish left.`
    );
  }

  if (top) {
    parts.push(
      `Worst offender: ${top.filePath} (${top.critical} critical, ${top.warning} warning${top.maxComplexity > 15 ? `, CC ${top.maxComplexity}` : ''}).`
    );
  }
  if (params.cycles.length > 0) {
    parts.push(`${params.cycles.length} circular import cycle(s) detected.`);
  }
  if (params.duplicates.length > 0) {
    parts.push(`${params.duplicates.length} copy-pasted code block(s) spotted across files.`);
  }
  if (params.coverage.truncated) {
    parts.push(
      `Partial scan (${params.coverage.filesScanned} of ${params.coverage.totalFilesSeen} files seen) — narrow subpath for 100% coverage.`
    );
  }

  return parts.join(' ');
}
