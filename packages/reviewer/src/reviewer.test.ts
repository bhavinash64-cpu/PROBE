import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { reviewCodeSnippet, reviewSourceDirectory } from './index.js';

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
});
