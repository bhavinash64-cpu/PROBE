import crypto from 'node:crypto';
import {
  SCORING_WEIGHTS,
  type AuditReport,
  type Category,
  type CategoryScore,
  type Issue,
  type Severity,
} from '@probe/schemas';
import type { RawScanEvidence } from '@probe/runner';

function issueId(key: string): string {
  return `iss_${crypto.createHash('sha1').update(key).digest('hex').slice(0, 10)}`;
}

export function buildCopyFixPrompt(params: {
  title: string;
  severity: Severity;
  url: string;
  viewport?: string;
  evidenceSummary: string;
  suggestedFix: string;
}): string {
  return [
    `Fix this verified issue found by Probe:`,
    `- Title: ${params.title}`,
    `- Severity: ${params.severity.toUpperCase()}`,
    `- URL: ${params.url}${params.viewport ? ` (${params.viewport})` : ''}`,
    `- Evidence: ${params.evidenceSummary}`,
    `- Suggested Fix: ${params.suggestedFix}`,
    ``,
    `Constraints: Fix the root cause cleanly without breaking existing behavior, add or update a test if appropriate, and verify the issue no longer reproduces.`,
  ].join('\n');
}

function pushUnique(map: Map<string, Issue>, dedupKey: string, issue: Issue): void {
  if (!map.has(dedupKey)) {
    map.set(dedupKey, issue);
  }
}

export function normalizeAndScore(
  runId: string,
  evidence: RawScanEvidence,
  options?: { projectId?: string; aiIssues?: Issue[] }
): AuditReport {
  const issuesMap = new Map<string, Issue>();
  const now = evidence.completedAt;

  // 1. Page errors (uncaught exceptions)
  for (const err of evidence.pageErrors) {
    const key = `pageerror:${err.message.slice(0, 120)}`;
    const fix = 'Wrap the failing code path, validate nullable values before access, and add an error boundary where appropriate.';
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'reliability',
      severity: 'critical',
      title: `Uncaught error: ${err.message.slice(0, 80)}`,
      description: err.message,
      url: err.url || evidence.targetUrl,
      timestamp: err.timestamp,
      confidence: 1,
      source: 'deterministic',
      evidence: [
        {
          type: 'page_error',
          summary: err.message,
          ...(err.stack ? { stackTrace: err.stack.slice(0, 600) } : {}),
        },
      ],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({
        title: `Uncaught error: ${err.message.slice(0, 80)}`,
        severity: 'critical',
        url: err.url || evidence.targetUrl,
        evidenceSummary: err.message,
        suggestedFix: fix,
      }),
    });
  }

  // 2. Hydration & console errors
  for (const rec of evidence.consoleRecords) {
    if (rec.type !== 'error' && !rec.isHydration) continue;
    const key = `console:${rec.isHydration ? 'hydration' : 'err'}:${rec.text.slice(0, 120)}`;
    const title = rec.isHydration
      ? 'React/SSR hydration mismatch detected'
      : `Console error: ${rec.text.slice(0, 72)}`;
    const severity: Severity = rec.isHydration ? 'warning' : 'warning';
    const fix = rec.isHydration
      ? 'Ensure server-rendered HTML matches initial client render (avoid reading Date.now(), Math.random(), or window during SSR).'
      : 'Resolve the logged console error and verify clean console output on reload.';
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'reliability',
      severity,
      title,
      description: rec.text,
      url: rec.url || evidence.targetUrl,
      timestamp: rec.timestamp,
      confidence: 1,
      source: 'deterministic',
      evidence: [{ type: 'console_error', summary: rec.text.slice(0, 400) }],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({
        title,
        severity,
        url: rec.url || evidence.targetUrl,
        evidenceSummary: rec.text.slice(0, 200),
        suggestedFix: fix,
      }),
    });
  }

  // 3. Network failures & slow APIs
  for (const net of evidence.networkRecords) {
    if (net.failed || net.status >= 400) {
      const severity: Severity = net.status >= 500 || net.status === 0 ? 'critical' : 'warning';
      const key = `net:${net.method}:${net.status}:${net.url}`;
      const title =
        net.status >= 400
          ? `HTTP ${net.status} on ${net.method} ${safePathname(net.url)}`
          : `Request failed: ${net.method} ${safePathname(net.url)}`;
      const fix =
        net.status >= 500
          ? 'Inspect server logs for this endpoint and fix the unhandled failure.'
          : 'Verify the endpoint URL, CORS headers, and missing asset paths.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'reliability',
        severity,
        title,
        description: net.failureText ?? `Returned HTTP ${net.status} in ${net.durationMs}ms.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [
          {
            type: 'network_response',
            summary: `${net.method} ${net.url} → ${net.status || net.failureText}`,
            requestUrl: net.url,
            ...(net.status ? { statusCode: net.status } : {}),
          },
        ],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({
          title,
          severity,
          url: evidence.targetUrl,
          evidenceSummary: `${net.method} ${net.url} → ${net.status || net.failureText}`,
          suggestedFix: fix,
        }),
      });
    } else if (net.isSlowApi) {
      const key = `slow:${net.url}`;
      const title = `Slow API request (${net.durationMs}ms): ${safePathname(net.url)}`;
      const fix = 'Optimize database queries, add caching, or defer non-critical data fetching.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'performance',
        severity: 'warning',
        title,
        description: `API request took ${net.durationMs}ms to respond.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'network_response', summary: `${net.durationMs}ms for ${net.url}`, requestUrl: net.url }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({
          title,
          severity: 'warning',
          url: evidence.targetUrl,
          evidenceSummary: `${net.durationMs}ms on ${net.url}`,
          suggestedFix: fix,
        }),
      });
    }
  }

  // 4. Viewport UI / Mobile issues
  for (const vp of evidence.viewportMetrics) {
    if (vp.overflowX > 2) {
      const key = `overflow:${vp.viewport}`;
      const title = `Horizontal overflow (+${vp.overflowX}px) on ${vp.viewport}`;
      const fix = 'Check fixed-width containers, un-wrapped tables/code blocks, or wide images and constrain with max-w-full / overflow-x-auto.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: `Content width (${vp.scrollWidth}px) exceeds ${vp.viewport} viewport (${vp.width}px).`,
        url: evidence.targetUrl,
        viewport: vp.viewport,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `scrollWidth=${vp.scrollWidth}px vs innerWidth=${vp.width}px` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({
          title,
          severity: 'warning',
          url: evidence.targetUrl,
          viewport: `${vp.width}×${vp.height}`,
          evidenceSummary: `overflowX=+${vp.overflowX}px`,
          suggestedFix: fix,
        }),
      });
    }
    if (vp.brokenImages.length > 0) {
      const key = `broken_img:${vp.viewport}:${vp.brokenImages[0]}`;
      const title = `${vp.brokenImages.length} broken image(s) on ${vp.viewport}`;
      const fix = 'Ensure all image URLs resolve with HTTP 200 and valid MIME types.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: `Failed images: ${vp.brokenImages.slice(0, 5).join(', ')}`,
        url: evidence.targetUrl,
        viewport: vp.viewport,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `brokenImages: ${vp.brokenImages.slice(0, 5).join(', ')}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({
          title,
          severity: 'warning',
          url: evidence.targetUrl,
          viewport: `${vp.width}×${vp.height}`,
          evidenceSummary: vp.brokenImages.slice(0, 3).join(', '),
          suggestedFix: fix,
        }),
      });
    }
    if (vp.viewport === 'mobile' && vp.smallTapTargets >= 5) {
      const key = `tap_targets:mobile`;
      const title = `${vp.smallTapTargets} small tap targets (<44px) on mobile`;
      const fix = 'Increase interactive button/link padding or min-h/min-w to at least 44×44px for touch comfort.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'ui_ux',
        severity: 'polish',
        title,
        description: `${vp.smallTapTargets} visible interactive controls measure smaller than 44×44px on 390×844 mobile.`,
        url: evidence.targetUrl,
        viewport: 'mobile',
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${vp.smallTapTargets} controls < 44x44px` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({
          title,
          severity: 'polish',
          url: evidence.targetUrl,
          viewport: '390×844',
          evidenceSummary: `${vp.smallTapTargets} small controls`,
          suggestedFix: fix,
        }),
      });
    }
  }

  // 5. Passive Security & Secrets
  for (const s of evidence.secretFindings) {
    if (s.classification !== 'private_secret') continue;
    const key = `secret:${s.rule}:${s.preview}`;
    const title = `Possible exposed private secret: ${s.rule}`;
    const fix = 'Immediately revoke/rotate this credential and move it strictly server-side behind environment variables.';
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'security',
      severity: 'critical',
      title,
      description: `A pattern matching ${s.rule} (${s.preview}) was found in public client-side code.`,
      url: evidence.targetUrl,
      timestamp: now,
      confidence: 0.95,
      source: 'deterministic',
      evidence: [{ type: 'bundle_match', summary: `${s.rule}: ${s.preview}` }],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({
        title,
        severity: 'critical',
        url: evidence.targetUrl,
        evidenceSummary: `${s.rule} (${s.preview})`,
        suggestedFix: fix,
      }),
    });
  }

  for (const h of evidence.securityHeaders) {
    const key = `header:${h.header}`;
    const fix = `Add the ${h.header} HTTP response header in middleware or hosting config.`;
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'security',
      severity: h.severity,
      title: `Missing ${h.header} header`,
      description: h.message,
      url: evidence.targetUrl,
      timestamp: now,
      confidence: 1,
      source: 'deterministic',
      evidence: [{ type: 'header', summary: h.message }],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({
        title: `Missing ${h.header} header`,
        severity: h.severity,
        url: evidence.targetUrl,
        evidenceSummary: h.message,
        suggestedFix: fix,
      }),
    });
  }

  // 6. SEO & A11y
  if (evidence.seo) {
    if (!evidence.seo.title.trim()) {
      const fix = 'Add a descriptive <title> tag in your page metadata.';
      pushUnique(issuesMap, 'seo:title', {
        id: issueId('seo:title'),
        category: 'seo_a11y',
        severity: 'warning',
        title: 'Missing page <title>',
        description: 'Document has no <title> element.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'title=""' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title: 'Missing page <title>', severity: 'warning', url: evidence.targetUrl, evidenceSummary: 'Empty <title>', suggestedFix: fix }),
      });
    }
    if (!evidence.seo.description.trim()) {
      const fix = 'Add a concise <meta name="description"> tag (120–160 characters).';
      pushUnique(issuesMap, 'seo:desc', {
        id: issueId('seo:desc'),
        category: 'seo_a11y',
        severity: 'polish',
        title: 'Missing meta description',
        description: 'No <meta name="description"> tag detected.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'meta[name="description"] missing' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title: 'Missing meta description', severity: 'polish', url: evidence.targetUrl, evidenceSummary: 'No meta description', suggestedFix: fix }),
      });
    }
    if (evidence.seo.imagesMissingAlt > 0) {
      const fix = 'Add meaningful alt attributes to informative images (or alt="" for purely decorative ones).';
      pushUnique(issuesMap, 'a11y:alt', {
        id: issueId('a11y:alt'),
        category: 'seo_a11y',
        severity: 'polish',
        title: `${evidence.seo.imagesMissingAlt} image(s) missing alt text`,
        description: `${evidence.seo.imagesMissingAlt} <img> elements lack descriptive alt attributes.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `imagesMissingAlt=${evidence.seo.imagesMissingAlt}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title: `${evidence.seo.imagesMissingAlt} image(s) missing alt text`, severity: 'polish', url: evidence.targetUrl, evidenceSummary: `count=${evidence.seo.imagesMissingAlt}`, suggestedFix: fix }),
      });
    }
  }

  // Merge grounded AI issues (confidence >= 0.75 enforced)
  for (const ai of options?.aiIssues ?? []) {
    if (ai.confidence < 0.75 || ai.evidence.length === 0) continue;
    pushUnique(issuesMap, `ai:${ai.category}:${ai.title.toLowerCase()}`, ai);
  }

  const issues = Array.from(issuesMap.values());

  // Compute category scores (missing data => not_tested, never passing!)
  const categoryScores: CategoryScore[] = (Object.keys(SCORING_WEIGHTS) as Category[]).map((cat) => {
    const tested =
      cat === 'seo_a11y'
        ? evidence.seo !== null
        : cat === 'performance'
          ? evidence.performance !== null
          : cat === 'ui_ux'
            ? evidence.viewportMetrics.length > 0
            : true;

    if (!tested) {
      return {
        category: cat,
        score: null,
        weight: SCORING_WEIGHTS[cat],
        status: 'not_tested',
        notes: 'Required measurements were not available for this run.',
      };
    }

    const catIssues = issues.filter((i) => i.category === cat);
    let score = 100;
    for (const i of catIssues) {
      score -= i.severity === 'critical' ? 25 : i.severity === 'warning' ? 10 : 3;
    }
    return {
      category: cat,
      score: Math.max(0, Math.min(100, score)),
      weight: SCORING_WEIGHTS[cat],
      status: 'measured',
    };
  });

  // Weighted average across MEASURED categories only
  const measured = categoryScores.filter((c): c is CategoryScore & { score: number } => c.score !== null);
  const weightSum = measured.reduce((sum, c) => sum + c.weight, 0);
  let overallScore =
    weightSum > 0
      ? Math.round(measured.reduce((sum, c) => sum + c.score * (c.weight / weightSum), 0))
      : null;

  let scoreCapApplied: string | undefined;
  const hasSecret = issues.some((i) => i.category === 'security' && i.severity === 'critical');
  const hasPageError = issues.some((i) => i.category === 'reliability' && i.severity === 'critical');

  if (overallScore !== null && hasSecret && overallScore > 59) {
    overallScore = 59;
    scoreCapApplied = 'Capped at 59 due to confirmed critical security exposure.';
  } else if (overallScore !== null && hasPageError && overallScore > 59) {
    overallScore = 59;
    scoreCapApplied = 'Capped at 59 due to confirmed uncaught crash or HTTP 5xx failure.';
  }

  return {
    schemaVersion: '1.0',
    runId,
    ...(options?.projectId ? { projectId: options.projectId } : {}),
    targetUrl: evidence.targetUrl,
    executionMode: evidence.executionMode,
    status: evidence.status,
    startedAt: evidence.startedAt,
    completedAt: evidence.completedAt,
    overallScore,
    ...(scoreCapApplied ? { scoreCapApplied } : {}),
    categoryScores,
    issues,
    artifacts: [],
    summary: `Found ${issues.length} deduplicated issue(s) across ${measured.length} measured categories.`,
  };
}

function safePathname(rawUrl: string): string {
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return rawUrl.slice(0, 48);
  }
}
