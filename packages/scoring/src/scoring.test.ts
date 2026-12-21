import { describe, expect, it } from 'vitest';
import type { RawScanEvidence } from '@probe/runner';
import { compareAuditReports, estimateAuditCostUsd, normalizeAndScore } from './index.js';

function baseEvidence(): RawScanEvidence {
  return {
    targetUrl: 'https://example.com/',
    finalUrl: 'https://example.com/',
    executionMode: 'safe_cloud',
    status: 'completed',
    startedAt: '2026-12-15T00:00:00.000Z',
    completedAt: '2026-12-15T00:00:10.000Z',
    durationMs: 10_000,
    pagesVisited: ['https://example.com/'],
    actionsExecuted: [],
    deadControls: [],
    overlaps: [],
    heavyAssets: [],
    consoleRecords: [],
    pageErrors: [],
    networkRecords: [],
    viewportMetrics: [
      { viewport: 'desktop', width: 1440, height: 900, scrollWidth: 1440, overflowX: 0, clippedElements: 0, brokenImages: [], smallTapTargets: 0 },
    ],
    securityHeaders: [],
    cookieFindings: [],
    secretFindings: [],
    mixedContentUrls: [],
    sourceMapUrls: [],
    blockedEgressUrls: [],
    seo: { title: 'Example', description: 'Desc', canonical: 'https://example.com', ogTitle: 'Example', ogImage: '', twitterCard: '', h1Count: 1, imagesMissingAlt: 0 },
    performance: { ttfbMs: 120, lcpMs: 900, cls: 0.01, inpMs: 45, domContentLoadedMs: 400 },
  };
}

describe('@probe/scoring', () => {
  it('scores a clean site at 100/100', () => {
    const report = normalizeAndScore('run_clean', baseEvidence());
    expect(report.overallScore).toBe(100);
    expect(report.issues).toHaveLength(0);
    expect(report.scoreCapApplied).toBeUndefined();
  });

  it('deduplicates repeated identical console errors', () => {
    const ev = baseEvidence();
    ev.consoleRecords = [
      { type: 'error', text: 'Failed to load font', url: 'https://example.com/', isHydration: false, timestamp: ev.completedAt },
      { type: 'error', text: 'Failed to load font', url: 'https://example.com/', isHydration: false, timestamp: ev.completedAt },
    ];
    const report = normalizeAndScore('run_dedup', ev);
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0]?.copyFixPrompt).toContain('Fix this verified issue found by Probe');
  });

  it('caps overall score at 59 for confirmed exposed private secret', () => {
    const ev = baseEvidence();
    ev.secretFindings = [
      { rule: 'Stripe Live Secret Key', classification: 'private_secret', preview: 'sk_live...XYZ' },
    ];
    const report = normalizeAndScore('run_secret', ev);
    expect(report.overallScore).toBeLessThanOrEqual(59);
    expect(report.scoreCapApplied).toContain('security');
  });

  it('marks missing performance & SEO data as not_tested (never passing)', () => {
    const ev = baseEvidence();
    ev.performance = null;
    ev.seo = null;
    const report = normalizeAndScore('run_partial', ev);
    const perf = report.categoryScores.find((c) => c.category === 'performance');
    const seo = report.categoryScores.find((c) => c.category === 'seo_a11y');
    expect(perf?.status).toBe('not_tested');
    expect(perf?.score).toBeNull();
    expect(seo?.status).toBe('not_tested');
    expect(seo?.score).toBeNull();
  });

  it('drops low-confidence AI observations (< 0.75)', () => {
    const ev = baseEvidence();
    const report = normalizeAndScore('run_ai_filter', ev, {
      aiIssues: [
        {
          id: 'ai_low',
          category: 'ui_ux',
          severity: 'polish',
          title: 'Slightly subjective font choice',
          description: 'Maybe try another font',
          url: ev.targetUrl,
          timestamp: ev.completedAt,
          confidence: 0.45,
          source: 'ai_grounded',
          evidence: [{ type: 'screenshot', summary: 'desktop' }],
          suggestedFix: 'Keep as is',
          copyFixPrompt: 'n/a',
        },
      ],
    });
    expect(report.issues).toHaveLength(0);
  });

  it('flags unresponsive dead buttons, poor LCP, and insecure cookies', () => {
    const ev = baseEvidence();
    ev.deadControls = [
      { label: 'Export PDF', selector: 'button[aria/text="Export PDF"]', url: ev.targetUrl, reason: 'No DOM or network change.' },
    ];
    ev.performance = { ttfbMs: 150, lcpMs: 4200, cls: 0.02, inpMs: 320, domContentLoadedMs: 600 };
    ev.cookieFindings = [{ name: 'sid', missingFlags: ['HttpOnly', 'Secure'] }];
    const report = normalizeAndScore('run_glitches', ev);
    expect(report.issues.some((i) => i.title.includes('Unresponsive button'))).toBe(true);
    expect(report.issues.some((i) => i.title.includes('Slow Largest Contentful Paint'))).toBe(true);
    expect(report.issues.some((i) => i.title.includes('Cookie "sid"'))).toBe(true);
    expect(report.overallScore!).toBeLessThan(100);
  });

  it('computes resolved issues, new regressions, and score deltas across two runs', () => {
    const evBefore = baseEvidence();
    evBefore.securityHeaders = [
      { header: 'Content-Security-Policy', present: false, severity: 'warning', message: 'Missing CSP' },
    ];
    const before = normalizeAndScore('run_before', evBefore);

    const evAfter = baseEvidence();
    evAfter.deadControls = [
      { label: 'Export PDF', selector: 'button', url: evAfter.targetUrl, reason: 'No change' },
    ];
    const after = normalizeAndScore('run_after', evAfter);

    const diff = compareAuditReports(before, after);
    expect(diff.resolvedIssues.some((i) => i.title.includes('Content-Security-Policy'))).toBe(true);
    expect(diff.regressedIssues.some((i) => i.title.includes('Unresponsive button'))).toBe(true);
  });

  it('flags blocked SSRF egress attempts, clipped text, slow INP, and estimates run COGS', () => {
    const ev = baseEvidence();
    ev.blockedEgressUrls = ['http://169.254.169.254/latest/meta-data'];
    ev.viewportMetrics = [
      { viewport: 'mobile', width: 390, height: 844, scrollWidth: 390, overflowX: 0, clippedElements: 4, brokenImages: [], smallTapTargets: 0 },
    ];
    ev.performance = { ttfbMs: 120, lcpMs: 900, cls: 0.01, inpMs: 280, domContentLoadedMs: 400 };
    const report = normalizeAndScore('run_hardened', ev);
    expect(report.issues.some((i) => i.title.includes('SSRF subrequest'))).toBe(true);
    expect(report.issues.some((i) => i.title.includes('clipped text/UI element'))).toBe(true);
    expect(report.issues.some((i) => i.title.includes('Slow interaction latency INP'))).toBe(true);
    expect(report.overallScore).toBeLessThanOrEqual(59);

    const usd = estimateAuditCostUsd({ durationMs: 20_000, inputTokens: 2000, outputTokens: 800, screenshotsCount: 3 });
    expect(usd).toBeGreaterThan(0);
    expect(usd).toBeLessThan(0.05);
  });

  it('scores Deep Soak telemetry: heap/DOM leaks, polling storms, broken internal links, deep a11y & stuck spinners', () => {
    const ev = baseEvidence();
    ev.deepSoakMetrics = {
      assertionsExecuted: 42,
      heapStartMb: 18,
      heapEndMb: 52,
      heapDeltaMb: 34,
      domNodesStart: 400,
      domNodesEnd: 1850,
      domNodesDelta: 1450,
      consoleWarningsCount: 18,
      duplicateApiCalls: [{ key: 'GET https://example.com/api/poll', count: 14 }],
      brokenInternalLinks: [{ url: 'https://example.com/missing', status: 404 }],
      unlabeledInputs: 2,
      duplicateIds: 1,
      missingMainLandmark: true,
      stuckSpinners: 1,
      oversizedScripts: [{ url: 'https://example.com/bundle.js', sizeKb: 640 }],
    };
    const report = normalizeAndScore('run_soak', ev);
    const titles = report.issues.map((i) => i.title);
    expect(titles.some((t) => t.includes('SPA memory leak'))).toBe(true);
    expect(titles.some((t) => t.includes('Unbounded DOM growth'))).toBe(true);
    expect(titles.some((t) => t.includes('API polling storm'))).toBe(true);
    expect(titles.some((t) => t.includes('Broken internal link'))).toBe(true);
    expect(titles.some((t) => t.includes('Console warning burst'))).toBe(true);
    expect(titles.some((t) => t.includes('missing accessible label'))).toBe(true);
    expect(titles.some((t) => t.includes('duplicate DOM id'))).toBe(true);
    expect(titles.some((t) => t.includes('<main> landmark'))).toBe(true);
    expect(titles.some((t) => t.includes('loading indicator'))).toBe(true);
    expect(report.overallScore!).toBeLessThan(85);
  });
});
