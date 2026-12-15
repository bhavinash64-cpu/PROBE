import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Issue } from '@probe/schemas';
import { clearCliCredentials, loadCliCredentials, saveCliCredentials } from './credentials.js';
import { applyProposalsWithApproval, formatPatchBundle, mapIssuesToLocalRepo } from './repo-fixer.js';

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
      path.join(tmpRepo, 'src', 'HeroLogo.tsx'),
      'export function HeroLogo() {\n  return <img src="/brand.png" width={32} height={32} />;\n}\n',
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

  it('generates unified patch bundle and applies changes ONLY after explicit developer approval', async () => {
    const imgIssue: Issue = {
      id: 'iss_alt',
      category: 'seo_a11y',
      severity: 'polish',
      title: '1 image(s) missing alt text',
      description: '1 img element lacks alt',
      url: 'http://localhost:3000/',
      timestamp: new Date().toISOString(),
      confidence: 1,
      source: 'deterministic',
      evidence: [{ type: 'dom_metric', summary: 'imagesMissingAlt=1' }],
      suggestedFix: 'Add alt text',
      copyFixPrompt: 'Add alt text',
    };

    const { proposals } = await mapIssuesToLocalRepo(tmpRepo, [imgIssue]);
    expect(proposals).toHaveLength(1);
    const bundle = formatPatchBundle(proposals);
    expect(bundle).toContain('--- a/src/HeroLogo.tsx');
    expect(bundle).toContain('<img alt="" src="/brand.png"');

    // Declined -> file remains unmodified
    const declined = await applyProposalsWithApproval(tmpRepo, proposals, async () => false);
    expect(declined.applied).toHaveLength(0);
    expect(declined.skipped).toHaveLength(1);
    const untouched = await fs.readFile(path.join(tmpRepo, 'src', 'HeroLogo.tsx'), 'utf8');
    expect(untouched).not.toContain('alt=""');

    // Approved -> file updated cleanly
    const approved = await applyProposalsWithApproval(tmpRepo, proposals, async () => true);
    expect(approved.applied).toEqual(['src/HeroLogo.tsx']);
    const updated = await fs.readFile(path.join(tmpRepo, 'src', 'HeroLogo.tsx'), 'utf8');
    expect(updated).toContain('<img alt="" src="/brand.png"');
  });

  it('persists, reads, and clears CLI device credentials safely under PROBE_HOME', async () => {
    const probeHome = path.join(tmpRepo, '.probe-home');
    process.env.PROBE_HOME = probeHome;
    try {
      expect(await loadCliCredentials()).toBeNull();
      await saveCliCredentials({
        apiBaseUrl: 'http://localhost:3000',
        token: 'pcli_0123456789abcdef0123456789abcdef',
        code: 'PRB-TEST',
        machineName: 'devbox',
        approvedAt: new Date().toISOString(),
      });
      const loaded = await loadCliCredentials();
      expect(loaded?.token).toBe('pcli_0123456789abcdef0123456789abcdef');
      expect(loaded?.code).toBe('PRB-TEST');
      expect(await clearCliCredentials()).toBe(true);
      expect(await loadCliCredentials()).toBeNull();
    } finally {
      delete process.env.PROBE_HOME;
    }
  });
});
