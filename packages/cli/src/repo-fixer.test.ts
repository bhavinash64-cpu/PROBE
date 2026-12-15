import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Issue } from '@probe/schemas';
import { mapIssuesToLocalRepo } from './repo-fixer.js';

let tmpRepo = '';

describe('mapIssuesToLocalRepo (Module 06 Code Fixer)', () => {
  beforeAll(async () => {
    tmpRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'probe-repo-'));
    await fs.mkdir(path.join(tmpRepo, 'src'), { recursive: true });
    await fs.writeFile(
      path.join(tmpRepo, '.env.local'),
      'STRIPE_SECRET_KEY=sk_live_secret_never_read\nExport PDF\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpRepo, 'src', 'Toolbar.tsx'),
      'export function Toolbar() {\n  return <button>Export PDF</button>;\n}\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpRepo, 'next.config.ts'),
      'export default { async headers() { return []; } };\n',
      'utf8'
    );
    await fs.mkdir(path.join(tmpRepo, 'src/app/api/runs/[id]/report'), { recursive: true });
    await fs.mkdir(path.join(tmpRepo, 'src/app/api/cli/session'), { recursive: true });
    await fs.writeFile(path.join(tmpRepo, 'src/app/api/cli/session/route.ts'), 'export async function GET() {}\n', 'utf8');
    await fs.writeFile(path.join(tmpRepo, 'src/app/api/runs/[id]/report/route.ts'), 'export async function GET() {}\n', 'utf8');
  });

  afterAll(async () => {
    await fs.rm(tmpRepo, { recursive: true, force: true });
  });

  it('maps dead button and missing security header to exact source files while excluding .env files', async () => {
    const sampleIssues: Issue[] = [
      {
        id: 'iss_btn',
        category: 'reliability',
        severity: 'warning',
        title: 'Unresponsive button: "Export PDF"',
        description: 'Button produced no change',
        url: 'http://localhost:3000/',
        timestamp: new Date().toISOString(),
        confidence: 0.9,
        source: 'deterministic',
        evidence: [{ type: 'dead_control', summary: 'No effect' }],
        suggestedFix: 'Wire handler',
        copyFixPrompt: 'Fix Export PDF',
      },
      {
        id: 'iss_hdr',
        category: 'security',
        severity: 'warning',
        title: 'Missing Content-Security-Policy header',
        description: 'Missing CSP header',
        url: 'http://localhost:3000/',
        timestamp: new Date().toISOString(),
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'header', summary: 'No CSP' }],
        suggestedFix: 'Add CSP',
        copyFixPrompt: 'Add CSP',
      },
      {
        id: 'iss_route',
        category: 'performance',
        severity: 'warning',
        title: 'Slow API request (2100ms): /api/runs/run_abc/report',
        description: 'Slow API',
        url: 'http://localhost:3000/',
        timestamp: new Date().toISOString(),
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'network_response', summary: '2100ms', requestUrl: 'http://localhost:3000/api/runs/run_abc/report' }],
        suggestedFix: 'Optimize query',
        copyFixPrompt: 'Optimize',
      },
      {
        id: 'iss_unknown_ext',
        category: 'performance',
        severity: 'warning',
        title: 'Slow external API',
        description: 'Slow',
        url: 'http://localhost:3000/',
        timestamp: new Date().toISOString(),
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'network_response', summary: '2100ms', requestUrl: 'https://cdn.other.example/unmatched/path' }],
        suggestedFix: 'Optimize',
        copyFixPrompt: 'Optimize',
      },
    ];

    const { mappedIssues, proposals } = await mapIssuesToLocalRepo(tmpRepo, sampleIssues);
    expect(mappedIssues[0]?.sourceLocation?.filePath).toBe('src/Toolbar.tsx');
    expect(mappedIssues[0]?.sourceLocation?.startLine).toBe(2);
    expect(mappedIssues[1]?.sourceLocation?.filePath).toBe('next.config.ts');
    expect(mappedIssues[2]?.sourceLocation?.filePath).toBe('src/app/api/runs/[id]/report/route.ts');
    expect(mappedIssues[3]?.sourceLocation).toBeUndefined();
    expect(proposals.every((p) => !p.location.filePath.includes('.env'))).toBe(true);
  });
});
