import fs from 'node:fs/promises';
import path from 'node:path';
import type { Issue, SourceLocation } from '@probe/schemas';

const IGNORE_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', '.turbo', 'coverage']);
const ALLOWED_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.html']);
const MAX_FILES = 250;

export interface RepoPatchProposal {
  issueId: string;
  issueTitle: string;
  location: SourceLocation;
  unifiedDiffHint: string;
  safeReplacement?: {
    search: string;
    replace: string;
    explanation: string;
  };
}

function isSensitiveFile(relPath: string): boolean {
  const base = path.basename(relPath).toLowerCase();
  if (base.startsWith('.env')) return true;
  if (/\.(pem|key|crt|p12|pfx|secret)$/i.test(base)) return true;
  return false;
}

async function collectRepoFiles(rootDir: string): Promise<Array<{ relPath: string; content: string }>> {
  const files: Array<{ relPath: string; content: string }> = [];

  async function walk(dir: string): Promise<void> {
    if (files.length >= MAX_FILES) return;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const ent of entries) {
      if (files.length >= MAX_FILES) break;
      if (ent.isDirectory()) {
        if (!IGNORE_DIRS.has(ent.name)) {
          await walk(path.join(dir, ent.name));
        }
        continue;
      }
      const full = path.join(dir, ent.name);
      const relPath = path.relative(rootDir, full).replace(/\\/g, '/');
      if (isSensitiveFile(relPath)) continue;
      if (!ALLOWED_EXT.has(path.extname(ent.name).toLowerCase())) continue;
      const stat = await fs.stat(full).catch(() => null);
      if (!stat || stat.size > 150_000) continue;
      const content = await fs.readFile(full, 'utf8').catch(() => '');
      if (content) files.push({ relPath, content });
    }
  }

  await walk(rootDir);
  return files;
}

function findLineNumber(content: string, needle: string | RegExp): number | null {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (typeof needle === 'string' ? line.includes(needle) : needle.test(line)) {
      return i + 1;
    }
  }
  return null;
}

function findConfigFile(files: Array<{ relPath: string; content: string }>): { relPath: string; content: string } | undefined {
  return (
    files.find((f) => /(^|\/)next\.config\.(ts|mjs|js)$/.test(f.relPath)) ??
    files.find((f) => /(^|\/)middleware\.(ts|js)$/.test(f.relPath))
  );
}

/**
 * Local-only privacy-first repository mapper (PRD Module 06).
 * Scans limited non-secret source files locally to correlate findings with source lines
 * and output reviewable unified diff hints without ever modifying files automatically.
 */
export async function mapIssuesToLocalRepo(
  repoRoot: string,
  issues: Issue[]
): Promise<{ mappedIssues: Issue[]; proposals: RepoPatchProposal[] }> {
  const files = await collectRepoFiles(repoRoot);
  const proposals: RepoPatchProposal[] = [];

  const mappedIssues = issues.map((issue) => {
    let location: SourceLocation | undefined = issue.sourceLocation;
    let diffHint = '';

    // 1. Stack trace filename matching
    const trace = issue.evidence.map((e) => e.stackTrace ?? '').join('\n');
    if (!location && trace) {
      const m = trace.match(/(?:src|app|pages|components)[/\\][^\s:)]+\.(?:tsx?|jsx?):(\d+)/);
      if (m) {
        const fileFrag = m[0].replace(/:\d+$/, '').replace(/\\/g, '/');
        const hit = files.find((f) => f.relPath.endsWith(fileFrag));
        const ln = Number(m[1]);
        if (hit && Number.isFinite(ln)) {
          location = { filePath: hit.relPath, startLine: Math.max(1, ln - 2), endLine: ln + 2 };
          diffHint = `--- a/${hit.relPath}\n+++ b/${hit.relPath}\n@@ -${ln},3 +${ln},6 @@\n+// Guard nullable/error path around line ${ln}: ${issue.title}`;
        }
      }
    }

    // 2. Security headers -> next.config.* / middleware.*
    if (!location && issue.category === 'security' && issue.title.startsWith('Missing ')) {
      const cfg = findConfigFile(files);
      if (cfg) {
        const ln = findLineNumber(cfg.content, /headers\s*\(|NextResponse|export\s+default/) ?? 1;
        location = { filePath: cfg.relPath, startLine: ln, endLine: ln + 4 };
        const hdrName = issue.title.replace(/^Missing\s+/, '').replace(/\s+header$/, '');
        diffHint = `--- a/${cfg.relPath}\n+++ b/${cfg.relPath}\n@@ -${ln},2 +${ln},4 @@\n+  { key: '${hdrName}', value: '...' }, // Recommended by Probe`;
      }
    }

    // 3. Dead / unresponsive button text lookup
    if (!location && issue.title.startsWith('Unresponsive button:')) {
      const btnMatch = issue.title.match(/"([^"]+)"/);
      const btnText = btnMatch?.[1]?.trim();
      if (btnText && btnText.length >= 3) {
        for (const f of files) {
          const ln = findLineNumber(f.content, btnText);
          if (ln) {
            location = { filePath: f.relPath, startLine: ln, endLine: ln + 3 };
            diffHint = `--- a/${f.relPath}\n+++ b/${f.relPath}\n@@ -${ln},2 +${ln},3 @@\n+onClick={() => { /* Wire handler for "${btnText}" */ }}`;
            break;
          }
        }
      }
    }

    // 4. Route / API handler lookup (supports dynamic Next.js segments like [id] without false matches)
    if (!location && issue.evidence.some((e) => e.requestUrl)) {
      const reqUrl = issue.evidence.find((e) => e.requestUrl)?.requestUrl ?? '';
      try {
        const pathname = new URL(reqUrl).pathname.replace(/^\/+|\/+$/g, '');
        if (pathname) {
          const segs = pathname.split('/').filter(Boolean);
          const hit = files.find((f) => {
            const norm = f.relPath.replace(/\\/g, '/');
            if (!/(?:^|\/)(?:route|page)\.(?:ts|tsx|js|jsx)$/.test(norm)) return false;
            const normNoSrc = norm.replace(/^src\/app\//, '').replace(/^app\//, '');
            const fileSegs = normNoSrc.split('/').slice(0, -1);
            if (fileSegs.length !== segs.length) return false;
            return fileSegs.every((fs, idx) => fs === segs[idx] || /^\[.+\]$/.test(fs));
          });
          if (hit) {
            location = { filePath: hit.relPath, startLine: 1, endLine: 12 };
            diffHint = `--- a/${hit.relPath}\n+++ b/${hit.relPath}\n@@ -1,2 +1,3 @@\n+// Inspect latency / error handling for /${pathname}`;
          }
        }
      } catch { /* ignore */ }
    }

    // 5. Missing alt text / title / description in JSX/HTML
    let safeReplacement: RepoPatchProposal['safeReplacement'] | undefined;
    if (!location && issue.category === 'seo_a11y') {
      const pattern = issue.title.includes('alt')
        ? /<img(?![^>]*alt=)/
        : issue.title.includes('<h1>')
          ? /<main|<body|export\s+default\s+function/
          : /metadata\s*[:=]|<head>/;
      for (const f of files) {
        const ln = findLineNumber(f.content, pattern);
        if (ln) {
          location = { filePath: f.relPath, startLine: ln, endLine: ln + 3 };
          const targetLine = f.content.split('\n')[ln - 1] ?? '';
          if (issue.title.includes('alt') && /<img\s+/i.test(targetLine) && !/\balt\s*=/.test(targetLine)) {
            const fixedLine = targetLine.replace(/<img\s+/i, '<img alt="" ');
            if (fixedLine !== targetLine) {
              diffHint = `--- a/${f.relPath}\n+++ b/${f.relPath}\n@@ -${ln},1 +${ln},1 @@\n-${targetLine}\n+${fixedLine}`;
              safeReplacement = {
                search: targetLine,
                replace: fixedLine,
                explanation: 'Insert alt="" accessibility attribute on unlabeled <img> element',
              };
            }
          }
          if (!diffHint) {
            diffHint = `--- a/${f.relPath}\n+++ b/${f.relPath}\n@@ -${ln},2 +${ln},4 @@\n+// Update metadata/alt/heading near line ${ln}`;
          }
          break;
        }
      }
    }

    if (location) {
      if (diffHint) {
        proposals.push({
          issueId: issue.id,
          issueTitle: issue.title,
          location,
          unifiedDiffHint: diffHint,
          ...(safeReplacement ? { safeReplacement } : {}),
        });
      }
      return {
        ...issue,
        sourceLocation: location,
        copyFixPrompt: `${issue.copyFixPrompt}\n- Exact File Hint: ${location.filePath}:${location.startLine}${diffHint ? `\n- Proposed Patch Direction:\n${diffHint}` : ''}`,
      };
    }
    return issue;
  });

  return { mappedIssues, proposals };
}

export function formatPatchBundle(proposals: RepoPatchProposal[]): string {
  if (proposals.length === 0) return '# No local file patch proposals generated.\n';
  return proposals
    .map((p) => `# Issue: ${p.issueTitle} (${p.location.filePath}:${p.location.startLine ?? 1})\n${p.unifiedDiffHint}`)
    .join('\n\n')
    .concat('\n');
}

export async function applyProposalsWithApproval(
  repoRoot: string,
  proposals: RepoPatchProposal[],
  confirmFn: (proposal: RepoPatchProposal) => Promise<boolean>
): Promise<{ applied: string[]; skipped: string[] }> {
  const absRoot = path.resolve(repoRoot);
  const applied: string[] = [];
  const skipped: string[] = [];

  for (const proposal of proposals) {
    if (!proposal.safeReplacement) {
      skipped.push(`${proposal.location.filePath} (advisory hint only)`);
      continue;
    }
    if (isSensitiveFile(proposal.location.filePath)) {
      skipped.push(`${proposal.location.filePath} (blocked sensitive file)`);
      continue;
    }
    const targetPath = path.resolve(absRoot, proposal.location.filePath);
    const rel = path.relative(absRoot, targetPath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      skipped.push(`${proposal.location.filePath} (outside repo root)`);
      continue;
    }

    const approved = await confirmFn(proposal);
    if (!approved) {
      skipped.push(`${proposal.location.filePath} (declined by developer)`);
      continue;
    }

    const current = await fs.readFile(targetPath, 'utf8');
    const occurrences = current.split(proposal.safeReplacement.search).length - 1;
    if (occurrences !== 1) {
      skipped.push(`${proposal.location.filePath} (target line no longer unique)`);
      continue;
    }
    const updated = current.replace(proposal.safeReplacement.search, proposal.safeReplacement.replace);
    await fs.writeFile(targetPath, updated, 'utf8');
    applied.push(proposal.location.filePath);
  }

  return { applied, skipped };
}
