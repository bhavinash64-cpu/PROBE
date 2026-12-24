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

  // 1. Page errors (uncaught runtime crashes)
  for (const err of evidence.pageErrors) {
    const key = `pageerror:${err.message.slice(0, 120)}`;
    const fix = 'Wrap the failing code path, guard nullable values before access, and add an error boundary where appropriate.';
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
    const fix = rec.isHydration
      ? 'Ensure server-rendered HTML matches initial client render (avoid reading Date.now(), Math.random(), or window during SSR).'
      : 'Resolve the logged console error and verify clean console output on reload.';
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'reliability',
      severity: 'warning',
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
        severity: 'warning',
        url: rec.url || evidence.targetUrl,
        evidenceSummary: rec.text.slice(0, 200),
        suggestedFix: fix,
      }),
    });
  }

  // 3. Dead / unresponsive interactive buttons
  for (const dead of evidence.deadControls ?? []) {
    const key = `dead:${dead.url}:${dead.label}`;
    const title = `Unresponsive button: "${dead.label.slice(0, 48)}"`;
    const fix = 'Wire a real onClick handler, state update, dialog/route action, or disable the control explicitly when inactive.';
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'reliability',
      severity: 'warning',
      title,
      description: `${dead.reason} (${dead.selector})`,
      url: dead.url || evidence.targetUrl,
      timestamp: now,
      confidence: 0.9,
      source: 'deterministic',
      evidence: [
        {
          type: 'dead_control',
          summary: dead.reason,
          selector: dead.selector,
          ...(dead.boundingBox ? { boundingBox: dead.boundingBox } : {}),
        },
      ],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({
        title,
        severity: 'warning',
        url: dead.url || evidence.targetUrl,
        evidenceSummary: `${dead.selector}: ${dead.reason}`,
        suggestedFix: fix,
      }),
    });
  }

  // 4. Network failures & slow APIs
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
          ? 'Inspect server logs for this endpoint and fix the unhandled server exception.'
          : 'Verify the endpoint route, CORS configuration, and missing asset URLs.';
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
      const fix = 'Optimize queries, add response caching, or stream slow payloads asynchronously.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'performance',
        severity: 'warning',
        title,
        description: `API request took ${net.durationMs}ms to respond (>1500ms threshold).`,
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

  // 5. Performance Web Vitals & Heavy Assets
  if (evidence.performance) {
    if (evidence.performance.lcpMs !== null && evidence.performance.lcpMs > 2500) {
      const sev: Severity = evidence.performance.lcpMs > 4000 ? 'critical' : 'warning';
      const title = `Slow Largest Contentful Paint (${evidence.performance.lcpMs}ms)`;
      const fix = 'Preload hero assets, compress above-the-fold images, and eliminate render-blocking CSS/JS.';
      pushUnique(issuesMap, 'perf:lcp', {
        id: issueId('perf:lcp'),
        category: 'performance',
        severity: sev,
        title,
        description: `Measured LCP was ${evidence.performance.lcpMs}ms (Good target <= 2500ms).`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'cwv_metric', summary: `LCP=${evidence.performance.lcpMs}ms` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: sev, url: evidence.targetUrl, evidenceSummary: `LCP=${evidence.performance.lcpMs}ms`, suggestedFix: fix }),
      });
    }
    if (evidence.performance.cls !== null && evidence.performance.cls > 0.1) {
      const sev: Severity = evidence.performance.cls > 0.25 ? 'critical' : 'warning';
      const title = `High layout shift CLS (${evidence.performance.cls})`;
      const fix = 'Reserve explicit width/height on images/embeds and avoid late-inserted DOM banners above existing content.';
      pushUnique(issuesMap, 'perf:cls', {
        id: issueId('perf:cls'),
        category: 'performance',
        severity: sev,
        title,
        description: `Measured Cumulative Layout Shift was ${evidence.performance.cls} (Good target <= 0.1).`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'cwv_metric', summary: `CLS=${evidence.performance.cls}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: sev, url: evidence.targetUrl, evidenceSummary: `CLS=${evidence.performance.cls}`, suggestedFix: fix }),
      });
    }
    if (evidence.performance.ttfbMs !== null && evidence.performance.ttfbMs > 800) {
      const title = `Elevated server TTFB (${evidence.performance.ttfbMs}ms)`;
      const fix = 'Cache dynamic server responses closer to edge or reduce blocking DB queries before first byte.';
      pushUnique(issuesMap, 'perf:ttfb', {
        id: issueId('perf:ttfb'),
        category: 'performance',
        severity: 'warning',
        title,
        description: `Time to First Byte measured ${evidence.performance.ttfbMs}ms (target <= 800ms).`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'cwv_metric', summary: `TTFB=${evidence.performance.ttfbMs}ms` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: `TTFB=${evidence.performance.ttfbMs}ms`, suggestedFix: fix }),
      });
    }
    if (evidence.performance.inpMs !== null && evidence.performance.inpMs > 200) {
      const sev: Severity = evidence.performance.inpMs > 500 ? 'critical' : 'warning';
      const title = `Slow interaction latency INP (${evidence.performance.inpMs}ms)`;
      const fix = 'Move heavy synchronous work out of click handlers or defer non-critical re-renders so UI feedback paints within 200ms.';
      pushUnique(issuesMap, 'perf:inp', {
        id: issueId('perf:inp'),
        category: 'performance',
        severity: sev,
        title,
        description: `Measured click-to-paint latency reached ${evidence.performance.inpMs}ms (Good target <= 200ms).`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.9,
        source: 'deterministic',
        evidence: [{ type: 'cwv_metric', summary: `INP=${evidence.performance.inpMs}ms` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: sev, url: evidence.targetUrl, evidenceSummary: `INP=${evidence.performance.inpMs}ms`, suggestedFix: fix }),
      });
    }
  }

  for (const heavy of evidence.heavyAssets ?? []) {
    const key = `heavy:${heavy.url}`;
    const title = `Heavy ${heavy.resourceType} asset (${heavy.sizeKb} KB): ${safePathname(heavy.url)}`;
    const fix = 'Compress images to WebP/AVIF, code-split heavy JS bundles, or lazy-load below-the-fold assets.';
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'performance',
      severity: 'polish',
      title,
      description: `${heavy.url} transferred ${heavy.sizeKb} KB.`,
      url: evidence.targetUrl,
      timestamp: now,
      confidence: 1,
      source: 'deterministic',
      evidence: [{ type: 'network_response', summary: `${heavy.sizeKb} KB (${heavy.resourceType})`, requestUrl: heavy.url }],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: `${heavy.sizeKb} KB on ${heavy.url}`, suggestedFix: fix }),
    });
  }

  // 6. Viewport UI / Overflow / Overlaps / Broken Images / Tap Targets
  // Deduplicate broken images across all viewports so 1 broken asset never triggers 3x score penalty
  const brokenImgMap = new Map<string, { src: string; viewports: string[]; boundingBox?: typeof evidence.viewportMetrics[number]['firstBrokenImageBox'] }>();
  for (const vp of evidence.viewportMetrics) {
    for (const src of vp.brokenImages) {
      const existing = brokenImgMap.get(src);
      if (existing) {
        if (!existing.viewports.includes(vp.viewport)) existing.viewports.push(vp.viewport);
        if (!existing.boundingBox && vp.firstBrokenImageBox) existing.boundingBox = vp.firstBrokenImageBox;
      } else {
        brokenImgMap.set(src, { src, viewports: [vp.viewport], boundingBox: vp.firstBrokenImageBox });
      }
    }
  }
  for (const entry of Array.from(brokenImgMap.values()).slice(0, 8)) {
    const key = `broken_img:${entry.src}`;
    const vpLabel = entry.viewports.join(', ');
    const title = `Broken image (${vpLabel}): ${safePathname(entry.src)}`;
    const fix = 'Ensure the image URL resolves with HTTP 200 and a valid image MIME type across all viewports.';
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'ui_ux',
      severity: 'warning',
      title,
      description: `Image failed to load (${entry.src}) on viewport(s): ${vpLabel}.`,
      url: evidence.targetUrl,
      viewport: entry.viewports[0] as 'desktop' | 'tablet' | 'mobile',
      timestamp: now,
      confidence: 1,
      source: 'deterministic',
      evidence: [
        {
          type: 'dom_metric',
          summary: `brokenImage on ${vpLabel}: ${entry.src}`,
          requestUrl: entry.src,
          ...(entry.boundingBox ? { boundingBox: entry.boundingBox } : {}),
        },
      ],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({
        title,
        severity: 'warning',
        url: evidence.targetUrl,
        viewport: vpLabel,
        evidenceSummary: entry.src,
        suggestedFix: fix,
      }),
    });
  }

  for (const vp of evidence.viewportMetrics) {
    if (vp.overflowX > 2) {
      const key = `overflow:${vp.viewport}`;
      const title = `Horizontal overflow (+${vp.overflowX}px) on ${vp.viewport}`;
      const fix = 'Fix fixed-width containers, un-wrapped tables/code blocks, or wide images using max-w-full / overflow-x-auto.';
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
        evidence: [
          {
            type: 'dom_metric',
            summary: `scrollWidth=${vp.scrollWidth}px vs innerWidth=${vp.width}px`,
            ...(vp.firstOverflowBox ? { boundingBox: vp.firstOverflowBox } : {}),
          },
        ],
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
    if (vp.viewport === 'mobile' && vp.smallTapTargets >= 5) {
      const key = `tap_targets:mobile`;
      const title = `${vp.smallTapTargets} small tap targets (<44px) on mobile`;
      const fix = 'Increase interactive button/link hit areas to at least 44×44px for touch reliability.';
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
        evidence: [
          {
            type: 'dom_metric',
            summary: `${vp.smallTapTargets} controls < 44x44px`,
            ...(vp.firstSmallTapBox ? { boundingBox: vp.firstSmallTapBox } : {}),
          },
        ],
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
    if ((vp.clippedElements ?? 0) >= 3) {
      const clipped = vp.clippedElements ?? 0;
      const sev: Severity = clipped >= 8 ? 'warning' : 'polish';
      const key = `clipped:${vp.viewport}`;
      const title = `${clipped} clipped text/UI element(s) on ${vp.viewport}`;
      const fix = 'Allow wrapping or add min-w-0 / text-ellipsis where narrow flex/grid containers clip horizontally overflowing text.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'ui_ux',
        severity: sev,
        title,
        description: `${clipped} elements overflowed their hidden container width without intentional truncation on ${vp.viewport} (${vp.width}×${vp.height}).`,
        url: evidence.targetUrl,
        viewport: vp.viewport,
        timestamp: now,
        confidence: 0.9,
        source: 'deterministic',
        evidence: [
          {
            type: 'dom_metric',
            summary: `${clipped} elements with scrollWidth > clientWidth`,
            ...(vp.firstClippedBox ? { boundingBox: vp.firstClippedBox } : {}),
          },
        ],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({
          title,
          severity: sev,
          url: evidence.targetUrl,
          viewport: `${vp.width}×${vp.height}`,
          evidenceSummary: `${clipped} clipped elements`,
          suggestedFix: fix,
        }),
      });
    }
  }

  for (const ov of evidence.overlaps ?? []) {
    const key = `overlap:${ov.viewport}:${ov.firstLabel}:${ov.secondLabel}`;
    const title = `Overlapping controls on ${ov.viewport}: "${ov.firstLabel}" & "${ov.secondLabel}"`;
    const fix = 'Check CSS positioning, z-index, or flex/grid wrapping where interactive controls collide.';
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'ui_ux',
      severity: 'warning',
      title,
      description: `Two visible interactive controls overlap (>35% bounding box overlap) on ${ov.url} (${ov.viewport}).`,
      url: ov.url || evidence.targetUrl,
      viewport: ov.viewport,
      timestamp: now,
      confidence: 0.9,
      source: 'deterministic',
      evidence: [
        {
          type: 'dom_metric',
          summary: `Overlap between "${ov.firstLabel}" and "${ov.secondLabel}"`,
          ...(ov.boundingBox ? { boundingBox: ov.boundingBox } : {}),
        },
      ],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({
        title,
        severity: 'warning',
        url: ov.url || evidence.targetUrl,
        viewport: ov.viewport,
        evidenceSummary: `Controls "${ov.firstLabel}" and "${ov.secondLabel}" overlap visually`,
        suggestedFix: fix,
      }),
    });
  }

  // 7. Passive Security, Secrets, Cookies, Mixed Content & Source Maps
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
    const fix = `Add the ${h.header} HTTP response header in middleware or hosting configuration.`;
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

  for (const c of evidence.cookieFindings) {
    const key = `cookie:${c.name}:${c.missingFlags.join(',')}`;
    const title = `Cookie "${c.name}" missing flags: ${c.missingFlags.join(', ')}`;
    const fix = `Set ${c.missingFlags.join(', ')} security attributes when issuing cookie "${c.name}".`;
    pushUnique(issuesMap, key, {
      id: issueId(key),
      category: 'security',
      severity: 'warning',
      title,
      description: `Browser cookie "${c.name}" lacks ${c.missingFlags.join(', ')}.`,
      url: evidence.targetUrl,
      timestamp: now,
      confidence: 1,
      source: 'deterministic',
      evidence: [{ type: 'cookie', summary: `Cookie "${c.name}" missing ${c.missingFlags.join(', ')}` }],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
    });
  }

  if (evidence.mixedContentUrls.length > 0) {
    const title = `${evidence.mixedContentUrls.length} insecure HTTP asset(s) loaded over HTTPS`;
    const fix = 'Upgrade all mixed-content URLs to HTTPS.';
    pushUnique(issuesMap, 'sec:mixed', {
      id: issueId('sec:mixed'),
      category: 'security',
      severity: 'warning',
      title,
      description: `Mixed content requests: ${evidence.mixedContentUrls.slice(0, 4).join(', ')}`,
      url: evidence.targetUrl,
      timestamp: now,
      confidence: 1,
      source: 'deterministic',
      evidence: [{ type: 'network_response', summary: evidence.mixedContentUrls.slice(0, 4).join(', ') }],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: evidence.mixedContentUrls[0]!, suggestedFix: fix }),
    });
  }

  if (evidence.sourceMapUrls.length > 0 && evidence.executionMode === 'safe_cloud') {
    const title = `${evidence.sourceMapUrls.length} public JavaScript source map(s) accessible`;
    const fix = 'Disable public source maps (`productionBrowserSourceMaps: false`) or restrict access to internal error monitoring only.';
    pushUnique(issuesMap, 'sec:sourcemaps', {
      id: issueId('sec:sourcemaps'),
      category: 'security',
      severity: 'polish',
      title,
      description: `Public .map files exposed: ${evidence.sourceMapUrls.slice(0, 3).join(', ')}`,
      url: evidence.targetUrl,
      timestamp: now,
      confidence: 1,
      source: 'deterministic',
      evidence: [{ type: 'bundle_match', summary: evidence.sourceMapUrls.slice(0, 3).join(', ') }],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: evidence.sourceMapUrls[0]!, suggestedFix: fix }),
    });
  }

  // 8. Deep Soak Telemetry (memory/DOM leaks, polling storms, broken links, stuck spinners, deep a11y)
  const soak = evidence.deepSoakMetrics;
  if (soak) {
    if (soak.heapDeltaMb !== null && soak.heapDeltaMb >= 25) {
      const title = `Possible SPA memory leak (+${soak.heapDeltaMb} MB JS heap)`;
      const fix = 'Audit unmounted React effects, event listeners, timers, and growing module-level caches across route changes.';
      pushUnique(issuesMap, 'soak:heap', {
        id: issueId('soak:heap'),
        category: 'performance',
        severity: soak.heapDeltaMb >= 60 ? 'critical' : 'warning',
        title,
        description: `JS heap grew from ${soak.heapStartMb} MB to ${soak.heapEndMb} MB (+${soak.heapDeltaMb} MB) during navigation.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.85,
        source: 'deterministic',
        evidence: [{ type: 'cwv_metric', summary: `heapStart=${soak.heapStartMb}MB, heapEnd=${soak.heapEndMb}MB` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (soak.domNodesDelta !== null && soak.domNodesDelta >= 1200) {
      const title = `Unbounded DOM growth (+${soak.domNodesDelta} nodes)`;
      const fix = 'Virtualize large lists and confirm detached portals/modals unmount cleanly on route changes.';
      pushUnique(issuesMap, 'soak:dom', {
        id: issueId('soak:dom'),
        category: 'performance',
        severity: 'warning',
        title,
        description: `Total DOM node count grew from ${soak.domNodesStart} to ${soak.domNodesEnd} (+${soak.domNodesDelta}).`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.88,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `domNodesStart=${soak.domNodesStart}, domNodesEnd=${soak.domNodesEnd}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    for (const poll of soak.duplicateApiCalls.slice(0, 3)) {
      const title = `API polling storm (${poll.count}× calls): ${safePathname(poll.key.split(' ')[1] ?? poll.key)}`;
      const fix = 'Check `useEffect` dependency arrays, add request deduplication/caching (React Query/SWR), or debounce repeated fetches.';
      pushUnique(issuesMap, `soak:poll:${poll.key}`, {
        id: issueId(`soak:poll:${poll.key}`),
        category: 'performance',
        severity: poll.count >= 12 ? 'critical' : 'warning',
        title,
        description: `Endpoint \`${poll.key}\` was called ${poll.count} times during a single audit session.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.94,
        source: 'deterministic',
        evidence: [{ type: 'network_response', summary: `${poll.count}× ${poll.key}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: `${poll.count}× ${poll.key}`, suggestedFix: fix }),
      });
    }
    for (const broken of soak.brokenInternalLinks.slice(0, 6)) {
      const title = `Broken internal link (HTTP ${broken.status}): ${safePathname(broken.url)}`;
      const fix = 'Update the `<a href>` target or restore the missing route handler.';
      pushUnique(issuesMap, `soak:link:${broken.url}`, {
        id: issueId(`soak:link:${broken.url}`),
        category: 'reliability',
        severity: broken.status >= 500 ? 'critical' : 'warning',
        title,
        description: `Internal link \`${broken.url}\` returned HTTP ${broken.status} on read-only probe.`,
        url: broken.url,
        timestamp: now,
        confidence: 0.98,
        source: 'deterministic',
        evidence: [{ type: 'network_response', summary: `HEAD/GET ${broken.url} → HTTP ${broken.status}`, requestUrl: broken.url, statusCode: broken.status }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: broken.status >= 500 ? 'critical' : 'warning', url: broken.url, evidenceSummary: `HTTP ${broken.status}`, suggestedFix: fix }),
      });
    }
    if (soak.consoleWarningsCount >= 15) {
      const title = `Console warning burst (${soak.consoleWarningsCount} warnings)`;
      const fix = 'Resolve repeated React/runtime console warnings to prevent noisy production diagnostics.';
      pushUnique(issuesMap, 'soak:warnburst', {
        id: issueId('soak:warnburst'),
        category: 'reliability',
        severity: 'polish',
        title,
        description: `Page emitted ${soak.consoleWarningsCount} console.warn messages during exploration.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.95,
        source: 'deterministic',
        evidence: [{ type: 'console_error', summary: `${soak.consoleWarningsCount} console warnings` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (soak.unlabeledInputs > 0) {
      const title = `${soak.unlabeledInputs} form input(s) missing accessible label`;
      const fix = 'Pair every visible input/select/textarea with a `<label htmlFor="...">`, wrapping `<label>`, or `aria-label`.';
      pushUnique(issuesMap, 'soak:unlabeled', {
        id: issueId('soak:unlabeled'),
        category: 'seo_a11y',
        severity: 'warning',
        title,
        description: `Detected ${soak.unlabeledInputs} visible form field(s) lacking any label or ARIA name.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.92,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${soak.unlabeledInputs} unlabeled input(s)` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (soak.duplicateIds > 0) {
      const title = `${soak.duplicateIds} duplicate DOM id attribute(s)`;
      const fix = 'Ensure every HTML `id` attribute on a rendered page is unique to preserve label linking and ARIA references.';
      pushUnique(issuesMap, 'soak:dupid', {
        id: issueId('soak:dupid'),
        category: 'seo_a11y',
        severity: 'polish',
        title,
        description: `Found ${soak.duplicateIds} duplicated DOM \`id\` value(s) which break \`<label for>\` and anchor targets.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.98,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${soak.duplicateIds} duplicate id(s)` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (soak.missingMainLandmark) {
      const title = 'Missing semantic <main> landmark';
      const fix = 'Wrap primary page content inside `<main>` (or `role="main"`) for screen-reader navigation.';
      pushUnique(issuesMap, 'soak:nomain', {
        id: issueId('soak:nomain'),
        category: 'seo_a11y',
        severity: 'polish',
        title,
        description: 'No visible `<main>` or `[role="main"]` landmark was found on the landing view.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.95,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'No <main> landmark detected' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (soak.stuckSpinners > 0) {
      const title = `${soak.stuckSpinners} loading indicator(s) still active after stability wait`;
      const fix = 'Verify async loading states resolve cleanly on success/error and clear `aria-busy` / skeleton nodes.';
      pushUnique(issuesMap, 'soak:spinner', {
        id: issueId('soak:spinner'),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: `Found ${soak.stuckSpinners} visible \`aria-busy="true"\` or \`role="progressbar"\` element(s) still mounted after initial render stabilized.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.8,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${soak.stuckSpinners} active busy/progressbar indicator(s)` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if ((soak.reverseTabnabbingLinks ?? 0) > 0) {
      const n = soak.reverseTabnabbingLinks!;
      const title = `${n} external target="_blank" link(s) missing rel="noopener"`;
      const fix = 'Add `rel="noopener noreferrer"` to every external `<a target="_blank">` link to prevent reverse tabnabbing and opener process sharing.';
      pushUnique(issuesMap, 'soak:tabnabbing', {
        id: issueId('soak:tabnabbing'),
        category: 'security',
        severity: 'warning',
        title,
        description: `Found ${n} cross-origin anchor(s) opening in a new tab without \`noopener\`.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.98,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${n} cross-origin target="_blank" links missing rel="noopener"` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if ((soak.insecureForms ?? 0) > 0) {
      const n = soak.insecureForms!;
      const title = `${n} form(s) submit to plaintext HTTP from an HTTPS page`;
      const fix = 'Upgrade all `<form action="...">` URLs to HTTPS immediately so submitted data is encrypted in transit.';
      pushUnique(issuesMap, 'soak:insecure_form', {
        id: issueId('soak:insecure_form'),
        category: 'security',
        severity: 'critical',
        title,
        description: `Detected ${n} form(s) posting over unencrypted \`http://\` from a secure HTTPS page.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${n} form(s) with http:// action on HTTPS origin` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'critical', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (soak.missingHtmlLang) {
      const title = 'Missing lang attribute on <html> element';
      const fix = 'Add an explicit language attribute such as `<html lang="en">` so screen readers pronounce content accurately.';
      pushUnique(issuesMap, 'soak:html_lang', {
        id: issueId('soak:html_lang'),
        category: 'seo_a11y',
        severity: 'warning',
        title,
        description: 'Document root `<html>` is missing a non-empty `lang` attribute.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'document.documentElement.lang is empty' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (soak.missingViewportMeta) {
      const title = 'Missing responsive <meta name="viewport"> tag';
      const fix = 'Add `<meta name="viewport" content="width=device-width, initial-scale=1">` inside `<head>`.';
      pushUnique(issuesMap, 'soak:vp_meta', {
        id: issueId('soak:vp_meta'),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: 'No `<meta name="viewport">` element was found, causing mobile browsers to zoom out desktop layouts.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'meta[name="viewport"] missing' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    } else if (soak.zoomDisabledMeta) {
      const title = 'Pinch-to-zoom disabled in viewport meta (WCAG 1.4.4)';
      const fix = 'Remove `user-scalable=no` and `maximum-scale=1` from `<meta name="viewport">` so users can zoom freely.';
      pushUnique(issuesMap, 'soak:vp_zoom', {
        id: issueId('soak:vp_zoom'),
        category: 'seo_a11y',
        severity: 'warning',
        title,
        description: 'Viewport meta restricts user scaling/zoom, blocking low-vision accessibility.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'user-scalable=no or maximum-scale=1 detected' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if ((soak.buttonsMissingType ?? 0) > 0) {
      const n = soak.buttonsMissingType!;
      const title = `${n} <button> element(s) inside <form> missing explicit type`;
      const fix = 'Add `type="button"` for non-submit actions or `type="submit"` explicitly so pressing Enter or clicking does not accidentally submit forms.';
      pushUnique(issuesMap, 'soak:btn_type', {
        id: issueId('soak:btn_type'),
        category: 'reliability',
        severity: 'polish',
        title,
        description: `Found ${n} button(s) nested inside \`<form>\` without an explicit \`type\` attribute (defaults to \`submit\`).`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.96,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${n} form <button> without type attribute` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if ((soak.giantInlineSvgs ?? 0) > 0) {
      const n = soak.giantInlineSvgs!;
      const title = `${n} oversized inline <svg> element(s) (>250 shapes)`;
      const fix = 'Move complex illustrations to external compressed `.svg`/`.webp` assets or `<img loading="lazy">` to shrink DOM size and improve hydration/INP.';
      pushUnique(issuesMap, 'soak:giant_svg', {
        id: issueId('soak:giant_svg'),
        category: 'performance',
        severity: 'polish',
        title,
        description: `Detected ${n} inline SVG(s) containing more than 250 vector primitives, inflating DOM weight.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.92,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${n} inline SVG(s) > 250 primitives` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if ((soak.nonLazyBelowFoldImages ?? 0) >= 3) {
      const n = soak.nonLazyBelowFoldImages!;
      const title = `${n} below-the-fold image(s) missing loading="lazy"`;
      const fix = 'Add `loading="lazy"` (and `decoding="async"`) to images positioned well below the initial viewport to speed up first load.';
      pushUnique(issuesMap, 'soak:non_lazy', {
        id: issueId('soak:non_lazy'),
        category: 'performance',
        severity: 'polish',
        title,
        description: `${n} images located >1.5× viewport height below the top lack \`loading="lazy"\`.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.9,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${n} below-fold images missing loading="lazy"` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if ((soak.oversizedStickyHeaderPx ?? 0) > 0) {
      const px = soak.oversizedStickyHeaderPx!;
      const title = `Oversized fixed/sticky header (${px}px tall)`;
      const fix = 'Compact sticky top navigation bars (typically 52–72px tall) so users keep ample vertical reading area.';
      pushUnique(issuesMap, 'soak:sticky_header', {
        id: issueId('soak:sticky_header'),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: `A fixed/sticky header consumes ${px}px (>22% of the viewport height).`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.9,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `sticky/fixed header height=${px}px` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: `${px}px tall sticky header`, suggestedFix: fix }),
      });
    }
    if ((soak.redirectHops ?? 0) >= 3) {
      const hops = soak.redirectHops!;
      const title = `Excessive redirect chain (${hops} hops) on initial load`;
      const fix = 'Point canonical/incoming links directly to the final HTTPS destination URL to eliminate extra network round-trips.';
      pushUnique(issuesMap, 'soak:redirects', {
        id: issueId('soak:redirects'),
        category: 'performance',
        severity: 'warning',
        title,
        description: `Entry navigation followed ${hops} HTTP redirects before reaching ${evidence.finalUrl}.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'network_response', summary: `${hops} redirect hops → ${evidence.finalUrl}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: `${hops} HTTP redirects`, suggestedFix: fix }),
      });
    }
    if ((soak.outlineNoneControls ?? 0) > 0) {
      const n = soak.outlineNoneControls!;
      const title = `${n} interactive control(s) suppress keyboard focus outline`;
      const fix = 'Replace inline `outline: none` with visible `:focus-visible` ring styles so keyboard users can see where focus lands (WCAG 2.4.7).';
      pushUnique(issuesMap, 'soak:focus_outline', {
        id: issueId('soak:focus_outline'),
        category: 'seo_a11y',
        severity: 'warning',
        title,
        description: `Detected ${n} visible control(s) disabling focus outlines inline without a shadow fallback.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.9,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${n} control(s) with inline outline: none` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (soak.blockingOverlayDetected) {
      const title = 'Large fixed/modal overlay obscuring viewport (>28% screen)';
      const fix = 'Keep cookie banners and promotional overlays compact (bottom bar) so primary content remains readable immediately on load.';
      pushUnique(issuesMap, 'soak:blocking_overlay', {
        id: issueId('soak:blocking_overlay'),
        category: 'ui_ux',
        severity: 'polish',
        title,
        description: 'A fixed/sticky consent banner or modal covers over 28% of the initial viewport area.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.85,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'Fixed/modal overlay > 28% viewport area' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
  }

  if ((evidence.blockedEgressUrls?.length ?? 0) > 0) {
    const blockedList = evidence.blockedEgressUrls ?? [];
    const title = `${blockedList.length} blocked private/SSRF subrequest(s) detected`;
    const fix = 'Remove any client references to internal/metadata endpoints (169.254.169.254, loopback, RFC1918) or validate outbound URLs server-side.';
    pushUnique(issuesMap, 'sec:blocked_egress', {
      id: issueId('sec:blocked_egress'),
      category: 'security',
      severity: 'critical',
      title,
      description: `The scanned page attempted restricted subrequests blocked by Probe egress guard: ${blockedList.slice(0, 3).join(', ')}`,
      url: evidence.targetUrl,
      timestamp: now,
      confidence: 1,
      source: 'deterministic',
      evidence: [{ type: 'network_response', summary: blockedList.slice(0, 4).join(', ') }],
      suggestedFix: fix,
      copyFixPrompt: buildCopyFixPrompt({ title, severity: 'critical', url: evidence.targetUrl, evidenceSummary: blockedList[0]!, suggestedFix: fix }),
    });
  }

  // 8. SEO & Accessibility basics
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
    if (evidence.seo.h1Count === 0) {
      const fix = 'Include a single visible <h1> landmark heading describing the page content.';
      pushUnique(issuesMap, 'a11y:h1', {
        id: issueId('a11y:h1'),
        category: 'seo_a11y',
        severity: 'polish',
        title: 'Missing primary <h1> heading',
        description: 'No <h1> element found on the entry page.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 1,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'h1Count=0' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title: 'Missing primary <h1> heading', severity: 'polish', url: evidence.targetUrl, evidenceSummary: 'h1Count=0', suggestedFix: fix }),
      });
    }
    if (evidence.seo.ogImage && !/^https?:\/\//i.test(evidence.seo.ogImage.trim())) {
      const title = 'Social preview og:image uses a relative URL';
      const fix = 'Use a full absolute `https://` URL for `meta[property="og:image"]` so X, LinkedIn, Slack, and Discord unfurl previews reliably.';
      pushUnique(issuesMap, 'seo:og_relative', {
        id: issueId('seo:og_relative'),
        category: 'seo_a11y',
        severity: 'polish',
        title,
        description: `Detected relative og:image path "${evidence.seo.ogImage.slice(0, 80)}".`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.95,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `og:image="${evidence.seo.ogImage.slice(0, 80)}"` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: evidence.seo.ogImage, suggestedFix: fix }),
      });
    }
    if (evidence.seo.imagesMissingAlt > 0) {
      const fix = 'Add meaningful alt attributes to informative images (or alt="" for decorative images).';
      pushUnique(issuesMap, 'a11y:alt', {
        id: issueId('a11y:alt'),
        category: 'seo_a11y',
        severity: 'polish',
        title: `${evidence.seo.imagesMissingAlt} image(s) missing alt text`,
        description: `${evidence.seo.imagesMissingAlt} <img> elements lack alt attributes.`,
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

  // 9. Ultra-Core Visual Depth (Logo verification, Typography scale, WCAG contrast, iOS zoom trap, Image sizing)
  const vd = evidence.visualDepth;
  if (vd) {
    for (const logoIssue of vd.logo.issues) {
      const isBroken = /failed to load/i.test(logoIssue);
      const sev: Severity = isBroken ? 'warning' : 'polish';
      const key = `vd:logo:${logoIssue.slice(0, 64)}`;
      const title = `Brand logo issue: ${logoIssue}`;
      const fix = isBroken
        ? 'Verify the logo asset path returns HTTP 200 and consider an inline crisp SVG logo mark.'
        : 'Use a vector SVG logo or 2x high-DPI raster matching its rendered aspect ratio, sized cleanly between 20px and 48px tall in headers.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'ui_ux',
        severity: sev,
        title,
        description: `${logoIssue}${vd.logo.selector ? ` (${vd.logo.selector})` : ''} — rendered ${vd.logo.width}×${vd.logo.height}px${vd.logo.naturalWidth ? ` (native ${vd.logo.naturalWidth}×${vd.logo.naturalHeight}px)` : ''}.`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.94,
        source: 'deterministic',
        evidence: [
          {
            type: 'dom_metric',
            summary: logoIssue,
            ...(vd.logo.selector ? { selector: vd.logo.selector } : {}),
          },
        ],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({
          title,
          severity: sev,
          url: evidence.targetUrl,
          viewport: '1440×900',
          evidenceSummary: `${vd.logo.width}×${vd.logo.height}px${vd.logo.naturalWidth ? ` (native ${vd.logo.naturalWidth}×${vd.logo.naturalHeight}px)` : ''}`,
          suggestedFix: fix,
        }),
      });
    }

    const ty = vd.typography;
    if (ty.hierarchyInverted) {
      const title = 'Inverted heading hierarchy detected';
      const fix = 'Ensure semantic visual hierarchy flows clearly: H1 > H2 > body text (e.g. 28–48px H1, 20–24px H2, 14–16px body).';
      pushUnique(issuesMap, 'vd:ty:hierarchy', {
        id: issueId('vd:ty:hierarchy'),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: `Measured sizes break top-down hierarchy (H1=${ty.h1SizePx ?? 'n/a'}px, H2=${ty.h2SizePx ?? 'n/a'}px, Body=${ty.bodySizePx ?? 'n/a'}px).`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.92,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `H1=${ty.h1SizePx ?? 'none'}px, H2=${ty.h2SizePx ?? 'none'}px, Body=${ty.bodySizePx ?? 'none'}px` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: `H1=${ty.h1SizePx}px / H2=${ty.h2SizePx}px / Body=${ty.bodySizePx}px`, suggestedFix: fix }),
      });
    }
    if (ty.tinyTextCount >= 3) {
      const title = `${ty.tinyTextCount} text element(s) below 10.5px readability floor`;
      const fix = 'Raise captions, badges, and metadata labels to at least 11–12px for crisp cross-display legibility.';
      pushUnique(issuesMap, 'vd:ty:tiny', {
        id: issueId('vd:ty:tiny'),
        category: 'ui_ux',
        severity: ty.tinyTextCount >= 10 ? 'warning' : 'polish',
        title,
        description: `Smallest readable element measured ${ty.minTextSizePx}px; ${ty.tinyTextCount} element(s) rendered smaller than 10.5px.`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.95,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `minTextSizePx=${ty.minTextSizePx}, tinyTextCount=${ty.tinyTextCount}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: ty.tinyTextCount >= 10 ? 'warning' : 'polish', url: evidence.targetUrl, evidenceSummary: `min=${ty.minTextSizePx}px, count=${ty.tinyTextCount}`, suggestedFix: fix }),
      });
    }
    if (ty.fontFamilyCount >= 5) {
      const title = `Fragmented typography (${ty.fontFamilyCount} font families loaded)`;
      const fix = 'Consolidate UI typography down to 1 primary sans family + 1 monospace family to sharpen brand identity and reduce webfont transfer.';
      pushUnique(issuesMap, 'vd:ty:fonts', {
        id: issueId('vd:ty:fonts'),
        category: 'ui_ux',
        severity: 'polish',
        title,
        description: `Detected fonts: ${ty.fontFamilies.join(', ')}.`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.9,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${ty.fontFamilyCount} families: ${ty.fontFamilies.join(', ')}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: ty.fontFamilies.join(', '), suggestedFix: fix }),
      });
    }
    if (ty.crampedLineHeightCount > 0) {
      const title = `${ty.crampedLineHeightCount} paragraph(s) with cramped line-height (<1.18)`;
      const fix = 'Set body paragraph line-height between 1.45 and 1.65 (`leading-relaxed`) to improve scanning comfort.';
      pushUnique(issuesMap, 'vd:ty:lh', {
        id: issueId('vd:ty:lh'),
        category: 'ui_ux',
        severity: 'polish',
        title,
        description: `${ty.crampedLineHeightCount} multi-word paragraph(s) use a line-height ratio under 1.18.`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.9,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `crampedLineHeightCount=${ty.crampedLineHeightCount}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (ty.overlongLineCount >= 2) {
      const title = `${ty.overlongLineCount} paragraph(s) exceed comfortable reading width`;
      const fix = 'Constrain long-form paragraphs to `max-w-prose` (~60–75 characters per line) for effortless reading.';
      pushUnique(issuesMap, 'vd:ty:measure', {
        id: issueId('vd:ty:measure'),
        category: 'ui_ux',
        severity: 'polish',
        title,
        description: `${ty.overlongLineCount} body paragraph(s) span wider than ~62× font-size on desktop.`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.85,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `overlongLineCount=${ty.overlongLineCount}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (ty.lowContrastCount > 0) {
      const sev: Severity = ty.lowContrastCount >= 6 ? 'warning' : 'polish';
      const title = `${ty.lowContrastCount} low-contrast text element(s) below WCAG AA`;
      const sampleText = ty.lowContrastSamples.length > 0 ? ` Samples: ${ty.lowContrastSamples.join('; ')}.` : '';
      const fix = 'Darken light-mode muted text (or lighten dark-mode text) until normal copy hits >=4.5:1 contrast and large text hits >=3.0:1.';
      pushUnique(issuesMap, 'vd:ty:contrast', {
        id: issueId('vd:ty:contrast'),
        category: 'seo_a11y',
        severity: sev,
        title,
        description: `Relative luminance contrast check found ${ty.lowContrastCount} element(s) under WCAG AA.${sampleText}`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.88,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: ty.lowContrastSamples.join(' | ') || `${ty.lowContrastCount} low-contrast nodes` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: sev, url: evidence.targetUrl, evidenceSummary: ty.lowContrastSamples.join('; ') || title, suggestedFix: fix }),
      });
    }
    if (ty.mobileSmallInputs > 0) {
      const title = `${ty.mobileSmallInputs} mobile input(s) under 16px (iOS auto-zoom trap)`;
      const fix = 'Set `text-base` (16px) on `<input>`, `<select>`, and `<textarea>` on mobile viewports so Safari/iOS does not unexpectedly zoom on focus.';
      pushUnique(issuesMap, 'vd:ty:ios_zoom', {
        id: issueId('vd:ty:ios_zoom'),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: `${ty.mobileSmallInputs} visible form control(s) render smaller than 16px at 390×844 mobile width.`,
        url: evidence.targetUrl,
        viewport: 'mobile',
        timestamp: now,
        confidence: 0.96,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `mobileSmallInputs=${ty.mobileSmallInputs}` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, viewport: '390×844', evidenceSummary: `${ty.mobileSmallInputs} input(s) < 16px`, suggestedFix: fix }),
      });
    }

    for (const imgIssue of vd.imageIssues.slice(0, 6)) {
      const sev: Severity = imgIssue.kind === 'distorted' ? 'warning' : 'polish';
      const label =
        imgIssue.kind === 'distorted'
          ? 'Distorted image aspect ratio'
          : imgIssue.kind === 'blurry'
            ? 'Blurry upscaled image'
            : 'Oversized raster image';
      const key = `vd:img:${imgIssue.kind}:${imgIssue.src.slice(0, 64)}`;
      const fix =
        imgIssue.kind === 'distorted'
          ? 'Add `object-cover` or `object-contain` and match container aspect ratio to the natural image dimensions.'
          : imgIssue.kind === 'blurry'
            ? 'Serve a higher-resolution source (at least 1x–2x rendered display width) or use an SVG for graphics.'
            : 'Resize/compress the source image or supply responsive `srcset` sizes to cut wasted bytes.';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: imgIssue.kind === 'oversized' ? 'performance' : 'ui_ux',
        severity: sev,
        title: `${label}: ${safePathname(imgIssue.src)}`,
        description: `${imgIssue.detail} (${imgIssue.src})`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.92,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: imgIssue.detail, requestUrl: imgIssue.src }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title: `${label}: ${safePathname(imgIssue.src)}`, severity: sev, url: evidence.targetUrl, evidenceSummary: imgIssue.detail, suggestedFix: fix }),
      });
    }
  }

  // 10. Vibe-Coder Hidden Mistakes & Hardcore UI Findings
  const vibe = evidence.vibeAudit;
  if (vibe) {
    for (const hit of vibe.leakedPlaceholders.slice(0, 6)) {
      const key = `vibe:placeholder:${hit.token}`;
      const title = `Hidden/leaked "${hit.token}" text visible on live page`;
      const fix = 'Replace placeholder/debug strings with real copy and guard nullable template expressions (`value ?? "—"`).';
      pushUnique(issuesMap, key, {
        id: issueId(key),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: `Found "${hit.token}" in live rendered text: "...${hit.excerpt}..."`,
        url: evidence.targetUrl,
        viewport: 'desktop',
        timestamp: now,
        confidence: 0.94,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: hit.excerpt }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: hit.excerpt, suggestedFix: fix }),
      });
    }
    if (vibe.emptyHashLinks > 0) {
      const title = `${vibe.emptyHashLinks} dead <a href="#"> or empty link(s)`;
      const fix = 'Replace stub `<a href="#">` tags with native `<button type="button">` for actions or real `<Link href="/route">` paths for navigation.';
      pushUnique(issuesMap, 'vibe:hash_links', {
        id: issueId('vibe:hash_links'),
        category: 'reliability',
        severity: 'polish',
        title,
        description: `Detected ${vibe.emptyHashLinks} visible anchor element(s) pointing to "#", "", or javascript:void(0).`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.96,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${vibe.emptyHashLinks} dead hash/empty links` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (vibe.missingFavicon) {
      const title = 'Missing favicon / app icon declaration';
      const fix = 'Add `<link rel="icon" href="/favicon.ico">` (or App Router `icon.svg`/`apple-icon.png`) so browser tabs and bookmarks look finished.';
      pushUnique(issuesMap, 'vibe:favicon', {
        id: issueId('vibe:favicon'),
        category: 'ui_ux',
        severity: 'polish',
        title,
        description: 'No `<link rel="icon">`, `shortcut icon`, or `apple-touch-icon` was declared in `<head>`.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.95,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: 'No favicon link tag found' }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (vibe.missingAuthAutocomplete > 0) {
      const title = `${vibe.missingAuthAutocomplete} auth/email input(s) missing autocomplete`;
      const fix = 'Add `autoComplete="email"`, `"current-password"`, or `"new-password"` for password managers and smoother sign-in UX.';
      pushUnique(issuesMap, 'vibe:auth_ac', {
        id: issueId('vibe:auth_ac'),
        category: 'ui_ux',
        severity: 'polish',
        title,
        description: `Found ${vibe.missingAuthAutocomplete} visible email/password field(s) lacking an \`autocomplete\` attribute.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.94,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: title }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (vibe.nestedScrollTraps > 0) {
      const title = `${vibe.nestedScrollTraps} nested horizontal scroll trap(s) detected`;
      const fix = 'Allow content to wrap cleanly or use responsive grid/stack layouts on smaller screens instead of hiding overflow inside nested scroll boxes.';
      pushUnique(issuesMap, 'vibe:nested_scroll', {
        id: issueId('vibe:nested_scroll'),
        category: 'ui_ux',
        severity: 'warning',
        title,
        description: `Found ${vibe.nestedScrollTraps} visible container(s) silently overflowing horizontally inside ` + '`overflow-x: auto/scroll`.',
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.88,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: `${vibe.nestedScrollTraps} nested horizontal scroll traps` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (vibe.nonSemanticClickDivs >= 2) {
      const title = `${vibe.nonSemanticClickDivs} clickable <div>/<span> element(s) missing button semantics`;
      const fix = 'Replace clickable `<div>`/`<span>` wrappers with native `<button type="button">` for free keyboard navigation and accessibility.';
      pushUnique(issuesMap, 'vibe:nonsemantic_btn', {
        id: issueId('vibe:nonsemantic_btn'),
        category: 'seo_a11y',
        severity: 'warning',
        title,
        description: `Found ${vibe.nonSemanticClickDivs} elements styled with \`cursor: pointer\` lacking native \`<button>\`/\`<a>\` or ARIA role.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.85,
        source: 'deterministic',
        evidence: [{ type: 'dom_metric', summary: title }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'warning', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
      });
    }
    if (vibe.consoleLogNoiseCount >= 5) {
      const title = `${vibe.consoleLogNoiseCount} console.log debug message(s) left in production`;
      const fix = 'Remove stray `console.log`/`console.debug` calls or guard them behind `NODE_ENV === "development"`.';
      pushUnique(issuesMap, 'vibe:console_noise', {
        id: issueId('vibe:console_noise'),
        category: 'reliability',
        severity: 'polish',
        title,
        description: `Page emitted ${vibe.consoleLogNoiseCount} verbose console.log/debug messages during live load.`,
        url: evidence.targetUrl,
        timestamp: now,
        confidence: 0.9,
        source: 'deterministic',
        evidence: [{ type: 'console_error', summary: `${vibe.consoleLogNoiseCount} console.log/debug calls` }],
        suggestedFix: fix,
        copyFixPrompt: buildCopyFixPrompt({ title, severity: 'polish', url: evidence.targetUrl, evidenceSummary: title, suggestedFix: fix }),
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
            : cat === 'security'
              ? !evidence.securitySkipped
              : true;

    if (!tested) {
      return {
        category: cat,
        score: null,
        weight: SCORING_WEIGHTS[cat],
        status: 'not_tested',
        notes:
          cat === 'security' && evidence.securitySkipped
            ? 'Security checks paused for this run.'
            : 'Required measurements were not available for this run.',
      };
    }

    const catIssues = issues.filter((i) => i.category === cat);
    let score = 100;
    let heavyPolishPenalty = 0;
    for (const i of catIssues) {
      if (cat === 'performance' && i.severity === 'polish' && /^Heavy /.test(i.title)) {
        if (heavyPolishPenalty >= 15) continue;
        heavyPolishPenalty += 3;
      }
      score -= i.severity === 'critical' ? 25 : i.severity === 'warning' ? 10 : 3;
    }
    return {
      category: cat,
      score: Math.max(0, Math.min(100, score)),
      weight: SCORING_WEIGHTS[cat],
      status: 'measured',
    };
  });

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
    summary: [
      evidence.siteIntelligence ? `[${evidence.siteIntelligence.label}]` : '',
      `Audited ${evidence.pagesVisited?.length ?? 1} page(s), ran ${evidence.actionsExecuted.length} bot interaction(s), found ${issues.length} deduplicated issue(s).`,
      evidence.siteIntelligence?.searchTriggered
        ? `Playbook searched "${evidence.siteIntelligence.searchQuery}" (${evidence.siteIntelligence.searchResultCount ?? 0} result items).`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    ...(evidence.deepSoakMetrics ? { deepSoakMetrics: evidence.deepSoakMetrics } : {}),
    ...(evidence.siteIntelligence ? { siteIntelligence: evidence.siteIntelligence } : {}),
    ...(evidence.visualDepth ? { visualDepth: evidence.visualDepth } : {}),
    ...(evidence.vibeAudit ? { vibeAudit: evidence.vibeAudit } : {}),
  };
}

function safePathname(rawUrl: string): string {
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return rawUrl.slice(0, 48);
  }
}

export interface ReportComparison {
  beforeRunId: string;
  afterRunId: string;
  overallBefore: number | null;
  overallAfter: number | null;
  overallDelta: number | null;
  categoryDeltas: Array<{
    category: Category;
    before: number | null;
    after: number | null;
    delta: number | null;
  }>;
  resolvedIssues: Issue[];
  regressedIssues: Issue[];
  persistingCount: number;
}

function issueFingerprint(issue: Issue): string {
  return `${issue.category}:${issue.title.toLowerCase().trim()}`;
}

export function compareAuditReports(before: AuditReport, after: AuditReport): ReportComparison {
  const beforeMap = new Map(before.issues.map((i) => [issueFingerprint(i), i]));
  const afterMap = new Map(after.issues.map((i) => [issueFingerprint(i), i]));

  const resolvedIssues: Issue[] = [];
  for (const [k, iss] of beforeMap.entries()) {
    if (!afterMap.has(k)) resolvedIssues.push(iss);
  }

  const regressedIssues: Issue[] = [];
  let persistingCount = 0;
  for (const [k, iss] of afterMap.entries()) {
    if (!beforeMap.has(k)) regressedIssues.push(iss);
    else persistingCount++;
  }

  const categoryDeltas = (Object.keys(SCORING_WEIGHTS) as Category[]).map((cat) => {
    const b = before.categoryScores.find((c) => c.category === cat)?.score ?? null;
    const a = after.categoryScores.find((c) => c.category === cat)?.score ?? null;
    return {
      category: cat,
      before: b,
      after: a,
      delta: b !== null && a !== null ? a - b : null,
    };
  });

  return {
    beforeRunId: before.runId,
    afterRunId: after.runId,
    overallBefore: before.overallScore,
    overallAfter: after.overallScore,
    overallDelta:
      before.overallScore !== null && after.overallScore !== null
        ? after.overallScore - before.overallScore
        : null,
    categoryDeltas,
    resolvedIssues,
    regressedIssues,
    persistingCount,
  };
}

export function estimateAuditCostUsd(params: {
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  screenshotsCount?: number;
}): number {
  const computeCost = (Math.max(0, params.durationMs ?? 0) / 1000) * 0.000018;
  const inputCost = Math.max(0, params.inputTokens ?? 0) * 0.00000015;
  const outputCost = Math.max(0, params.outputTokens ?? 0) * 0.0000006;
  const storageCost = Math.max(0, params.screenshotsCount ?? 0) * 0.000002;
  return Number((computeCost + inputCost + outputCost + storageCost).toFixed(6));
}
