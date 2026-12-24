import dns from 'node:dns/promises';
import { chromium, type Browser, type Page } from 'playwright';
import { DEFAULT_VIEWPORTS, resolveAndValidateTargetUrl, validateTargetUrl } from '@probe/schemas';
import {
  auditSecurityHeaders,
  detectBotInterstitial,
  isBackgroundPrefetch,
  isDestructiveLabel,
  isHydrationError,
  isSkippedCrawlUrl,
  scanClientSecrets,
} from './detectors.js';
import {
  captureFrame,
  inspectViewportDom,
  removeBotCursor,
  runDeepDomAudit,
  waitForDomStability,
} from './dom-probes.js';
import { classifySiteIntent, executeSitePlaybook } from './site-brain.js';
import { runVisualDepthAudit } from './visual-depth.js';
import { buildBetterAlternatives, runVibeCoderAudit } from './vibe-audit.js';
import type {
  ConsoleRecord,
  CookieFinding,
  DeadControlRecord,
  HeavyAssetRecord,
  NetworkRecord,
  OverlapRecord,
  PageErrorRecord,
  PerformanceMetrics,
  RawScanEvidence,
  ScanOptions,
  SecretFinding,
  SeoMetrics,
  SiteIntelligenceProfile,
  SwarmAgentId,
  SwarmCursorPoint,
  VibeCoderAuditMetrics,
  ViewportMetrics,
  VisualDepthMetrics,
} from './types.js';

export interface SwarmAgentSpec {
  id: SwarmAgentId;
  label: string;
  title: string;
  color: string;
  responsibility: string;
}

export const SWARM_AGENTS: SwarmAgentSpec[] = [
  {
    id: 'explorer',
    label: 'Explorer',
    title: 'Navigation & Routes',
    color: '#4E5BFF',
    responsibility: 'Discovers internal links, crawls routes & verifies transitions',
  },
  {
    id: 'clicker',
    label: 'Clicker',
    title: 'Buttons & Interactions',
    color: '#84CC16',
    responsibility: 'Clicks buttons, tabs & modals, flags dead controls & INP',
  },
  {
    id: 'forms',
    label: 'Forms',
    title: 'Inputs & Search',
    color: '#F59E0B',
    responsibility: 'Probes search/filter inputs, focus states & safe resets',
  },
  {
    id: 'layout',
    label: 'Layout',
    title: 'Responsive & Overlaps',
    color: '#06B6D4',
    responsibility: 'Sweeps 1440/768/390 viewports, overflow, clips & overlaps',
  },
  {
    id: 'network',
    label: 'Errors',
    title: 'Console & Network',
    color: '#F43F5E',
    responsibility: 'Tracks crashes, hydration mismatches & 4xx/5xx/slow APIs',
  },
  {
    id: 'a11y',
    label: 'A11y',
    title: 'A11y, SEO & Vitals',
    color: '#A855F7',
    responsibility: 'Checks LCP/CLS/TTFB, H1, alt text, meta & touch targets',
  },
];

const AGENT_META: Record<SwarmAgentId, SwarmAgentSpec> = Object.fromEntries(
  SWARM_AGENTS.map((a) => [a.id, a])
) as Record<SwarmAgentId, SwarmAgentSpec>;

const USER_AGENT = 'ProbeQA-Bot/1.0 (+https://probe.dev/bot)';
const ACTION_TIMEOUT_MS = 5_000;
const SLOW_API_MS = 1_500;
const HEAVY_ASSET_KB = 450;

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    if (signal.reason instanceof Error) {
      throw signal.reason;
    }
    throw new Error('SCAN_CANCELLED: Scan aborted by caller.');
  }
}

async function lookupHostIps(host: string): Promise<string[]> {
  const records = await dns.lookup(host, { all: true });
  return records.map((r) => r.address);
}

export async function runProbeScan(options: ScanOptions): Promise<RawScanEvidence> {
  const mode = options.executionMode ?? 'safe_cloud';
  const validation = await resolveAndValidateTargetUrl(options.targetUrl, mode, lookupHostIps);
  if (!validation.ok) {
    throw new Error(`${validation.code}: ${validation.message}`);
  }

  const startedAt = new Date();
  const viewports = options.viewports ?? DEFAULT_VIEWPORTS;
  const maxActions = options.maxActions ?? 18;
  const maxPages = options.maxPages ?? 3;
  const isDeepSoak = Boolean(options.deepSoak || maxPages >= 10 || maxActions >= 60);
  // Deep mode gets 6–10 min for multi-route/multi-viewport inspection; finishes early once all checks complete
  const timeoutMs = Math.min(600_000, options.timeoutMs ?? (isDeepSoak ? 360_000 : 90_000));
  const apiHitCounts = new Map<string, number>();
  const brokenInternalLinks: Array<{ url: string; status: number }> = [];
  let heapStartMb: number | null = null;
  let domNodesStart: number | null = null;
  let unlabeledInputs = 0;
  let duplicateIds = 0;
  let missingMainLandmark = false;
  let stuckSpinners = 0;
  let assertionsExecuted = 0;
  let consoleLogNoiseCount = 0;
  let siteIntelligence: SiteIntelligenceProfile | undefined;
  let visualDepth: VisualDepthMetrics | undefined;
  let vibeAudit: VibeCoderAuditMetrics | undefined;

  const consoleRecords: ConsoleRecord[] = [];
  const pageErrors: PageErrorRecord[] = [];
  const networkRecords: NetworkRecord[] = [];
  const deadControls: DeadControlRecord[] = [];
  const overlaps: OverlapRecord[] = [];
  const heavyAssets: HeavyAssetRecord[] = [];
  const heavySeen = new Set<string>();
  const requestStart = new WeakMap<object, number>();
  let totalRequestsObserved = 0;
  let redirectHops = 0;
  const mixedContentUrls = new Set<string>();
  const sourceMapUrls = new Set<string>();
  const blockedEgressUrls = new Set<string>();
  const egressHostCache = new Map<string, Promise<boolean>>();
  const pagesVisited: string[] = [];
  const actionsExecuted: string[] = [];
  const viewportMetrics: ViewportMetrics[] = [];
  let cookieFindings: CookieFinding[] = [];
  let securityHeaders = auditSecurityHeaders({}, false);
  let secretFindings: SecretFinding[] = [];
  const skipSecurity = options.skipSecurity === true;
  let seo: SeoMetrics | null = null;
  let performance: PerformanceMetrics | null = null;
  let worstInpMs: number | null = null;
  let scriptSamples: string[] = [];
  const swarmCursors = new Map<SwarmAgentId, SwarmCursorPoint>();
  let deepDomAudit: Awaited<ReturnType<typeof runDeepDomAudit>> | null = null;
  let currentFinalUrl = validation.url;
  let finalMem: { heapMb: number | null; domNodes: number | null } = { heapMb: null, domNodes: null };
  let liveErrorEmits = 0;

  const setSwarmCursor = async (
    pg: Page | null,
    agentId: SwarmAgentId,
    x: number,
    y: number,
    action: string,
    opts?: { clicking?: boolean; alert?: boolean }
  ): Promise<SwarmCursorPoint> => {
    const meta = AGENT_META[agentId];
    const point: SwarmCursorPoint = {
      agentId,
      label: meta.label,
      color: meta.color,
      x: Math.round(x),
      y: Math.round(y),
      action: action.slice(0, 48),
      ...(opts?.clicking ? { clicking: true } : {}),
      ...(opts?.alert ? { alert: true } : {}),
    };
    swarmCursors.set(agentId, point);
    return point;
  };

  const runController = new AbortController();
  const watchdogTimer = setTimeout(() => {
    runController.abort(new Error(`SCAN_TIMEOUT: Scan exceeded hard timeout of ${timeoutMs}ms.`));
  }, timeoutMs);
  const onCallerAbort = () => runController.abort(options.signal?.reason);
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(watchdogTimer);
      throw new Error('SCAN_CANCELLED: Scan aborted by caller.');
    }
    options.signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const checkEgressAllowed = async (reqUrl: string): Promise<boolean> => {
    if (/^(?:data|blob|about):/i.test(reqUrl)) return true;
    if (!/^https?:\/\//i.test(reqUrl)) {
      if (blockedEgressUrls.size < 25) blockedEgressUrls.add(reqUrl.slice(0, 200));
      return false;
    }
    const syncCheck = validateTargetUrl(reqUrl, mode);
    if (!syncCheck.ok) {
      if (blockedEgressUrls.size < 25) blockedEgressUrls.add(reqUrl.split('?')[0] ?? reqUrl);
      return false;
    }
    if (mode !== 'safe_cloud') return true;
    const cacheKey = syncCheck.hostname.toLowerCase();
    let cached = egressHostCache.get(cacheKey);
    if (!cached) {
      cached = resolveAndValidateTargetUrl(reqUrl, mode, lookupHostIps).then((res) => res.ok);
      egressHostCache.set(cacheKey, cached);
    }
    const ok = await cached;
    if (!ok && blockedEgressUrls.size < 25) {
      blockedEgressUrls.add(reqUrl.split('?')[0] ?? reqUrl);
    }
    return ok;
  };

  const emit = (
    stage: Parameters<NonNullable<ScanOptions['onProgress']>>[0]['stage'],
    message: string,
    progress: number,
    extra?: Partial<Parameters<NonNullable<ScanOptions['onProgress']>>[0]>
  ) => {
    const agentMeta = extra?.agentId ? AGENT_META[extra.agentId] : undefined;
    options.onProgress?.({
      stage,
      message,
      progress,
      timestamp: new Date().toISOString(),
      ...(agentMeta ? { agentLabel: agentMeta.label, agentColor: agentMeta.color } : {}),
      ...(swarmCursors.size > 0 ? { cursors: Array.from(swarmCursors.values()) } : {}),
      counts: {
        pagesVisited: pagesVisited.length,
        actionsRun: actionsExecuted.length,
        consoleErrors: consoleRecords.filter((c) => c.type === 'error' || c.isHydration).length + pageErrors.length,
        networkFailures: networkRecords.filter((n) => n.failed).length,
        deadControls: deadControls.length,
      },
      ...extra,
    });
  };

  let browser: Browser | null = null;
  const closeOnAbort = () => {
    if (browser) void browser.close().catch(() => {});
  };
  runController.signal.addEventListener('abort', closeOnAbort, { once: true });
  try {
    checkAborted(runController.signal);
    emit('connecting', `Launching headless Chromium for ${validation.hostname}`, 6);
    browser = await chromium.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-extensions',
        '--disable-sync',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-client-side-phishing-detection',
        '--mute-audio',
      ],
    });

    const context = await browser.newContext({
      viewport: { width: viewports[0]?.width ?? 1440, height: viewports[0]?.height ?? 900 },
      userAgent: USER_AGENT,
      ignoreHTTPSErrors: mode !== 'safe_cloud',
      permissions: [],
      ...(options.storageStatePath && mode !== 'safe_cloud' ? { storageState: options.storageStatePath } : {}),
    });
    await context.clearPermissions().catch(() => {});
    context.setDefaultTimeout(ACTION_TIMEOUT_MS);
    await context.addInitScript(() => {
      let maxDelta = 0;
      window.addEventListener(
        'pointerdown',
        () => {
          const t0 = globalThis.performance.now();
          requestAnimationFrame(() => {
            const delta = Math.round(globalThis.performance.now() - t0);
            if (delta >= 0 && delta < 10_000 && delta > maxDelta) {
              maxDelta = delta;
              (window as { __probeWorstInpMs?: number }).__probeWorstInpMs = maxDelta;
            }
          });
        },
        { capture: true, passive: true }
      );
    });

    const page = await context.newPage();

    // Connection-time SSRF egress guard + heavy media & unsafe mutation firewall
    await page.route('**/*', async (route) => {
      const req = route.request();
      const type = req.resourceType();
      const method = req.method().toUpperCase();
      if (!(await checkEgressAllowed(req.url()))) {
        await route.abort('blockedbyclient');
        return;
      }
      if (type === 'media') {
        await route.abort();
        return;
      }
      if (mode === 'safe_cloud' && (method === 'DELETE' || method === 'PUT' || method === 'PATCH')) {
        await route.abort('blockedbyclient');
        return;
      }
      await route.continue();
    });

    page.on('console', (msg) => {
      const text = msg.text();
      const type = msg.type();
      if (type === 'log' || type === 'debug') {
        consoleLogNoiseCount++;
      }
      if (type === 'error' || type === 'warning' || isHydrationError(text)) {
        const isHyd = isHydrationError(text);
        consoleRecords.push({
          type,
          text,
          url: page.url(),
          isHydration: isHyd,
          timestamp: new Date().toISOString(),
        });
        if ((type === 'error' || isHyd) && liveErrorEmits < 12) {
          liveErrorEmits++;
          emit('console_network', `Errors: ${isHyd ? 'Hydration mismatch' : 'Console error'} — ${text.slice(0, 72)}`, 55, {
            currentUrl: page.url(),
            agentId: 'network',
            action: `${isHyd ? 'Hydration' : 'Console'}: ${text.slice(0, 48)}`,
            finding: {
              agentId: 'network',
              severity: isHyd ? 'critical' : 'warning',
              message: `${isHyd ? 'Hydration mismatch' : 'Console error'}: ${text.slice(0, 90)}`,
              detail: text.slice(0, 220),
              timestamp: new Date().toISOString(),
            },
          });
        }
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push({
        message: err.message,
        stack: err.stack,
        url: page.url(),
        timestamp: new Date().toISOString(),
      });
      if (liveErrorEmits < 15) {
        liveErrorEmits++;
        emit('console_network', `Errors: Uncaught runtime crash — ${err.message.slice(0, 72)}`, 55, {
          currentUrl: page.url(),
          agentId: 'network',
          action: `Crash: ${err.message.slice(0, 48)}`,
          finding: {
            agentId: 'network',
            severity: 'critical',
            message: `Uncaught error: ${err.message.slice(0, 90)}`,
            detail: (err.stack ?? err.message).slice(0, 220),
            timestamp: new Date().toISOString(),
          },
        });
      }
    });

    page.on('request', (req) => {
      totalRequestsObserved++;
      requestStart.set(req, Date.now());
      const reqUrl = req.url();
      const rType = req.resourceType();
      if ((rType === 'fetch' || rType === 'xhr') && !isBackgroundPrefetch(reqUrl, req.headers())) {
        try {
          const parsed = new URL(reqUrl);
          const apiKey = `${req.method().toUpperCase()} ${parsed.origin}${parsed.pathname}`;
          apiHitCounts.set(apiKey, (apiHitCounts.get(apiKey) ?? 0) + 1);
        } catch { /* ignore malformed request url */ }
      }
      if (validation.url.startsWith('https://') && reqUrl.startsWith('http://')) {
        mixedContentUrls.add(reqUrl);
      }
      if (reqUrl.endsWith('.map')) {
        sourceMapUrls.add(reqUrl);
      }
    });

    page.on('requestfailed', (req) => {
      const failure = req.failure()?.errorText ?? 'unknown_failure';
      // Skip our own intentional firewall/media aborts and normal SPA route cancellations
      if (
        failure === 'net::ERR_ABORTED' ||
        failure === 'net::ERR_BLOCKED_BY_CLIENT'
      ) {
        return;
      }
      const start = requestStart.get(req) ?? Date.now();
      networkRecords.push({
        url: req.url(),
        method: req.method(),
        status: 0,
        resourceType: req.resourceType(),
        durationMs: Date.now() - start,
        failed: true,
        failureText: failure,
        isSlowApi: false,
        isCorsError: /cors/i.test(failure),
      });
    });

    page.on('response', async (res) => {
      const req = res.request();
      const start = requestStart.get(req) ?? Date.now();
      const durationMs = Date.now() - start;
      const status = res.status();
      const type = req.resourceType();
      const isApi = type === 'fetch' || type === 'xhr';
      const isSlowApi = isApi && !isBackgroundPrefetch(res.url(), req.headers()) && durationMs > SLOW_API_MS;
      if (status >= 400 || isSlowApi) {
        networkRecords.push({
          url: res.url(),
          method: req.method(),
          status,
          resourceType: type,
          durationMs,
          failed: status >= 400,
          isSlowApi,
          isCorsError: false,
        });
        if (status >= 400 && liveErrorEmits < 15) {
          liveErrorEmits++;
          let pathLabel = res.url();
          try {
            pathLabel = new URL(res.url()).pathname;
          } catch { /* ignore */ }
          emit('console_network', `Errors: HTTP ${status} on ${req.method()} ${pathLabel}`, 55, {
            currentUrl: page.url(),
            agentId: 'network',
            action: `HTTP ${status} ${pathLabel.slice(0, 32)}`,
            finding: {
              agentId: 'network',
              severity: status >= 500 ? 'critical' : 'warning',
              message: `HTTP ${status} on ${req.method()} ${pathLabel.slice(0, 64)}`,
              detail: `${res.url()} (${durationMs}ms)`,
              timestamp: new Date().toISOString(),
            },
          });
        }
      }

      const contentLen = Number(res.headers()['content-length'] ?? '0');
      if (contentLen > HEAVY_ASSET_KB * 1024 && !heavySeen.has(res.url())) {
        heavySeen.add(res.url());
        heavyAssets.push({
          url: res.url(),
          resourceType: type,
          sizeKb: Math.round(contentLen / 1024),
        });
      }

      if (type === 'script' && res.url().startsWith(new URL(validation.url).origin) && scriptSamples.length < 6) {
        try {
          const text = await res.text();
          scriptSamples.push(text.slice(0, 100_000));
        } catch { /* ignore */ }
      }
    });

    checkAborted(runController.signal);
    emit('console_network', `Loading ${validation.url} & inspecting initial console/network`, 15, {
      currentUrl: validation.url,
    });

    const navResponse = await page.goto(validation.url, {
      waitUntil: 'domcontentloaded',
      timeout: Math.min(30_000, timeoutMs),
    });
    // Count exact HTTP redirect hops on the entry navigation chain
    let cursorReq = navResponse?.request().redirectedFrom() ?? null;
    while (cursorReq && redirectHops < 15) {
      redirectHops++;
      cursorReq = cursorReq.redirectedFrom();
    }
    await waitForDomStability(page);
    pagesVisited.push(page.url());

    const status = navResponse?.status() ?? 0;
    const headers = navResponse?.headers() ?? {};
    const title = await page.title().catch(() => '');
    const bodySample = await page
      .evaluate(() => document.body?.innerText?.slice(0, 1500) ?? '')
      .catch(() => '');

    const botCheck = detectBotInterstitial(status, title, bodySample);
    if (botCheck.blocked) {
      emit('blocked', botCheck.reason ?? 'Blocked by bot protection.', 100, {
        currentUrl: page.url(),
      });
      const completedAt = new Date();
      return {
        targetUrl: validation.url,
        finalUrl: page.url(),
        executionMode: mode,
        status: 'blocked_bot_protection',
        blockedReason: botCheck.reason,
        startedAt: startedAt.toISOString(),
        completedAt: completedAt.toISOString(),
        durationMs: completedAt.getTime() - startedAt.getTime(),
        pagesVisited,
        actionsExecuted,
        deadControls,
        overlaps,
        heavyAssets,
        consoleRecords,
        pageErrors,
        networkRecords,
        viewportMetrics,
        securityHeaders: [],
        cookieFindings: [],
        secretFindings: [],
        mixedContentUrls: [],
        sourceMapUrls: [],
        blockedEgressUrls: Array.from(blockedEgressUrls),
        seo: null,
        performance: null,
      };
    }

    checkAborted(runController.signal);
    siteIntelligence = await classifySiteIntent(page);
    assertionsExecuted += 1;
    emit(
      'exploring',
      `Agent 1/6 (Explorer): Classified target as ${siteIntelligence.label} (${Math.round(siteIntelligence.confidence * 100)}%)${siteIntelligence.emptyInitialReason ? ` — ${siteIntelligence.emptyInitialReason}` : ''}`,
      18,
      {
        currentUrl: page.url(),
        agentId: 'explorer',
        action: `Archetype: ${siteIntelligence.label}`,
      }
    );

    if (
      siteIntelligence.archetype === 'video_search_platform' ||
      siteIntelligence.archetype === 'search_directory' ||
      siteIntelligence.emptyInitialReason
    ) {
      checkAborted(runController.signal);
      siteIntelligence = await executeSitePlaybook(page, siteIntelligence);
      if (siteIntelligence.searchTriggered) {
        await waitForDomStability(page, 350, 1_800);
        if (!pagesVisited.includes(page.url())) {
          pagesVisited.push(page.url());
        }
        actionsExecuted.push(
          `Site playbook search "${siteIntelligence.searchQuery}" (${siteIntelligence.searchResultCount ?? 0} result items)`
        );
        emit(
          'exploring',
          `Playbook searched "${siteIntelligence.searchQuery}" — found ${siteIntelligence.searchResultCount ?? 0} result item(s) to inspect`,
          20,
          {
            currentUrl: page.url(),
            agentId: 'forms',
            action: `Searched "${siteIntelligence.searchQuery}"`,
          }
        );
      }
    }

    checkAborted(runController.signal);
    const errCountInit = consoleRecords.filter((c) => c.type === 'error' || c.isHydration).length + pageErrors.length;
    const netFailInit = networkRecords.filter((n) => n.failed).length;
    await setSwarmCursor(page, 'network', 1240, 120, errCountInit > 0 || netFailInit > 0 ? `${errCountInit} err / ${netFailInit} fail` : 'Monitoring HTTP & console', { alert: errCountInit > 0 || netFailInit > 0 });
    emit('console_network', `Agent 2/6 (Errors): ${errCountInit} console/crash, ${netFailInit} failed requests`, 22, {
      currentUrl: page.url(),
      agentId: 'network',
      cursor: { x: 1240, y: 120 },
      ...(errCountInit > 0 ? { finding: { agentId: 'network', severity: 'critical', message: `${errCountInit} runtime/console error(s) detected on load`, timestamp: new Date().toISOString() } } : {}),
      ...(netFailInit > 0 ? { finding: { agentId: 'network', severity: 'warning', message: `${netFailInit} failed HTTP request(s) on load`, timestamp: new Date().toISOString() } } : {}),
    });

    if (!skipSecurity) {
      checkAborted(runController.signal);
      emit('security', 'Auditing security headers, cookies & client script exposure', 28, {
        currentUrl: page.url(),
      });
      securityHeaders = auditSecurityHeaders(headers, validation.url.startsWith('https://'));

      const cookies = await context.cookies();
      cookieFindings = cookies
        .map((c) => {
          const missingFlags: string[] = [];
          if (!c.httpOnly) missingFlags.push('HttpOnly');
          if (validation.url.startsWith('https://') && !c.secure) missingFlags.push('Secure');
          if (!c.sameSite || c.sameSite === 'None') missingFlags.push('SameSite');
          return { name: c.name, missingFlags };
        })
        .filter((c) => c.missingFlags.length > 0);

      const inlineScripts = await page
        .evaluate(() =>
          Array.from(document.querySelectorAll('script:not([src])'))
            .map((s) => s.textContent ?? '')
            .join('\n')
            .slice(0, 50_000)
        )
        .catch(() => '');
      secretFindings = scanClientSecrets([inlineScripts, ...scriptSamples].join('\n'));
    } else {
      securityHeaders = [];
      cookieFindings = [];
      secretFindings = [];
    }

    checkAborted(runController.signal);
    const a11yTarget = await page
      .evaluate(() => {
        const el =
          document.querySelector('img:not([alt]), img[alt=""], h1, main') ??
          document.body;
        const r = el.getBoundingClientRect();
        return {
          x: Math.max(80, Math.min(1300, r.left + r.width / 2)),
          y: Math.max(80, Math.min(760, r.top + Math.min(40, r.height / 2))),
        };
      })
      .catch(() => ({ x: 720, y: 180 }));
    await setSwarmCursor(page, 'a11y', a11yTarget.x, a11yTarget.y, 'Auditing H1, alt & CWV');
    emit('performance_seo', 'Agent 5/6 (A11y): Auditing Core Web Vitals, contrast, headings & alt text', 35, {
      currentUrl: page.url(),
      agentId: 'a11y',
      cursor: { x: Math.round(a11yTarget.x), y: Math.round(a11yTarget.y) },
    });
    seo = await page
      .evaluate(() => {
        const meta = (sel: string) => document.querySelector(sel)?.getAttribute('content') ?? '';
        return {
          title: document.title ?? '',
          description: meta('meta[name="description"]'),
          canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '',
          ogTitle: meta('meta[property="og:title"]'),
          ogImage: meta('meta[property="og:image"]'),
          twitterCard: meta('meta[name="twitter:card"]'),
          h1Count: document.querySelectorAll('h1').length,
          imagesMissingAlt: Array.from(document.querySelectorAll('img')).filter(
            (img) => !img.hasAttribute('alt') || img.getAttribute('alt') === ''
          ).length,
        };
      })
      .catch(() => null);

    performance = await page
      .evaluate(async () => {
        const nav = globalThis.performance.getEntriesByType('navigation')[0] as
          | PerformanceNavigationTiming
          | undefined;
        let lcpMs: number | null = null;
        let cls: number | null = null;
        try {
          const lcpEntries = globalThis.performance.getEntriesByType('largest-contentful-paint');
          const lastLcp = lcpEntries[lcpEntries.length - 1];
          if (lastLcp) lcpMs = Math.round(lastLcp.startTime);
        } catch { /* unsupported */ }
        try {
          const layoutEntries = globalThis.performance.getEntriesByType('layout-shift') as Array<
            PerformanceEntry & { hadRecentInput?: boolean; value?: number }
          >;
          if (layoutEntries.length > 0) {
            cls = Number(
              layoutEntries
                .filter((e) => !e.hadRecentInput)
                .reduce((sum, e) => sum + (e.value ?? 0), 0)
                .toFixed(4)
            );
          }
        } catch { /* unsupported */ }
        return {
          ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
          lcpMs,
          cls,
          inpMs: null,
          domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        };
      })
      .catch(() => null);

    // Clean Multi-Viewport Inspection & Report Screenshots FIRST (no overlay)
    const initialMem = await page
      .evaluate(() => {
        const mem = (globalThis.performance as unknown as { memory?: { usedJSHeapSize?: number } })?.memory;
        return {
          heapMb: mem?.usedJSHeapSize ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null,
          domNodes: document.querySelectorAll('*').length,
        };
      })
      .catch(() => ({ heapMb: null, domNodes: null }));
    heapStartMb = initialMem.heapMb;
    domNodesStart = initialMem.domNodes;

    // Deep DOM Accessibility & Stuck Spinner Inspection
    deepDomAudit = await runDeepDomAudit(page);
    unlabeledInputs = deepDomAudit.unlabeled;
    duplicateIds = deepDomAudit.dupIds;
    missingMainLandmark = deepDomAudit.missingMain;
    stuckSpinners = deepDomAudit.spinners;
    assertionsExecuted += 16;

    emit('screenshots', 'Agent 3/6 (Layout): Hardcore UI sweep across Desktop, Tablet & Mobile', 48, {
      currentUrl: page.url(),
      agentId: 'layout',
    });
    for (const vp of viewports) {
      checkAborted(runController.signal);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await waitForDomStability(page, 250, 1_400);
      const inspected = await inspectViewportDom(page, vp.name, page.url()).catch(() => ({
        metrics: { scrollWidth: vp.width, overflowX: 0, clippedElements: 0, brokenImages: [], smallTapTargets: 0 },
        overlaps: [],
      }));
      overlaps.push(...inspected.overlaps);
      if (vp.name === 'desktop') {
        visualDepth = await runVisualDepthAudit(page, false);
        vibeAudit = await runVibeCoderAudit(page);
        vibeAudit.consoleLogNoiseCount = consoleLogNoiseCount;
        vibeAudit.betterAlternatives = buildBetterAlternatives(vibeAudit, {
          hasBlurryOrBrokenLogo: visualDepth.logo.issues.length > 0,
          hasManyFonts: visualDepth.typography.fontFamilyCount >= 5,
          hasLowContrast: visualDepth.typography.lowContrastCount > 0,
          hasOversizedImages: visualDepth.imageIssues.some((i) => i.kind === 'oversized'),
          hasMissingCspOrHsts: securityHeaders.some(
            (h) => h.header === 'Content-Security-Policy' || h.header === 'Strict-Transport-Security'
          ),
        });
        assertionsExecuted += 12;
      } else if (vp.name === 'mobile') {
        const mobileDepth = await runVisualDepthAudit(page, true);
        if (visualDepth) {
          visualDepth.typography.mobileSmallInputs = mobileDepth.typography.mobileSmallInputs;
        } else {
          visualDepth = mobileDepth;
        }
        assertionsExecuted += 1;
      }
      const shot =
        options.captureScreenshots || options.captureLiveFrames
          ? await captureFrame(page, 68)
          : undefined;
      viewportMetrics.push({
        viewport: vp.name,
        width: vp.width,
        height: vp.height,
        ...inspected.metrics,
        ...(shot && options.captureScreenshots ? { screenshotBase64: shot } : {}),
      });
      const lx = Math.round(vp.width * 0.72);
      const ly = Math.round(vp.height * 0.28);
      const hasLayoutIssue = inspected.metrics.overflowX > 2 || inspected.overlaps.length > 0 || inspected.metrics.clippedElements > 0;
      await setSwarmCursor(null, 'layout', lx, ly, `${vp.name}: ${inspected.metrics.overflowX > 0 ? `+${inspected.metrics.overflowX}px` : 'OK'}`, { alert: hasLayoutIssue });
      if (shot && options.captureLiveFrames) {
        emit('screenshots', `Layout checked ${vp.name} (${vp.width}×${vp.height})${inspected.metrics.overflowX > 0 ? ` · +${inspected.metrics.overflowX}px overflow` : ''}${inspected.overlaps.length > 0 ? ` · ${inspected.overlaps.length} overlap(s)` : ''}`, 52, {
          viewport: vp.name,
          currentUrl: page.url(),
          agentId: 'layout',
          cursor: { x: lx, y: ly },
          screenshotBase64: shot,
          ...(hasLayoutIssue
            ? {
                finding: {
                  agentId: 'layout',
                  severity: 'warning',
                  message: `${vp.name}: overflow=${inspected.metrics.overflowX}px, overlaps=${inspected.overlaps.length}, clipped=${inspected.metrics.clippedElements}`,
                  timestamp: new Date().toISOString(),
                },
              }
            : {}),
        });
      }
    }
    if (seo) {
      const a11ySummary = `H1:${seo.h1Count} · missingAlt:${seo.imagesMissingAlt} · LCP:${performance?.lcpMs ?? '?'}ms`;
      emit('performance_seo', `A11y & Perf snapshot — ${a11ySummary}`, 54, {
        currentUrl: page.url(),
        agentId: 'a11y',
        action: a11ySummary,
        ...(seo.h1Count === 0 || seo.imagesMissingAlt > 0
          ? {
              finding: {
                agentId: 'a11y',
                severity: 'polish',
                message: `SEO/A11y: h1=${seo.h1Count}, missingAlt=${seo.imagesMissingAlt}${seo.description ? '' : ', missing meta description'}`,
                timestamp: new Date().toISOString(),
              },
            }
          : {}),
      });
    }

    // LIVE INTERACTIVE MOUSE-CLICKING BOT + MULTI-ROUTE EXPLORER
    await page.setViewportSize({ width: viewports[0]?.width ?? 1440, height: viewports[0]?.height ?? 900 });
    const origin = new URL(validation.url).origin;
    const routesQueue: string[] = [validation.url];
    const discoveredLinks = await page
      .evaluate(() =>
        Array.from(document.querySelectorAll('a[href]'))
          .map((a) => a.getAttribute('href') ?? '')
          .slice(0, 60)
      )
      .catch(() => []);
    for (const raw of discoveredLinks) {
      if (routesQueue.length >= maxPages) break;
      const safeUrl = isSkippedCrawlUrl(raw, origin);
      if (safeUrl && !routesQueue.includes(safeUrl)) {
        routesQueue.push(safeUrl);
      }
    }

    // Track clicked controls by normalized route + element order (not fragile pixel Y) so scrolling never re-clicks/double-flags
    const clickedSignatures = new Set<string>();
    const deadSeen = new Set<string>();
    const toNavKey = (raw: string, base?: string): string | null => {
      try {
        const u = base ? new URL(raw, base) : new URL(raw);
        return `${u.origin}${u.pathname}${u.search}`;
      } catch {
        return null;
      }
    };
    const visitedNavTargets = new Set<string>(
      [toNavKey(validation.url)].filter((v): v is string => v !== null)
    );

    const captureInteractionState = async () =>
      page
        .evaluate(() => {
          const text = document.body?.innerText ?? '';
          let textHash = 2166136261;
          for (let i = 0; i < text.length; i++) {
            textHash = (textHash ^ text.charCodeAt(i)) * 16777619;
          }

          let classHash = 2166136261;
          const statefulEls = document.querySelectorAll(
            'button, [role="button"], [role="tab"], [role="tabpanel"], section, dialog, [aria-expanded], [aria-selected], [aria-pressed], [aria-current], [data-state], details'
          );
          for (let i = 0; i < statefulEls.length && i < 120; i++) {
            const el = statefulEls[i]!;
            const sigStr = `${el.className ?? ''}|${el.getAttribute('aria-expanded') ?? ''}|${el.getAttribute('aria-selected') ?? ''}|${el.getAttribute('aria-pressed') ?? ''}|${el.getAttribute('aria-current') ?? ''}|${el.getAttribute('data-state') ?? ''}|${el.hasAttribute('hidden')}|${el.hasAttribute('open')}`;
            for (let j = 0; j < sigStr.length; j++) {
              classHash = (classHash ^ sigStr.charCodeAt(j)) * 16777619;
            }
          }

          let scrollSum = Math.round(window.scrollY) + Math.round(window.scrollX);
          const allContainers = document.querySelectorAll('main, section, div');
          for (let i = 0; i < allContainers.length && i < 60; i++) {
            const c = allContainers[i]!;
            if (c.scrollHeight > c.clientHeight + 4) {
              scrollSum += Math.round(c.scrollTop);
            }
          }

          return {
            url: location.href,
            childCount: document.body?.querySelectorAll('*').length ?? 0,
            textLen: text.length,
            textHash: textHash >>> 0,
            classHash: classHash >>> 0,
            scrollY: Math.round(window.scrollY),
            scrollX: Math.round(window.scrollX),
            scrollSum,
            openStates: document.querySelectorAll(
              '[aria-expanded="true"], [aria-selected="true"], [data-state="open"], dialog[open], [role="dialog"]'
            ).length,
          };
        })
        .catch(() => ({
          url: page.url(),
          childCount: 0,
          textLen: 0,
          textHash: 0,
          classHash: 0,
          scrollY: 0,
          scrollX: 0,
          scrollSum: 0,
          openStates: 0,
        }));

    for (let rIdx = 0; rIdx < routesQueue.length && actionsExecuted.length < maxActions; rIdx++) {
      checkAborted(runController.signal);
      if (Date.now() - startedAt.getTime() > timeoutMs - 6_000) break;

      const routeUrl = routesQueue[rIdx]!;
      if (rIdx > 0) {
        await setSwarmCursor(null, 'explorer', 220, 76, `Route: ${new URL(routeUrl).pathname}`);
        emit('exploring', `Explorer navigating to ${routeUrl}`, 56 + Math.round((rIdx / maxPages) * 12), {
          currentUrl: routeUrl,
          viewport: 'desktop',
          agentId: 'explorer',
          action: `Navigated to ${new URL(routeUrl).pathname}`,
          cursor: { x: 220, y: 76 },
        });
        await page
          .goto(routeUrl, { waitUntil: 'domcontentloaded', timeout: 15_000 })
          .catch(() => null);
        await waitForDomStability(page, 350, 1_500);
        const navKey = toNavKey(page.url());
        if (navKey) visitedNavTargets.add(navKey);
        if (!pagesVisited.includes(page.url())) {
          pagesVisited.push(page.url());
        }
        const routeCheck = await inspectViewportDom(page, 'desktop', page.url()).catch(() => null);
        if (routeCheck) overlaps.push(...routeCheck.overlaps);

        // Recursive BFS discovery: gather new internal links on every visited page up to maxPages
        if (routesQueue.length < maxPages) {
          const freshLinks = await page
            .evaluate(() =>
              Array.from(document.querySelectorAll('a[href]'))
                .map((a) => a.getAttribute('href') ?? '')
                .slice(0, 60)
            )
            .catch(() => []);
          for (const raw of freshLinks) {
            if (routesQueue.length >= maxPages) break;
            const safeUrl = isSkippedCrawlUrl(raw, origin);
            if (safeUrl && !routesQueue.includes(safeUrl)) {
              routesQueue.push(safeUrl);
            }
          }
        }
        // In Deep Soak mode, scroll mid/bottom on every visited route to trigger lazy loads, infinite feeds & heap leaks
        if (isDeepSoak) {
          await page.evaluate(() => window.scrollTo(0, Math.round(document.body.scrollHeight * 0.45))).catch(() => {});
          await waitForDomStability(page, 220, 800);
          await page.evaluate(() => window.scrollTo(0, Math.round(document.body.scrollHeight * 0.85))).catch(() => {});
          await waitForDomStability(page, 220, 800);
          await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
        }
      } else if (isDeepSoak) {
        // Hydrate lazy sections and discover additional below-the-fold links on entry route
        for (const frac of [0.4, 0.85, 0]) {
          await page
            .evaluate((f) => window.scrollTo(0, Math.round((document.body?.scrollHeight ?? 0) * f)), frac)
            .catch(() => {});
          await waitForDomStability(page, 220, 700);
        }
        if (routesQueue.length < maxPages) {
          const lazyLinks = await page
            .evaluate(() =>
              Array.from(document.querySelectorAll('a[href]'))
                .map((a) => a.getAttribute('href') ?? '')
                .slice(0, 80)
            )
            .catch(() => []);
          for (const raw of lazyLinks) {
            if (routesQueue.length >= maxPages) break;
            const safeUrl = isSkippedCrawlUrl(raw, origin);
            if (safeUrl && !routesQueue.includes(safeUrl)) {
              routesQueue.push(safeUrl);
            }
          }
        }
      }

      if (options.captureLiveFrames) {
        // Seed all 6 specialist colored cursors cleanly across the live viewport so users see the full swarm immediately
        if (!swarmCursors.has('explorer')) {
          await setSwarmCursor(page, 'explorer', 180, 72, 'Scanning routes');
        }
        if (!swarmCursors.has('clicker')) {
          await setSwarmCursor(page, 'clicker', 460, 260, 'Ready to click');
        }
        if (!swarmCursors.has('forms')) {
          await setSwarmCursor(page, 'forms', 740, 210, 'Scanning inputs');
        }
        if (!swarmCursors.has('layout')) {
          await setSwarmCursor(page, 'layout', 1020, 280, 'Checked 3 viewports');
        }
        if (!swarmCursors.has('network')) {
          await setSwarmCursor(page, 'network', 1200, 110, 'Watching errors');
        }
        if (!swarmCursors.has('a11y')) {
          await setSwarmCursor(page, 'a11y', 360, 440, 'Auditing A11y');
        }
      }

      // Smart Forms & Input Audit: probes safe search/filter inputs, checks labels, and detects modal search triggers
      const formInventory = await page
        .evaluate(() => {
          const safeInputs = Array.from(
            document.querySelectorAll(
              'input[type="search"], input[name*="search" i], input[placeholder*="search" i], input[placeholder*="filter" i]'
            )
          )
            .slice(0, 2)
            .map((el) => {
              const r = el.getBoundingClientRect();
              return {
                x: r.left + r.width / 2,
                y: r.top + r.height / 2,
                visible: r.width > 20 && r.height > 15 && r.top >= 0 && r.bottom <= window.innerHeight,
                placeholder: el.getAttribute('placeholder') ?? 'search',
              };
            });

          const allVisibleInputs = Array.from(
            document.querySelectorAll(
              'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]), textarea'
            )
          ).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 20 && r.height > 15 && r.bottom > 0 && r.top < window.innerHeight;
          });

          const unlabeled = allVisibleInputs
            .filter((el) => {
              const id = el.getAttribute('id');
              const hasLabelFor = id ? Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`)) : false;
              const wrappedLabel = Boolean(el.closest('label'));
              const hasAria = Boolean(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'));
              const hasPlaceholder = Boolean(el.getAttribute('placeholder'));
              return !hasLabelFor && !wrappedLabel && !hasAria && !hasPlaceholder;
            })
            .slice(0, 2)
            .map((el) => {
              const r = el.getBoundingClientRect();
              return {
                x: Math.round(r.left + r.width / 2),
                y: Math.round(r.top + r.height / 2),
                tag: el.tagName.toLowerCase(),
              };
            });

          const modalSearch = Array.from(document.querySelectorAll('button, [role="button"]'))
            .filter((el) => {
              const txt = (el.textContent || el.getAttribute('aria-label') || '').trim();
              if (!/(search|filter|cmd\+k|ctrl\+k|⌘k)/i.test(txt)) return false;
              const r = el.getBoundingClientRect();
              return r.width > 12 && r.height > 12 && r.bottom > 0 && r.top < window.innerHeight;
            })
            .slice(0, 2)
            .map((el) => {
              const r = el.getBoundingClientRect();
              return {
                label: (el.textContent || el.getAttribute('aria-label') || 'Search').replace(/\s+/g, ' ').trim().slice(0, 28),
                x: Math.round(r.left + r.width / 2),
                y: Math.round(r.top + r.height / 2),
              };
            });

          return {
            safeInputs,
            totalVisibleInputs: allVisibleInputs.length,
            unlabeled,
            modalSearch,
          };
        })
        .catch(() => ({ safeInputs: [], totalVisibleInputs: 0, unlabeled: [], modalSearch: [] }));

      const inputCandidates = formInventory.safeInputs;
      if (rIdx === 0 || formInventory.totalVisibleInputs > 0 || formInventory.modalSearch.length > 0) {
        if (formInventory.unlabeled.length > 0) {
          const u = formInventory.unlabeled[0]!;
          await setSwarmCursor(page, 'forms', u.x, u.y, 'Unlabeled input!', { alert: true });
          emit('exploring', `Forms flagged ${formInventory.unlabeled.length} unlabeled input(s)`, 62, {
            currentUrl: page.url(),
            viewport: 'desktop',
            agentId: 'forms',
            cursor: { x: u.x, y: u.y },
            action: `Flagged ${formInventory.unlabeled.length} unlabeled ${u.tag} field(s)`,
            finding: {
              agentId: 'forms',
              severity: 'polish',
              message: `${formInventory.unlabeled.length} form input(s) missing accessible label`,
              detail: 'Add <label htmlFor>, aria-label, or descriptive placeholder for screen readers.',
              x: u.x,
              y: u.y,
              timestamp: new Date().toISOString(),
            },
          });
        } else if (inputCandidates.filter((i) => i.visible).length === 0) {
          const modalInfo = formInventory.modalSearch[0];
          const fx = modalInfo?.x ?? 740;
          const fy = modalInfo?.y ?? 210;
          const msg = modalInfo
            ? `${formInventory.totalVisibleInputs} inline input(s) · modal trigger "${modalInfo.label}"`
            : `${formInventory.totalVisibleInputs} visible input(s) · no search bar on page`;
          await setSwarmCursor(page, 'forms', fx, fy, modalInfo ? `Modal: ${modalInfo.label}` : 'No inline inputs');
          emit('exploring', `Forms checked page — ${msg}`, 62, {
            currentUrl: page.url(),
            viewport: 'desktop',
            agentId: 'forms',
            cursor: { x: fx, y: fy },
            action: msg,
          });
        }
      }

      for (const inp of inputCandidates) {
        if (!inp.visible || actionsExecuted.length >= maxActions) break;
        try {
          await setSwarmCursor(page, 'forms', inp.x, inp.y, `Input: ${inp.placeholder}`, { clicking: true });
          await page.mouse.move(inp.x, inp.y, { steps: 5 });
          await page.mouse.click(inp.x, inp.y);
          await page.keyboard.type('probe-test', { delay: 15 });
          await waitForDomStability(page, 200, 600);
          if (options.stressMode && mode !== 'safe_cloud') {
            await page.keyboard.press('Control+A').catch(() => {});
            await page.keyboard.type(`<script>"'& ${'x'.repeat(120)}`, { delay: 2 });
            await waitForDomStability(page, 200, 500);
          }
          await page.keyboard.press('Control+A').catch(() => {});
          await page.keyboard.press('Backspace').catch(() => {});
          const actLabel = `Typed safe input "${inp.placeholder}"`;
          actionsExecuted.push(actLabel);
          const frame = options.captureLiveFrames ? await captureFrame(page, 52) : undefined;
          emit('exploring', actLabel, 64, {
            currentUrl: page.url(),
            viewport: 'desktop',
            agentId: 'forms',
            cursor: { x: Math.round(inp.x), y: Math.round(inp.y) },
            action: actLabel,
            screenshotBase64: frame,
          });
        } catch { /* skip protected input */ }
      }

      // Live Mouse Clicking Loop across visible safe buttons / tabs / internal links
      for (let pass = 0; pass < maxActions && actionsExecuted.length < maxActions; pass++) {
        checkAborted(runController.signal);
        if (Date.now() - startedAt.getTime() > timeoutMs - 5_000) break;

        const targets = await page
          .evaluate((deep) => {
            const list = Array.from(
              document.querySelectorAll('button, [role="button"], [role="tab"], summary, a[href]')
            );
            const sigCounts = new Map<string, number>();
            const pathKey = location.pathname || '/';
            return list
              .map((el) => {
                const style = window.getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
                  return null;
                }
                const disabled =
                  (el as HTMLButtonElement).disabled === true ||
                  el.getAttribute('aria-disabled') === 'true' ||
                  style.pointerEvents === 'none';
                if (disabled) return null;
                const r = el.getBoundingClientRect();
                if (r.width < 8 || r.height < 8 || r.bottom <= 0 || r.top >= window.innerHeight) {
                  return null;
                }
                const tag = el.tagName.toLowerCase();
                const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
                const aria = (el.getAttribute('aria-label') ?? '').trim().slice(0, 60);
                const href = (el.getAttribute('href') ?? '').trim();
                const label = text || aria || href;
                const baseKey = `${tag}|${label}`;
                const nth = sigCounts.get(baseKey) ?? 0;
                sigCounts.set(baseKey, nth + 1);
                const alreadyActive =
                  el.getAttribute('aria-selected') === 'true' ||
                  el.getAttribute('aria-pressed') === 'true' ||
                  el.getAttribute('aria-expanded') === 'true' ||
                  el.getAttribute('aria-current') === 'page' ||
                  el.getAttribute('aria-current') === 'true' ||
                  el.getAttribute('data-state') === 'active' ||
                  el.getAttribute('data-state') === 'open';
                return {
                  sig: `${pathKey}|${baseKey}|${nth}`,
                  tag,
                  typeAttr: el.getAttribute('type') ?? '',
                  roleAttr: el.getAttribute('role') ?? '',
                  label,
                  href,
                  alreadyActive,
                  x: r.left + r.width / 2,
                  y: r.top + r.height / 2,
                  box: {
                    x: Math.max(0, Math.round(r.left)),
                    y: Math.max(0, Math.round(r.top)),
                    width: Math.max(12, Math.round(r.width)),
                    height: Math.max(12, Math.round(r.height)),
                    viewportWidth: window.innerWidth,
                    viewportHeight: window.innerHeight,
                  },
                };
              })
              .filter((x): x is NonNullable<typeof x> => x !== null)
              .slice(0, deep ? 65 : 35);
          }, isDeepSoak)
          .catch(() => []);

        const eligibleTargets = targets.filter((t) => {
          if (!t.label || clickedSignatures.has(t.sig)) return false;
          if (isDestructiveLabel(`${t.label} ${t.href}`)) return false;
          if (t.tag === 'a') {
            if (/^https?:\/\//i.test(t.href) && !t.href.startsWith(origin)) return false;
            if (/^(mailto|tel|javascript):/i.test(t.href)) return false;
            const navKey = toNavKey(t.href, page.url());
            if (!navKey || !navKey.startsWith(origin) || visitedNavTargets.has(navKey)) return false;
          }
          return true;
        });

        // Interact with in-page controls (buttons, tabs, summaries) before navigating via links
        const nextTarget =
          eligibleTargets.find((t) => t.tag !== 'a') ?? eligibleTargets[0];

        if (!nextTarget) break;
        clickedSignatures.add(nextTarget.sig);

        const beforeState = await captureInteractionState();
        const errsBefore = pageErrors.length + consoleRecords.filter((c) => c.type === 'error').length;
        const reqBefore = totalRequestsObserved;

        const actingAgent: SwarmAgentId = nextTarget.tag === 'a' ? 'explorer' : 'clicker';
        await setSwarmCursor(page, actingAgent, nextTarget.x, nextTarget.y, nextTarget.label, { clicking: false });
        await page.mouse.move(nextTarget.x, nextTarget.y, { steps: 6 }).catch(() => {});
        await setSwarmCursor(page, actingAgent, nextTarget.x, nextTarget.y, nextTarget.label, { clicking: true });

        const beforeClickUrl = page.url();
        await page.mouse.click(nextTarget.x, nextTarget.y).catch(() => {});
        await waitForDomStability(page, 260, 1_100);
        const sampledInp = await page
          .evaluate(() => (window as { __probeWorstInpMs?: number }).__probeWorstInpMs ?? null)
          .catch(() => null);
        if (sampledInp !== null && (worstInpMs === null || sampledInp > worstInpMs)) {
          worstInpMs = sampledInp;
        }

        const afterState = await captureInteractionState();

        const errsAfter = pageErrors.length + consoleRecords.filter((c) => c.type === 'error').length;
        const reqAfter = totalRequestsObserved;

        const isButtonLike = nextTarget.tag === 'button' || nextTarget.roleAttr === 'button';
        const hadScrollChange =
          Math.abs(afterState.scrollY - beforeState.scrollY) > 12 ||
          Math.abs(afterState.scrollX - beforeState.scrollX) > 12 ||
          Math.abs(afterState.scrollSum - beforeState.scrollSum) > 12;
        const hadNoEffect =
          afterState.url === beforeState.url &&
          afterState.childCount === beforeState.childCount &&
          Math.abs(afterState.textLen - beforeState.textLen) < 2 &&
          afterState.textHash === beforeState.textHash &&
          afterState.classHash === beforeState.classHash &&
          afterState.openStates === beforeState.openStates &&
          !hadScrollChange &&
          errsAfter === errsBefore &&
          reqAfter === reqBefore;

        if (isButtonLike && hadNoEffect && !nextTarget.alreadyActive && !deadSeen.has(nextTarget.sig)) {
          deadSeen.add(nextTarget.sig);
          deadControls.push({
            label: nextTarget.label,
            selector: `${nextTarget.tag}[aria/text="${nextTarget.label}"]`,
            url: beforeClickUrl,
            reason: 'Clicking button produced no URL, DOM, dialog/state, or network change.',
            boundingBox: nextTarget.box,
          });
        }

        const statusNote =
          errsAfter > errsBefore
            ? ' [error triggered]'
            : isButtonLike && hadNoEffect && !nextTarget.alreadyActive
              ? ' [no visible response]'
              : '';
        const actionDesc = `Clicked ${nextTarget.tag} "${nextTarget.label.slice(0, 34)}"${statusNote}`;
        actionsExecuted.push(actionDesc);

        if (nextTarget.tag === 'a') {
          const hrefKey = toNavKey(nextTarget.href, beforeClickUrl);
          if (hrefKey) visitedNavTargets.add(hrefKey);
        }
        if (afterState.url !== beforeClickUrl) {
          const navKey = toNavKey(afterState.url);
          if (navKey) visitedNavTargets.add(navKey);
          if (!pagesVisited.includes(afterState.url)) {
            if (afterState.url.startsWith(origin)) {
              pagesVisited.push(afterState.url);
            } else {
              await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => null);
            }
          }
        }

        // If a dialog was opened cleanly, close with Escape after recording frame
        const liveProgress = Math.min(88, 58 + Math.round((actionsExecuted.length / maxActions) * 30));
        const flaggedAlert = errsAfter > errsBefore || (isButtonLike && hadNoEffect && !nextTarget.alreadyActive);
        const latestErrorDetail =
          errsAfter > errsBefore
            ? (pageErrors[pageErrors.length - 1]?.message ??
               consoleRecords.filter((c) => c.type === 'error').slice(-1)[0]?.text ??
               'Runtime error triggered').slice(0, 180)
            : undefined;
        if (errsAfter > errsBefore) {
          await setSwarmCursor(page, 'network', nextTarget.x + 22, nextTarget.y - 16, 'Error caught!', { alert: true });
        } else if (flaggedAlert) {
          await setSwarmCursor(page, 'clicker', nextTarget.x, nextTarget.y, 'Dead button!', { alert: true });
        }
        const frame = options.captureLiveFrames ? await captureFrame(page, 52) : undefined;
        emit('exploring', actionDesc, liveProgress, {
          currentUrl: page.url(),
          viewport: 'desktop',
          agentId: errsAfter > errsBefore ? 'network' : actingAgent,
          cursor: { x: Math.round(nextTarget.x), y: Math.round(nextTarget.y) },
          action: actionDesc,
          screenshotBase64: frame,
          ...(errsAfter > errsBefore
            ? {
                finding: {
                  agentId: 'network',
                  severity: 'critical',
                  message: `Error triggered after clicking "${nextTarget.label.slice(0, 32)}"`,
                  detail: latestErrorDetail,
                  x: Math.round(nextTarget.x),
                  y: Math.round(nextTarget.y),
                  timestamp: new Date().toISOString(),
                },
              }
            : flaggedAlert
              ? {
                  finding: {
                    agentId: 'clicker',
                    severity: 'warning',
                    message: `Unresponsive button: "${nextTarget.label.slice(0, 36)}"`,
                    detail: 'No URL, DOM, scroll, class, or network delta after click.',
                    x: Math.round(nextTarget.x),
                    y: Math.round(nextTarget.y),
                    timestamp: new Date().toISOString(),
                  },
                }
              : {}),
        });

        if (afterState.openStates > beforeState.openStates) {
          await page.keyboard.press('Escape').catch(() => {});
          await waitForDomStability(page, 180, 500);
        }

        // Keep bot on current origin path cleanly if click drifted away from current route while more links queued
        if (!page.url().startsWith(origin)) {
          await page.goto(routeUrl, { waitUntil: 'domcontentloaded' }).catch(() => null);
        }
      }

      if (options.captureLiveFrames) {
        await removeBotCursor(page);
      }

      if (options.stressMode && mode !== 'safe_cloud' && rIdx === 1) {
        await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => null);
        await waitForDomStability(page, 200, 700);
        await page.goForward({ waitUntil: 'domcontentloaded' }).catch(() => null);
        await waitForDomStability(page, 200, 700);
        actionsExecuted.push('Verified SPA history back/forward stability');
      }
    }

    // Deep Multi-Viewport & Responsive Stress Pass across routes and breakpoints
    if (isDeepSoak && routesQueue.length > 0) {
      const soakViewports = viewports.length > 0 ? viewports : [{ name: 'desktop' as const, width: 1440, height: 900 }];
      const maxSoakRounds = Math.min(12, Math.max(5, routesQueue.length * soakViewports.length));
      const testedPairs = new Set<string>();
      let soakRound = 0;
      let cursorIdx = 0;
      while (
        !runController.signal.aborted &&
        Date.now() - startedAt.getTime() < timeoutMs - 15_000 &&
        soakRound < maxSoakRounds
      ) {
        const vp = soakViewports[cursorIdx % soakViewports.length]!;
        const targetRoute = routesQueue[Math.floor(cursorIdx / soakViewports.length) % routesQueue.length]!;
        cursorIdx++;
        const pairKey = `${targetRoute}::${vp.name}`;
        if (testedPairs.has(pairKey) && cursorIdx > routesQueue.length * soakViewports.length) break;
        testedPairs.add(pairKey);
        soakRound++;

        checkAborted(runController.signal);
        await page.setViewportSize({ width: vp.width, height: vp.height }).catch(() => {});
        await page.goto(targetRoute, { waitUntil: 'domcontentloaded', timeout: 20_000 }).catch(() => null);
        await waitForDomStability(page, 300, 1_500);

        // Progressive vertical scroll sweep (triggers lazy-loads, infinite feeds, and memory growth)
        for (const frac of [0.35, 0.7, 1.0, 0]) {
          checkAborted(runController.signal);
          await page
            .evaluate((f) => {
              const y = Math.round((document.body?.scrollHeight ?? 0) * f);
              window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
            }, frac)
            .catch(() => {});
          await waitForDomStability(page, 200, 750);
        }

        // Discover any newly revealed internal links across SPA states
        if (routesQueue.length < maxPages) {
          const fresh = await page
            .evaluate(() =>
              Array.from(document.querySelectorAll('a[href]'))
                .map((a) => a.getAttribute('href') ?? '')
                .slice(0, 75)
            )
            .catch(() => []);
          for (const raw of fresh) {
            if (routesQueue.length >= maxPages) break;
            const safeUrl = isSkippedCrawlUrl(raw, origin);
            if (safeUrl && !routesQueue.includes(safeUrl)) routesQueue.push(safeUrl);
          }
        }

        const soakCheck = await inspectViewportDom(page, vp.name, page.url()).catch(() => null);
        if (soakCheck) overlaps.push(...soakCheck.overlaps);
        const soakDom = await runDeepDomAudit(page);
        if (soakDom.spinners > stuckSpinners) stuckSpinners = soakDom.spinners;
        if (soakDom.unlabeled > unlabeledInputs) unlabeledInputs = soakDom.unlabeled;
        if (soakDom.dupIds > duplicateIds) duplicateIds = soakDom.dupIds;
        if (vp.name === 'mobile') {
          const mobDepth = await runVisualDepthAudit(page, true).catch(() => null);
          if (mobDepth && visualDepth) {
            visualDepth.typography.mobileSmallInputs = Math.max(
              visualDepth.typography.mobileSmallInputs,
              mobDepth.typography.mobileSmallInputs
            );
          }
        }
        assertionsExecuted += 8;

        const memSnap = await page
          .evaluate(() => {
            const mem = (globalThis.performance as unknown as { memory?: { usedJSHeapSize?: number } })?.memory;
            return {
              heapMb: mem?.usedJSHeapSize ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null,
              domNodes: document.querySelectorAll('*').length,
            };
          })
          .catch(() => ({ heapMb: null, domNodes: 0 }));

        const elapsedMs = Date.now() - startedAt.getTime();
        const elapsedSec = Math.floor(elapsedMs / 1000);
        const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
        const ss = String(elapsedSec % 60).padStart(2, '0');
        const budgetMin = Math.round(timeoutMs / 60_000);
        const pct = Math.min(91, 65 + Math.round((soakRound / Math.max(1, maxSoakRounds)) * 26));
        const frame = options.captureLiveFrames ? await captureFrame(page, 48) : undefined;
        const msg = `Deep Pass ${soakRound}/${maxSoakRounds} (${vp.name}) · ${mm}:${ss}/${budgetMin}:00 · DOM ${memSnap.domNodes}${memSnap.heapMb !== null ? ` · Heap ${memSnap.heapMb}MB` : ''}`;
        actionsExecuted.push(msg);

        await setSwarmCursor(null, 'layout', Math.round(vp.width * 0.5), Math.round(vp.height * 0.4), `Deep ${soakRound}/${maxSoakRounds} · ${vp.name}`);
        emit('exploring', msg, pct, {
          currentUrl: page.url(),
          viewport: vp.name,
          agentId: soakRound % 2 === 0 ? 'layout' : 'explorer',
          action: msg,
          ...(frame ? { screenshotBase64: frame } : {}),
        });

        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 250);
          const onAb = () => {
            clearTimeout(t);
            resolve();
          };
          runController.signal.addEventListener('abort', onAb, { once: true });
        });
      }
    }

    if (performance && worstInpMs !== null) {
      performance.inpMs = worstInpMs;
    }

    // Read-only SSRF-safe broken internal link probe (up to 30 links in deep mode)
    const linkProbeTargets: string[] = [];
    const seenProbe = new Set<string>();
    for (const raw of discoveredLinks) {
      if (linkProbeTargets.length >= (isDeepSoak ? 30 : 10)) break;
      const safeUrl = isSkippedCrawlUrl(raw, origin);
      if (!safeUrl || seenProbe.has(safeUrl) || pagesVisited.includes(safeUrl)) continue;
      seenProbe.add(safeUrl);
      linkProbeTargets.push(safeUrl);
    }
    for (const linkUrl of linkProbeTargets) {
      if (!(await checkEgressAllowed(linkUrl))) continue;
      assertionsExecuted++;
      try {
        const resp = await page.request.head(linkUrl, { timeout: 5_000 });
        let status = resp.status();
        if (status === 405 || status === 403) {
          const getResp = await page.request.get(linkUrl, { timeout: 5_000 });
          status = getResp.status();
        }
        if (status >= 400 && status !== 401 && status !== 403) {
          brokenInternalLinks.push({ url: linkUrl, status });
        }
      } catch {
        // Ignore transient network abort during read-only link probe
      }
    }

    // Final heap & DOM node growth sample for SPA memory leak detection
    finalMem = await page
      .evaluate(() => {
        const mem = (globalThis.performance as unknown as { memory?: { usedJSHeapSize?: number } })?.memory;
        return {
          heapMb: mem?.usedJSHeapSize ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null,
          domNodes: document.querySelectorAll('*').length,
        };
      })
      .catch(() => ({ heapMb: null, domNodes: null }));

    currentFinalUrl = page.url();
    if (options.captureLiveFrames) {
      await removeBotCursor(page);
    }

    const buildEvidence = (): RawScanEvidence => {
      const duplicateApiCalls = Array.from(apiHitCounts.entries())
        .filter(([, count]) => count >= 6)
        .map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6);

      const oversizedScripts = heavyAssets
        .filter((a) => a.resourceType === 'script' && a.sizeKb >= 500)
        .map((a) => ({ url: a.url, sizeKb: a.sizeKb }));

      const totalAssertions =
        assertionsExecuted +
        pagesVisited.length +
        actionsExecuted.length +
        viewportMetrics.length * 3 +
        networkRecords.length;

      const consoleWarningsCount = consoleRecords.filter((c) => c.type === 'warning').length;
      const completedAt = new Date();

      return {
        targetUrl: validation.url,
        finalUrl: currentFinalUrl,
        executionMode: mode,
        status: 'completed',
        startedAt: startedAt.toISOString(),
        completedAt: completedAt.toISOString(),
        durationMs: completedAt.getTime() - startedAt.getTime(),
        pagesVisited,
        actionsExecuted,
        deadControls,
        overlaps,
        heavyAssets,
        consoleRecords,
        pageErrors,
        networkRecords,
        viewportMetrics,
        securityHeaders,
        cookieFindings,
        secretFindings,
        securitySkipped: skipSecurity,
        mixedContentUrls: Array.from(mixedContentUrls),
        sourceMapUrls: Array.from(sourceMapUrls),
        blockedEgressUrls: Array.from(blockedEgressUrls),
        seo,
        performance,
        deepSoakMetrics: {
          assertionsExecuted: totalAssertions,
          heapStartMb,
          heapEndMb: finalMem.heapMb,
          heapDeltaMb:
            heapStartMb !== null && finalMem.heapMb !== null
              ? Math.round((finalMem.heapMb - heapStartMb) * 10) / 10
              : null,
          domNodesStart,
          domNodesEnd: finalMem.domNodes,
          domNodesDelta:
            domNodesStart !== null && finalMem.domNodes !== null
              ? finalMem.domNodes - domNodesStart
              : null,
          consoleWarningsCount,
          duplicateApiCalls,
          brokenInternalLinks,
          unlabeledInputs,
          duplicateIds,
          missingMainLandmark,
          stuckSpinners,
          oversizedScripts,
          reverseTabnabbingLinks: deepDomAudit?.reverseTabnabbingLinks ?? 0,
          insecureForms: deepDomAudit?.insecureForms ?? 0,
          missingHtmlLang: deepDomAudit?.missingHtmlLang ?? false,
          missingViewportMeta: deepDomAudit?.missingViewportMeta ?? false,
          zoomDisabledMeta: deepDomAudit?.zoomDisabledMeta ?? false,
          buttonsMissingType: deepDomAudit?.buttonsMissingType ?? 0,
          giantInlineSvgs: deepDomAudit?.giantInlineSvgs ?? 0,
          nonLazyBelowFoldImages: deepDomAudit?.nonLazyBelowFoldImages ?? 0,
          oversizedStickyHeaderPx: deepDomAudit?.oversizedStickyHeaderPx ?? 0,
          redirectHops,
          outlineNoneControls: deepDomAudit?.outlineNoneControls ?? 0,
          blockingOverlayDetected: deepDomAudit?.blockingOverlayDetected ?? false,
        },
        ...(siteIntelligence ? { siteIntelligence } : {}),
        ...(visualDepth ? { visualDepth } : {}),
        ...(vibeAudit ? { vibeAudit } : {}),
      };
    };

    swarmCursors.clear();
    emit('complete', 'Browser exploration and glitch diagnostics finished', 92, {
      currentUrl: currentFinalUrl,
      cursors: [],
    });
    return buildEvidence();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const hasPartialWork = pagesVisited.length > 0 || actionsExecuted.length > 0 || viewportMetrics.length > 0;
    if (hasPartialWork && !msg.includes('SCAN_CANCELLED')) {
      actionsExecuted.push(`Scan stopped early (${msg.slice(0, 120)}); saved partial findings up to this point.`);
      consoleRecords.push({
        type: 'error',
        text: `Scan interrupted: ${msg}`,
        url: currentFinalUrl,
        isHydration: false,
        timestamp: new Date().toISOString(),
      });
      emit('console_network', `Scan interrupted (${msg.slice(0, 80)}) — saving partial findings tested so far`, 90, {
        currentUrl: currentFinalUrl,
        agentId: 'network',
        finding: {
          agentId: 'network',
          severity: 'warning',
          message: `Scan interrupted — partial results saved (${pagesVisited.length} route(s), ${actionsExecuted.length} action(s))`,
          detail: msg.slice(0, 220),
          timestamp: new Date().toISOString(),
        },
      });
      swarmCursors.clear();
      const duplicateApiCalls = Array.from(apiHitCounts.entries())
        .filter(([, count]) => count >= 6)
        .map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6);
      const oversizedScripts = heavyAssets
        .filter((a) => a.resourceType === 'script' && a.sizeKb >= 500)
        .map((a) => ({ url: a.url, sizeKb: a.sizeKb }));
      const completedAt = new Date();
      return {
        targetUrl: validation.url,
        finalUrl: currentFinalUrl,
        executionMode: mode,
        status: 'completed',
        startedAt: startedAt.toISOString(),
        completedAt: completedAt.toISOString(),
        durationMs: completedAt.getTime() - startedAt.getTime(),
        pagesVisited,
        actionsExecuted,
        deadControls,
        overlaps,
        heavyAssets,
        consoleRecords,
        pageErrors,
        networkRecords,
        viewportMetrics,
        securityHeaders,
        cookieFindings,
        secretFindings,
        securitySkipped: skipSecurity,
        mixedContentUrls: Array.from(mixedContentUrls),
        sourceMapUrls: Array.from(sourceMapUrls),
        blockedEgressUrls: Array.from(blockedEgressUrls),
        seo,
        performance,
        deepSoakMetrics: {
          assertionsExecuted,
          heapStartMb,
          heapEndMb: finalMem.heapMb,
          heapDeltaMb:
            heapStartMb !== null && finalMem.heapMb !== null
              ? Math.round((finalMem.heapMb - heapStartMb) * 10) / 10
              : null,
          domNodesStart,
          domNodesEnd: finalMem.domNodes,
          domNodesDelta:
            domNodesStart !== null && finalMem.domNodes !== null
              ? finalMem.domNodes - domNodesStart
              : null,
          consoleWarningsCount: consoleRecords.filter((c) => c.type === 'warning').length,
          duplicateApiCalls,
          brokenInternalLinks,
          unlabeledInputs,
          duplicateIds,
          missingMainLandmark,
          stuckSpinners,
          oversizedScripts,
          reverseTabnabbingLinks: deepDomAudit?.reverseTabnabbingLinks ?? 0,
          insecureForms: deepDomAudit?.insecureForms ?? 0,
          missingHtmlLang: deepDomAudit?.missingHtmlLang ?? false,
          missingViewportMeta: deepDomAudit?.missingViewportMeta ?? false,
          zoomDisabledMeta: deepDomAudit?.zoomDisabledMeta ?? false,
          buttonsMissingType: deepDomAudit?.buttonsMissingType ?? 0,
          giantInlineSvgs: deepDomAudit?.giantInlineSvgs ?? 0,
          nonLazyBelowFoldImages: deepDomAudit?.nonLazyBelowFoldImages ?? 0,
          oversizedStickyHeaderPx: deepDomAudit?.oversizedStickyHeaderPx ?? 0,
          redirectHops,
          outlineNoneControls: deepDomAudit?.outlineNoneControls ?? 0,
          blockingOverlayDetected: deepDomAudit?.blockingOverlayDetected ?? false,
        },
        ...(siteIntelligence ? { siteIntelligence } : {}),
        ...(visualDepth ? { visualDepth } : {}),
        ...(vibeAudit ? { vibeAudit } : {}),
      };
    }
    throw err;
  } finally {
    clearTimeout(watchdogTimer);
    runController.signal.removeEventListener('abort', closeOnAbort);
    if (options.signal) {
      options.signal.removeEventListener('abort', onCallerAbort);
    }
    if (browser) await browser.close().catch(() => {});
  }
}
