'use client';

export const MAX_WEB_FOLDER_BYTES = 15 * 1024 * 1024; // 15 MB web upload limit
const MAX_SINGLE_FILE_BYTES = 450_000;
const MAX_UPLOAD_FILES = 400;

const IGNORE_DIRS = new Set([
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

const CODE_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts',
  '.py', '.go', '.rs', '.java', '.kt', '.php', '.rb', '.cs',
  '.cpp', '.cc', '.c', '.h', '.hpp', '.dart', '.swift',
  '.vue', '.svelte', '.astro', '.prisma', '.graphql', '.gql',
  '.json', '.css', '.scss', '.sass', '.less', '.html', '.sql',
  '.yml', '.yaml', '.sh',
]);

const ARCHIVE_RE = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/i;

function isSensitiveName(relPath: string): boolean {
  const clean = relPath.replace(/\\/g, '/');
  const base = clean.slice(clean.lastIndexOf('/') + 1).toLowerCase();
  if (base.startsWith('.env')) return true;
  if (/\.(pem|key|crt|p12|pfx|secret|keystore|jks)$/i.test(base)) return true;
  if (base === 'id_rsa' || base === 'id_ed25519' || base === 'credentials.json') return true;
  return false;
}

function isTestOrGenerated(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/').toLowerCase();
  if (/\.(test|spec|stories)\.[cm]?[jt]sx?$/i.test(norm)) return true;
  if (/\.d\.ts$/i.test(norm)) return true;
  if (/\.min\.(js|css)$/i.test(norm)) return true;
  if (/\/__tests__\//.test(norm) || /^__tests__\//.test(norm)) return true;
  return false;
}

function extOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : '';
}

export interface PreparedFolderUpload {
  ok: true;
  targetName: string;
  files: Array<{ relPath: string; content: string }>;
  totalBytes: number;
  totalFilesSeen: number;
  skippedBinaryOrVendorFiles: number;
  skippedSensitiveFiles: number;
  skippedLargeFiles: number;
  truncated: boolean;
}

export interface PreparedFolderError {
  ok: false;
  error: string;
}

/**
 * Extracts and validates files from an HTML5 `webkitdirectory` FileList.
 * Rejects archives (.zip, .tar, .gz, .7z, .rar) and enforces a strict 15 MB upload limit.
 */
export async function prepareFolderUpload(
  fileList: FileList | File[]
): Promise<PreparedFolderUpload | PreparedFolderError> {
  const arr = Array.from(fileList);
  if (arr.length === 0) {
    return { ok: false, error: 'No files found in the selected folder.' };
  }

  // Explicitly reject archive uploads (.zip, .tar.gz, .7z, .rar)
  const archiveFile = arr.find((f) => ARCHIVE_RE.test(f.name) && arr.length <= 3);
  if (archiveFile) {
    return {
      ok: false,
      error: `Archive files like "${archiveFile.name}" cannot be uploaded. Select the unzipped project folder so Probe spreads inside your source files.`,
    };
  }

  const firstRel = (arr[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
  const rootName = firstRel.includes('/') ? firstRel.split('/')[0]! : 'uploaded-folder';

  const collected: Array<{ relPath: string; content: string }> = [];
  let totalBytes = 0;
  let totalFilesSeen = 0;
  let skippedBinaryOrVendorFiles = 0;
  let skippedSensitiveFiles = 0;
  let skippedLargeFiles = 0;
  let truncated = false;

  for (const file of arr) {
    if (ARCHIVE_RE.test(file.name)) {
      skippedBinaryOrVendorFiles++;
      continue;
    }

    const rawRel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const norm = rawRel.replace(/\\/g, '/').replace(/^\/+/, '');
    const segments = norm.split('/');
    // Strip top-level folder prefix if webkitRelativePath includes it
    const relPath = segments.length > 1 ? segments.slice(1).join('/') : norm;

    if (segments.some((s) => IGNORE_DIRS.has(s))) {
      continue;
    }

    totalFilesSeen++;

    if (isSensitiveName(relPath)) {
      skippedSensitiveFiles++;
      continue;
    }

    if (isTestOrGenerated(relPath) || !CODE_EXT.has(extOf(relPath))) {
      skippedBinaryOrVendorFiles++;
      continue;
    }

    if (file.size === 0) continue;
    if (file.size > MAX_SINGLE_FILE_BYTES) {
      skippedLargeFiles++;
      continue;
    }

    if (collected.length >= MAX_UPLOAD_FILES) {
      truncated = true;
      break;
    }

    if (totalBytes + file.size > MAX_WEB_FOLDER_BYTES) {
      if (collected.length === 0) {
        return {
          ok: false,
          error: `Selected folder exceeds the ${Math.round(MAX_WEB_FOLDER_BYTES / 1024 / 1024)} MB upload cap. Select a smaller folder (e.g. src/).`,
        };
      }
      truncated = true;
      break;
    }

    const content = await file.text().catch(() => '');
    if (!content || content.includes('\u0000')) {
      skippedBinaryOrVendorFiles++;
      continue;
    }

    totalBytes += content.length;
    collected.push({ relPath, content });
  }

  if (collected.length === 0) {
    return {
      ok: false,
      error: `No supported source files found in "${rootName}" (${totalFilesSeen} file(s) inspected; ${skippedSensitiveFiles} secret, ${skippedLargeFiles} oversized, ${skippedBinaryOrVendorFiles} binary/excluded).`,
    };
  }

  return {
    ok: true,
    targetName: rootName,
    files: collected,
    totalBytes,
    totalFilesSeen,
    skippedBinaryOrVendorFiles,
    skippedSensitiveFiles,
    skippedLargeFiles,
    truncated,
  };
}
