import path from 'node:path';
import zlib from 'node:zlib';
import {
  CODE_EXT,
  IGNORE_DIRS,
  MAX_FILE_BYTES,
  MAX_GITHUB_FILES,
  isSensitiveFilename,
  isTestOrGeneratedFile,
  type CodeReviewCoverage,
  type CollectedSourceFile,
} from './types.js';

const MAX_TARBALL_COMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB compressed hard cap
const MAX_TARBALL_UNCOMPRESSED_BYTES = 60 * 1024 * 1024; // 60 MB zip-bomb cap
const FETCH_TIMEOUT_MS = 25_000;

export interface ParsedGitHubTarget {
  owner: string;
  repo: string;
  kind: 'repo' | 'tree' | 'blob' | 'commit' | 'pull';
  ref?: string;
  subPath?: string;
  pullNumber?: number;
  /** Preserved raw segment path after /tree/ or /blob/ so slash-branches can be resolved dynamically */
  rawTail?: string[];
}

export function normalizeGitHubRepoInput(rawUrl: string): string {
  const s = rawUrl.trim();
  if (!s) return s;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^github\.com\//i.test(s)) return `https://${s}`;
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/.*)?$/.test(s)) {
    return `https://github.com/${s}`;
  }
  return s;
}

export function parseGitHubUrl(rawUrl: string): ParsedGitHubTarget | null {
  let u: URL;
  try {
    u = new URL(normalizeGitHubRepoInput(rawUrl));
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
    const rawTail = parts.slice(3);
    const ref = rawTail[0]!;
    const subPath = rawTail.slice(1).join('/');
    if (!/^[A-Za-z0-9_.-]{1,120}$/.test(ref)) return null;
    return {
      owner,
      repo,
      kind: parts[2],
      ref,
      ...(subPath ? { subPath } : {}),
      rawTail,
    };
  }
  if (parts.length >= 4 && parts[2] === 'commit') {
    const sha = parts[3]!;
    if (!/^[0-9a-f]{7,40}$/i.test(sha)) return null;
    return { owner, repo, kind: 'commit', ref: sha };
  }
  if (parts.length >= 4 && parts[2] === 'pull') {
    const num = Number(parts[3]);
    if (!Number.isInteger(num) || num <= 0) return null;
    return { owner, repo, kind: 'pull', pullNumber: num };
  }
  return { owner, repo, kind: 'repo' };
}

function readTarString(buf: Buffer, start: number, len: number): string {
  const slice = buf.subarray(start, start + len);
  const zero = slice.indexOf(0);
  const clean = zero >= 0 ? slice.subarray(0, zero) : slice;
  return clean.toString('utf8').trim();
}

function readTarOctal(buf: Buffer, start: number, len: number): number {
  const raw = readTarString(buf, start, len).replace(/\s/g, '');
  if (!raw) return 0;
  const val = Number.parseInt(raw, 8);
  return Number.isFinite(val) && val >= 0 ? val : 0;
}

function isSafeArchivePath(entryPath: string): boolean {
  if (!entryPath || entryPath.includes('\0') || entryPath.includes('\\')) return false;
  if (entryPath.startsWith('/') || /^[A-Za-z]:/.test(entryPath)) return false;
  const segments = entryPath.split('/');
  if (segments.some((s) => s === '..')) return false;
  return true;
}

function priorityScore(relPath: string): number {
  const norm = relPath.replace(/\\/g, '/').toLowerCase();
  if (/(?:^|\/)(?:src|app|apps|packages|api|server|lib)\//.test(norm)) {
    if (/(?:auth|security|pay|checkout|api|route|db|schema|scanner|reviewer)/.test(norm)) return 0;
    return 1;
  }
  if (/\.(tsx|ts|jsx|js|py)$/.test(norm)) return 2;
  return 3;
}

export interface TarballExtractResult {
  files: CollectedSourceFile[];
  coverage: Omit<CodeReviewCoverage, 'sourceMode' | 'ref'>;
}

/**
 * Pure Node.js POSIX USTAR / PAX / GNU LongLink `.tar.gz` extractor.
 * Zero disk writes, zero external packages, hard zip-bomb and path-traversal caps.
 */
export function extractSourceFilesFromTarGz(
  gzipped: Buffer,
  options?: { maxFiles?: number; subPrefix?: string; onlyFiles?: Set<string> }
): TarballExtractResult {
  if (gzipped.byteLength > MAX_TARBALL_COMPRESSED_BYTES) {
    throw new Error(`Repository archive exceeds ${Math.round(MAX_TARBALL_COMPRESSED_BYTES / 1024 / 1024)} MB safety limit.`);
  }

  let tar: Buffer;
  try {
    tar = zlib.gunzipSync(gzipped, { maxOutputLength: MAX_TARBALL_UNCOMPRESSED_BYTES });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/maxOutputLength/i.test(msg)) {
      throw new Error('Repository archive exceeds 60 MB decompressed safety limit.');
    }
    throw new Error('Invalid or corrupted GitHub tarball archive.');
  }

  const maxFiles = Math.min(options?.maxFiles ?? MAX_GITHUB_FILES, MAX_GITHUB_FILES);
  const subPrefix = options?.subPrefix ? `${options.subPrefix.replace(/^\/+|\/+$/g, '')}/` : '';

  let offset = 0;
  let pendingLongName: string | null = null;
  let totalFilesSeen = 0;
  let skippedLargeFiles = 0;
  let skippedSensitiveFiles = 0;
  let skippedBinaryOrVendorFiles = 0;
  const candidates: Array<{ relPath: string; data: Buffer; priority: number }> = [];

  while (offset + 512 <= tar.byteLength) {
    const header = tar.subarray(offset, offset + 512);
    // Two consecutive zero blocks mark end-of-archive
    let allZero = true;
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const size = readTarOctal(header, 124, 12);
    const typeFlag = header[156] ?? 0;
    const typeChar = typeFlag === 0 ? '0' : String.fromCharCode(typeFlag);
    const prefix = readTarString(header, 345, 155);
    const rawName = readTarString(header, 0, 100);
    const fallbackName = prefix ? `${prefix}/${rawName}` : rawName;
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    const nextOffset = dataStart + Math.ceil(size / 512) * 512;
    if (dataEnd > tar.byteLength) break;

    // GNU LongLink filename override
    if (typeChar === 'L') {
      pendingLongName = tar.subarray(dataStart, dataEnd).toString('utf8').replace(/\0+$/, '');
      offset = nextOffset;
      continue;
    }

    // POSIX PAX extended header (extract `path=` record if present)
    if (typeChar === 'x' || typeChar === 'g') {
      const paxText = tar.subarray(dataStart, dataEnd).toString('utf8');
      if (typeChar === 'x') {
        const match = paxText.match(/^\d+ path=(.+)$/m);
        if (match?.[1]) pendingLongName = match[1].trim();
      }
      offset = nextOffset;
      continue;
    }

    const fullEntryName = pendingLongName ?? fallbackName;
    pendingLongName = null;
    offset = nextOffset;

    // Only process regular files (reject symlinks, hardlinks, FIFOs, devices)
    if (typeChar !== '0') continue;
    if (!isSafeArchivePath(fullEntryName)) {
      skippedBinaryOrVendorFiles++;
      continue;
    }

    // Strip GitHub's top-level `{repo}-{ref}/` wrapper directory
    const firstSlash = fullEntryName.indexOf('/');
    const relPath = firstSlash >= 0 ? fullEntryName.slice(firstSlash + 1) : fullEntryName;
    if (!relPath) continue;
    if (subPrefix && !relPath.startsWith(subPrefix)) continue;

    totalFilesSeen++;
    if (options?.onlyFiles && !options.onlyFiles.has(relPath)) continue;

    const segments = relPath.split('/');
    if (segments.some((s) => IGNORE_DIRS.has(s))) {
      skippedBinaryOrVendorFiles++;
      continue;
    }
    if (isSensitiveFilename(relPath)) {
      skippedSensitiveFiles++;
      continue;
    }
    if (isTestOrGeneratedFile(relPath)) {
      skippedBinaryOrVendorFiles++;
      continue;
    }
    const ext = path.extname(relPath).toLowerCase();
    if (!CODE_EXT.has(ext)) {
      skippedBinaryOrVendorFiles++;
      continue;
    }
    if (size > MAX_FILE_BYTES || size === 0) {
      if (size > MAX_FILE_BYTES) skippedLargeFiles++;
      continue;
    }

    candidates.push({
      relPath,
      data: tar.subarray(dataStart, dataEnd),
      priority: priorityScore(relPath),
    });
  }

  candidates.sort((a, b) => a.priority - b.priority || a.relPath.localeCompare(b.relPath));
  const truncated = candidates.length > maxFiles;
  const chosen = candidates.slice(0, maxFiles);

  const files: CollectedSourceFile[] = [];
  for (const c of chosen) {
    // Reject binary files containing NUL bytes
    if (c.data.includes(0)) {
      skippedBinaryOrVendorFiles++;
      continue;
    }
    const content = c.data.toString('utf8');
    if (content) {
      files.push({
        relPath: c.relPath,
        content,
        lines: content.split(/\r?\n/).length,
      });
    }
  }

  return {
    files,
    coverage: {
      totalFilesSeen,
      filesScanned: files.length,
      skippedLargeFiles,
      skippedSensitiveFiles,
      skippedBinaryOrVendorFiles,
      truncated,
    },
  };
}

async function fetchWithTimeout(url: string, headers: Record<string, string>, maxBytes?: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers,
      redirect: 'follow',
    });
    if (maxBytes && res.ok) {
      const contentLen = Number(res.headers.get('content-length') ?? '0');
      if (Number.isFinite(contentLen) && contentLen > maxBytes) {
        throw new Error(`GitHub download exceeds ${Math.round(maxBytes / 1024 / 1024)} MB safety limit.`);
      }
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function readStreamCapped(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      throw new Error(`Archive exceeds ${Math.round(maxBytes / 1024 / 1024)} MB limit.`);
    }
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error(`Archive exceeds ${Math.round(maxBytes / 1024 / 1024)} MB limit.`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

async function fetchGitHubJson<T>(url: string, token?: string): Promise<T> {
  const res = await fetchWithTimeout(url, {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ProbeQA-Reviewer/2.0',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });
  if (!res.ok) {
    if (res.status === 404) throw new Error('GitHub repository, branch, or file not found (or private).');
    if (res.status === 403) throw new Error('GitHub API rate limit reached; set GITHUB_TOKEN or retry later.');
    throw new Error(`GitHub API error (${res.status}).`);
  }
  return (await res.json()) as T;
}

async function fetchGitHubRawText(url: string, token?: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(url, {
      'User-Agent': 'ProbeQA-Reviewer/2.0',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.length > MAX_FILE_BYTES) return null;
    return text;
  } catch {
    return null;
  }
}

async function downloadRepoTarball(
  owner: string,
  repo: string,
  ref: string,
  token?: string
): Promise<Buffer | null> {
  // Prefer codeload direct tarball (single HTTP request, zero REST API tree quota)
  const codeloadUrl = `https://codeload.github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tar.gz/${ref
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
  const res = await fetchWithTimeout(
    codeloadUrl,
    {
      'User-Agent': 'ProbeQA-Reviewer/2.0',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    MAX_TARBALL_COMPRESSED_BYTES
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    if (res.status === 403) {
      throw new Error('GitHub denied tarball access (rate limit or private repo). Set GITHUB_TOKEN.');
    }
    throw new Error(`GitHub tarball download failed (${res.status}).`);
  }
  return readStreamCapped(res, MAX_TARBALL_COMPRESSED_BYTES);
}

/**
 * Resolves slash-containing branch names (e.g. `feat/windows-desktop-and-code-review/apps/web`)
 * by matching longest branch prefix via GitHub refs API, falling back to rawTail[0].
 */
async function resolveSlashBranch(
  owner: string,
  repo: string,
  rawTail: string[],
  token?: string
): Promise<{ ref: string; subPath?: string }> {
  if (rawTail.length <= 1) return { ref: rawTail[0] ?? 'main' };
  const first = rawTail[0]!;
  try {
    const refs = await fetchGitHubJson<Array<{ ref?: string }>>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/matching-refs/heads/${encodeURIComponent(first)}`,
      token
    );
    const fullJoined = rawTail.join('/');
    const match = refs
      .map((r) => (r.ref ?? '').replace(/^refs\/heads\//, ''))
      .filter((branch) => branch && (fullJoined === branch || fullJoined.startsWith(`${branch}/`)))
      .sort((a, b) => b.length - a.length)[0];
    if (match) {
      const rest = fullJoined.slice(match.length).replace(/^\//, '');
      return { ref: match, ...(rest ? { subPath: rest } : {}) };
    }
  } catch {
    // Fall back cleanly to simple first-segment ref
  }
  const rest = rawTail.slice(1).join('/');
  return { ref: first, ...(rest ? { subPath: rest } : {}) };
}

export interface GitHubFetchResult {
  targetName: string;
  files: CollectedSourceFile[];
  coverage: CodeReviewCoverage;
}

export async function fetchGitHubTargetFiles(params: {
  repoUrl: string;
  maxFiles?: number;
  githubToken?: string;
}): Promise<GitHubFetchResult> {
  const parsed = parseGitHubUrl(params.repoUrl);
  if (!parsed) {
    throw new Error('Provide a valid public https://github.com/owner/repo URL.');
  }
  const token = params.githubToken ?? process.env.GITHUB_TOKEN;
  const maxFiles = Math.min(params.maxFiles ?? MAX_GITHUB_FILES, MAX_GITHUB_FILES);

  // 1. Single-file /blob/ review
  if (parsed.kind === 'blob' && parsed.ref) {
    const resolved =
      parsed.rawTail && parsed.rawTail.length > 2
        ? await resolveSlashBranch(parsed.owner, parsed.repo, parsed.rawTail, token)
        : { ref: parsed.ref, subPath: parsed.subPath };
    if (!resolved.subPath) {
      throw new Error('Missing file path in GitHub blob URL.');
    }
    const rawUrl = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${resolved.ref
      .split('/')
      .map(encodeURIComponent)
      .join('/')}/${resolved.subPath
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    const content = await fetchGitHubRawText(rawUrl, token);
    if (!content) {
      throw new Error(`Unable to fetch GitHub file: ${resolved.subPath}`);
    }
    return {
      targetName: `${parsed.owner}/${parsed.repo}:${resolved.subPath}`,
      files: [{ relPath: resolved.subPath, content, lines: content.split(/\r?\n/).length }],
      coverage: {
        sourceMode: 'github_blob',
        ref: resolved.ref,
        totalFilesSeen: 1,
        filesScanned: 1,
        skippedLargeFiles: 0,
        skippedSensitiveFiles: 0,
        skippedBinaryOrVendorFiles: 0,
        truncated: false,
      },
    };
  }

  // 2. Pull Request diff review (/pull/<n>) — downloads head tarball scoped strictly to PR files
  if (parsed.kind === 'pull' && parsed.pullNumber) {
    const pr = await fetchGitHubJson<{ head?: { sha?: string; ref?: string }; title?: string }>(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.pullNumber}`,
      token
    );
    const prFiles = await fetchGitHubJson<Array<{ filename?: string; status?: string }>>(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.pullNumber}/files?per_page=100`,
      token
    );
    const headSha = pr.head?.sha;
    if (!headSha) throw new Error('Unable to resolve PR head commit.');
    const onlyFiles = new Set(
      prFiles
        .filter((f) => f.filename && f.status !== 'removed')
        .map((f) => f.filename!)
    );
    const gzip = await downloadRepoTarball(parsed.owner, parsed.repo, headSha, token);
    if (!gzip) throw new Error('Unable to download PR head archive.');
    const extracted = extractSourceFilesFromTarGz(gzip, { maxFiles, onlyFiles });
    return {
      targetName: `${parsed.owner}/${parsed.repo}#${parsed.pullNumber} (${pr.head?.ref ?? headSha.slice(0, 7)})`,
      files: extracted.files,
      coverage: {
        sourceMode: 'github_pr',
        ref: headSha.slice(0, 7),
        ...extracted.coverage,
      },
    };
  }

  // 3. Whole-repo /tree/ or /commit/ review via single-request codeload .tar.gz
  let ref = parsed.ref;
  let subPath = parsed.subPath;
  if (parsed.kind === 'tree' && parsed.rawTail && parsed.rawTail.length > 1) {
    // First try direct single-segment ref tarball; if 404, resolve slash-containing branch
    const directTar = await downloadRepoTarball(parsed.owner, parsed.repo, parsed.rawTail[0]!, token);
    if (directTar) {
      const extracted = extractSourceFilesFromTarGz(directTar, {
        maxFiles,
        subPrefix: parsed.subPath,
      });
      return {
        targetName: `${parsed.owner}/${parsed.repo}${parsed.subPath ? `/${parsed.subPath}` : ''} (${parsed.rawTail[0]})`,
        files: extracted.files,
        coverage: {
          sourceMode: 'github_tarball',
          ref: parsed.rawTail[0],
          ...extracted.coverage,
        },
      };
    }
    const resolved = await resolveSlashBranch(parsed.owner, parsed.repo, parsed.rawTail, token);
    ref = resolved.ref;
    subPath = resolved.subPath;
  }

  if (!ref) {
    // Try HEAD tarball directly (zero REST API quota!), fall back to repo metadata for default_branch
    const headTar = await downloadRepoTarball(parsed.owner, parsed.repo, 'HEAD', token);
    if (headTar) {
      const extracted = extractSourceFilesFromTarGz(headTar, { maxFiles, subPrefix: subPath });
      return {
        targetName: `${parsed.owner}/${parsed.repo} (HEAD)`,
        files: extracted.files,
        coverage: {
          sourceMode: 'github_tarball',
          ref: 'HEAD',
          ...extracted.coverage,
        },
      };
    }
    const repoMeta = await fetchGitHubJson<{ default_branch?: string }>(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
      token
    );
    ref = repoMeta.default_branch || 'main';
  }

  const gzip = await downloadRepoTarball(parsed.owner, parsed.repo, ref, token);
  if (!gzip) {
    throw new Error(`Unable to download repository archive for ${parsed.owner}/${parsed.repo}@${ref}.`);
  }
  const extracted = extractSourceFilesFromTarGz(gzip, { maxFiles, subPrefix: subPath });
  return {
    targetName: `${parsed.owner}/${parsed.repo}${subPath ? `/${subPath}` : ''} (${ref})`,
    files: extracted.files,
    coverage: {
      sourceMode: 'github_tarball',
      ref,
      ...extracted.coverage,
    },
  };
}
