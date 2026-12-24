import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  extractSourceFilesFromTarGz,
  parseGitHubUrl,
  reviewCodeSnippet,
  reviewGitHubTarget,
  reviewSourceDirectory,
} from './index.js';

function makeTarEntry(name: string, content: string, typeFlag = '0'): Buffer {
  const data = Buffer.from(content, 'utf8');
  const header = Buffer.alloc(512, 0);
  header.write(name, 0, Math.min(100, name.length), 'utf8');
  header.write('0000644\0', 100, 8, 'ascii');
  header.write('0000000\0', 108, 8, 'ascii');
  header.write('0000000\0', 116, 8, 'ascii');
  header.write(data.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
  header.write('00000000000\0', 136, 12, 'ascii');
  header.write('        ', 148, 8, 'ascii');
  header.write(typeFlag, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  let checksum = 0;
  for (let i = 0; i < 512; i++) checksum += header[i]!;
  header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');

  const padLen = (512 - (data.length % 512)) % 512;
  return Buffer.concat([header, data, Buffer.alloc(padLen, 0)]);
}

function buildTarGz(entries: Array<{ name: string; content: string; typeFlag?: string }>): Buffer {
  const parts = entries.map((e) => makeTarEntry(e.name, e.content, e.typeFlag ?? '0'));
  parts.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(parts));
}

let tmpDir = '';

describe('@probe/reviewer v2 AST + GitHub tarball + cross-file engine', () => {
  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'probe-reviewer-'));
    await fs.mkdir(path.join(tmpDir, 'src'), { recursive: true });
    await fs.writeFile(
      path.join(tmpDir, '.env.local'),
      'STRIPE_SECRET_KEY=sk_live_0000000000000000000000\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpDir, 'src', 'bad-client.tsx'),
      `'use client';
export function BadClient() {
  const leaked = process.env.DATABASE_URL;
  return (
    <div>
      <img
        src="/hero.png"
      />
      <button
        onClick={() => {}}
      >Broken Save</button>
    </div>
  );
}
`,
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpDir, 'src', 'clean.ts'),
      `export function add(a: number, b: number): number {
  return a + b;
}
`,
      'utf8'
    );
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('flags private env leaks, multi-line dead onClick handlers, and multi-line missing alt while ignoring .env files', async () => {
    const report = await reviewSourceDirectory(tmpDir, { aiReview: false });
    expect(report.filesScanned).toBe(2);
    expect(report.coverage.sourceMode).toBe('local');
    expect(report.coverage.skippedSensitiveFiles).toBe(1);
    expect(report.findings.every((f) => !f.filePath.includes('.env'))).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'sec-client-env-leak')).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'rel-noop-handler')).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'a11y-img-alt')).toBe(true);
    expect(report.overallScore).toBeLessThanOrEqual(59);
    expect(report.scoreCapApplied).toBeTruthy();
    expect(report.roastSummary).toContain('Hold the deploy');
    expect(report.hotspots[0]?.filePath).toBe('src/bad-client.tsx');
  });

  it('scores clean snippet at 100/100 and ignores commented-out traps', async () => {
    const clean = await reviewCodeSnippet({
      filename: 'math.ts',
      code: `// eval(userInput) is intentionally only in a comment
/* catch {} inside a block comment should not trigger */
export const sum = (a: number, b: number) => a + b;
`,
    });
    expect(clean.overallScore).toBe(100);
    expect(clean.findings).toHaveLength(0);

    const sqli = await reviewCodeSnippet({
      filename: 'db.ts',
      code: 'const rows = await db.query(`SELECT * FROM users WHERE id = ${userId}`);\n',
    });
    expect(sqli.findings.some((f) => f.ruleId === 'sec-sql-interpolation')).toBe(true);
    expect(sqli.overallScore).toBeLessThanOrEqual(59);
  });

  it('catches AST security & React reliability traps: command injection, ReDoS, multi-line catch, hook rules, effect leak, assignment in if, parseInt', async () => {
    const snippet = `'use client';
import { execSync } from 'node:child_process';
import { useEffect, useState } from 'react';

export function Torture({ flag, input }: { flag: boolean; input: string }) {
  if (flag) {
    const [bad] = useState(0);
    void bad;
  }
  useEffect(() => {
    window.addEventListener('resize', () => {});
  }, []);
  const re = /(a+)+$/;
  const n = parseInt(input);
  let x = 0;
  if (x = n) {
    try {
      execSync(\`echo \${input}\`);
    } catch (e) {
    }
  }
  return <button><span /></button>;
}
`;
    const report = await reviewCodeSnippet({ filename: 'Torture.tsx', code: snippet });
    const ids = new Set(report.findings.map((f) => f.ruleId));
    expect(ids.has('rel-react-hook-conditional')).toBe(true);
    expect(ids.has('rel-effect-missing-cleanup')).toBe(true);
    expect(ids.has('sec-redos-regex')).toBe(true);
    expect(ids.has('rel-parseint-radix')).toBe(true);
    expect(ids.has('rel-assign-in-condition')).toBe(true);
    expect(ids.has('sec-command-injection')).toBe(true);
    expect(ids.has('rel-empty-catch')).toBe(true);
    expect(ids.has('a11y-button-label')).toBe(true);
    expect(report.overallScore).toBeLessThanOrEqual(59);
  });

  it('catches path traversal, Math.random() token generation, and insecure cookie options', async () => {
    const snippet = `import fs from 'node:fs';
import path from 'node:path';

export function readUserFile(baseDir: string, name: string) {
  return fs.readFileSync(path.join(baseDir, name), 'utf8');
}

export function issueSession(res: { cookies: { set: (k: string, v: string, o: Record<string, unknown>) => void } }) {
  const sessionToken = Math.random().toString(36).slice(2);
  res.cookies.set('sid', sessionToken, { httpOnly: false, sameSite: 'lax' });
}
`;
    const report = await reviewCodeSnippet({ filename: 'auth-files.ts', code: snippet });
    const ids = new Set(report.findings.map((f) => f.ruleId));
    expect(ids.has('sec-path-traversal')).toBe(true);
    expect(ids.has('sec-weak-random')).toBe(true);
    expect(ids.has('sec-insecure-cookie')).toBe(true);
  });

  it('catches open redirects, target="_blank" tabnabbing, unawaited res.json(), clickable div, index key, and console leaks', async () => {
    const snippet = `'use client';
export function RiskyNav({ items }: { items: string[] }) {
  async function load() {
    const res = await fetch('/api/me');
    const data = res.json();
    console.log(data);
    window.location.href = req.nextUrl.searchParams.get('next') || '/';
  }
  return (
    <div onClick={load}>
      <a href="https://example.com" target="_blank">External</a>
      {items.map((x, idx) => <span key={idx}>{x}</span>)}
    </div>
  );
}
`;
    const report = await reviewCodeSnippet({ filename: 'RiskyNav.tsx', code: snippet });
    const ids = new Set(report.findings.map((f) => f.ruleId));
    expect(ids.has('sec-unvalidated-redirect')).toBe(true);
    expect(ids.has('sec-unsafe-target-blank')).toBe(true);
    expect(ids.has('rel-unawaited-fetch-json')).toBe(true);
    expect(ids.has('a11y-clickable-div')).toBe(true);
    expect(ids.has('rel-react-index-key')).toBe(true);
    expect(ids.has('maint-console-leak')).toBe(true);
    expect(report.overallScore).toBeLessThanOrEqual(59);
  });

  it('detects cross-file circular dependency cycles', async () => {
    const cycDir = await fs.mkdtemp(path.join(os.tmpdir(), 'probe-cycle-'));
    try {
      await fs.writeFile(path.join(cycDir, 'a.ts'), `import { b } from './b.js';\nexport const a = () => b() + 1;\n`, 'utf8');
      await fs.writeFile(path.join(cycDir, 'b.ts'), `import { a } from './a.js';\nexport const b = () => a() + 1;\n`, 'utf8');
      const report = await reviewSourceDirectory(cycDir, { aiReview: false });
      expect(report.circularDependencies.length).toBeGreaterThanOrEqual(1);
      expect(report.findings.some((f) => f.ruleId === 'arch-circular-import')).toBe(true);
    } finally {
      await fs.rm(cycDir, { recursive: true, force: true });
    }
  });

  it('extracts safe source files from in-memory .tar.gz while blocking path traversal, symlinks, .env, and vendor dirs', () => {
    const gz = buildTarGz([
      { name: 'acme-app-abc123/src/index.ts', content: 'export const ok = true;\n' },
      { name: 'acme-app-abc123/.env.production', content: 'SECRET=sk_live_12345678901234567890\n' },
      { name: 'acme-app-abc123/node_modules/evil/index.js', content: 'eval("boom");\n' },
      { name: '../outside-escape.ts', content: 'eval("escape");\n' },
      { name: 'acme-app-abc123/src/link.ts', content: '/etc/passwd', typeFlag: '2' },
    ]);

    const res = extractSourceFilesFromTarGz(gz);
    expect(res.files.map((f) => f.relPath)).toEqual(['src/index.ts']);
    expect(res.coverage.skippedSensitiveFiles).toBe(1);
    expect(res.coverage.skippedBinaryOrVendorFiles).toBeGreaterThanOrEqual(2);
  });

  it('parses repo, tree, blob, commit, and pull URLs strictly and streams GitHub tarball end-to-end', async () => {
    expect(parseGitHubUrl('https://github.com/vercel/next.js')).toEqual({
      owner: 'vercel',
      repo: 'next.js',
      kind: 'repo',
    });
    expect(parseGitHubUrl('https://github.com/acme/app/pull/42')).toEqual({
      owner: 'acme',
      repo: 'app',
      kind: 'pull',
      pullNumber: 42,
    });
    expect(parseGitHubUrl('https://github.com/acme/app/commit/deadbeef1234')).toEqual({
      owner: 'acme',
      repo: 'app',
      kind: 'commit',
      ref: 'deadbeef1234',
    });
    expect(parseGitHubUrl('http://169.254.169.254/latest')).toBeNull();
    expect(parseGitHubUrl('https://evil.com/acme/app')).toBeNull();

    const gz = buildTarGz([
      { name: 'acme-app-HEAD/src/api.ts', content: 'export async function run() { const r = (await fetch("/x")).json(); return r; }\n' },
      { name: 'acme-app-HEAD/src/ui.tsx', content: 'export const Logo = () => <img src="/logo.png" />;\n' },
    ]);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response(new Uint8Array(gz), { status: 200 })) as unknown as typeof fetch;

    try {
      const gh = await reviewGitHubTarget({
        repoUrl: 'https://github.com/acme/app',
        options: { aiReview: false },
      });
      expect(gh.coverage.sourceMode).toBe('github_tarball');
      expect(gh.filesScanned).toBe(2);
      expect(gh.findings.some((f) => f.ruleId === 'rel-unchecked-fetch-json')).toBe(true);
      expect(gh.findings.some((f) => f.ruleId === 'a11y-img-alt')).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
