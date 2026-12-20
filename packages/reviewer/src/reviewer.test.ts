import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseGitHubUrl, reviewCodeSnippet, reviewGitHubTarget, reviewSourceDirectory } from './index.js';

let tmpDir = '';

describe('@probe/reviewer static + security code audit engine', () => {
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
      <img src="/hero.png" />
      <button onClick={() => {}}>Broken Save</button>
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

  it('flags private env leaks in client components, dead onClick handlers, and missing alt while ignoring .env files', async () => {
    const report = await reviewSourceDirectory(tmpDir, { aiReview: false });
    expect(report.filesScanned).toBe(2);
    expect(report.findings.every((f) => !f.filePath.includes('.env'))).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'sec-client-env-leak')).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'rel-noop-handler')).toBe(true);
    expect(report.findings.some((f) => f.ruleId === 'a11y-img-alt' && Boolean(f.unifiedDiff))).toBe(true);
    expect(report.overallScore).toBeLessThanOrEqual(59);
    expect(report.scoreCapApplied).toBeTruthy();
  });

  it('scores clean snippet at 100/100 and detects SQL template interpolation', async () => {
    const clean = await reviewCodeSnippet({
      filename: 'math.ts',
      code: 'export const sum = (a: number, b: number) => a + b;\n',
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

  it('supports filtering reviewSourceDirectory via onlyFiles list', async () => {
    const report = await reviewSourceDirectory(tmpDir, {
      aiReview: false,
      onlyFiles: ['src/clean.ts'],
    });
    expect(report.filesScanned).toBe(1);
    expect(report.overallScore).toBe(100);
    expect(report.findings).toHaveLength(0);
  });

  it('validates strict github.com URLs and reviews GitHub blob targets cleanly', async () => {
    expect(parseGitHubUrl('https://github.com/vercel/next.js')).toEqual({
      owner: 'vercel',
      repo: 'next.js',
      kind: 'repo',
    });
    expect(parseGitHubUrl('https://github.com/acme/app/blob/main/src/pay.tsx')).toEqual({
      owner: 'acme',
      repo: 'app',
      kind: 'blob',
      ref: 'main',
      subPath: 'src/pay.tsx',
    });
    expect(parseGitHubUrl('http://169.254.169.254/latest')).toBeNull();
    expect(parseGitHubUrl('https://evil.com/acme/app')).toBeNull();

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      new Response('<img src="/logo.png" />\n', { status: 200 })
    ) as unknown as typeof fetch;

    try {
      const gh = await reviewGitHubTarget({
        repoUrl: 'https://github.com/acme/app/blob/main/src/logo.tsx',
        options: { aiReview: false },
      });
      expect(gh.targetName).toBe('acme/app:src/logo.tsx');
      expect(gh.filesScanned).toBe(1);
      expect(gh.findings.some((f) => f.ruleId === 'a11y-img-alt')).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
