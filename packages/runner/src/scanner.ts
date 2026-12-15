import { chromium, type Browser, type Page } from 'playwright';
import { DEFAULT_VIEWPORTS, validateTargetUrl } from '@probe/schemas';
import {
  auditSecurityHeaders,
  detectBotInterstitial,
  isDestructiveLabel,
  isHydrationError,
  scanClientSecrets,
} from './detectors.js';
import type {
  ConsoleRecord,
  CookieFinding,
  NetworkRecord,
  PageErrorRecord,
  PerformanceMetrics,
  RawScanEvidence,
  ScanOptions,
  SeoMetrics,
  ViewportMetrics,
} from './types.js';

const USER_AGENT = 'ProbeQA-Bot/1.0 (+https://probe.dev/bot)';
const ACTION_TIMEOUT_MS = 5_000;
const SLOW_API_MS = 1_500;

async function waitForDomStability(page: Page, quietMs = 500, maxWaitMs = 3_500): Promise<void> {
  await page
    .evaluate(
      ({ quiet, max }) =>
        new Promise<void>((resolve) => {
          let timer: ReturnType<typeof setTimeout>;
          const hard = setTimeout(() => {
            observer.disconnect();
            resolve();
          }, max);
          const reset = () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
              clearTimeout(hard);
              observer.disconnect();
              resolve();
            }, quiet);
          };
          const observer = new MutationObserver(reset);
          observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
          });
          reset();
        }),
      { quiet: quietMs, max: maxWaitMs }
    )
    .catch(() => {});
}

export async function runProbeScan(options: ScanOptions): Promise<RawScanEvidence> {
  const mode = options.executionMode ?? 'safe_cloud';
  const validation = validateTargetUrl(options.targetUrl, mode);
  if (!validation.ok) {
    throw new Error(`${validation.code}: ${validation.message}`);
  }

  const startedAt = new Date();
  const viewports = options.viewports ?? DEFAULT_VIEWPORTS;
  const maxActions = options.maxActions ?? 15;
  const timeoutMs = options.timeoutMs ?? 90_000;
  const emit = (
    stage: Parameters<NonNullable<ScanOptions['onProgress']>>[0]['stage'],
    message: string,
    progress: number
  ) => {
    options.onProgress?.({ stage, message, progress, timestamp: new Date().toISOString() });
  };

  const consoleRecords: ConsoleRecord[] = [];
  const pageErrors: PageErrorRecord[] = [];
  const networkRecords: NetworkRecord[] = [];
  const requestStart = new Map<string, number>();
  const mixedContentUrls = new Set<string>();
  const sourceMapUrls = new Set<string>();
  const actionsExecuted: string[] = [];
  const viewportMetrics: ViewportMetrics[] = [];
  let cookieFindings: CookieFinding[] = [];
  let securityHeaders = auditSecurityHeaders({}, false);
  let seo: SeoMetrics | null = null;
  let performance: PerformanceMetrics | null = null;
  const scriptSamples: string[] = [];

  let browser: Browser | null = null;
  try {
    emit('connecting', `Launching browser for ${validation.hostname}`, 10);
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const context = await browser.newContext({
      viewport: { width: viewports[0]?.width ?? 1440, height: viewports[0]?.height ?? 900 },
      userAgent: USER_AGENT,
      ignoreHTTPSErrors: mode !== 'safe_cloud',
    });
    context.setDefaultTimeout(ACTION_TIMEOUT_MS);

    const page = await context.newPage();

    // Block heavy media and unsafe mutations in Safe Mode
    await page.route('**/*', async (route) => {
      const req = route.request();
      const type = req.resourceType();
      const method = req.method().toUpperCase();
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

    // Attach listeners BEFORE navigation so early hydration & load errors are captured.
    page.on('console', (msg) => {
      const text = msg.text();
      const type = msg.type();
      if (type === 'error' || type === 'warning' || isHydrationError(text)) {
        consoleRecords.push({
          type,
          text,
          url: page.url(),
          isHydration: isHydrationError(text),
          timestamp: new Date().toISOString(),
        });
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push({
        message: err.message,
        stack: err.stack,
        url: page.url(),
        timestamp: new Date().toISOString(),
      });
    });

    page.on('request', (req) => {
      requestStart.set(req.url(), Date.now());
      const reqUrl = req.url();
      if (validation.url.startsWith('https://') && reqUrl.startsWith('http://')) {
        mixedContentUrls.add(reqUrl);
      }
      if (reqUrl.endsWith('.map')) {
        sourceMapUrls.add(reqUrl);
      }
    });

    page.on('requestfailed', (req) => {
      const failure = req.failure()?.errorText ?? 'unknown_failure';
      if (failure === 'net::ERR_ABORTED') return;
      const start = requestStart.get(req.url()) ?? Date.now();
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
      const start = requestStart.get(req.url()) ?? Date.now();
      const durationMs = Date.now() - start;
      const status = res.status();
      const type = req.resourceType();
      const isApi = type === 'fetch' || type === 'xhr';
      if (status >= 400 || (isApi && durationMs > SLOW_API_MS)) {
        networkRecords.push({
          url: res.url(),
          method: req.method(),
          status,
          resourceType: type,
          durationMs,
          failed: status >= 400,
          isSlowApi: isApi && durationMs > SLOW_API_MS,
          isCorsError: false,
        });
      }
      if (type === 'script' && res.url().startsWith(new URL(validation.url).origin) && scriptSamples.length < 6) {
        try {
          const text = await res.text();
          scriptSamples.push(text.slice(0, 100_000));
        } catch { /* ignore unreadable response bodies */ }
      }
    });

    const navResponse = await page.goto(validation.url, {
      waitUntil: 'domcontentloaded',
      timeout: Math.min(30_000, timeoutMs),
    });
    await waitForDomStability(page);

    const status = navResponse?.status() ?? 0;
    const headers = navResponse?.headers() ?? {};
    const title = await page.title().catch(() => '');
    const bodySample = await page
      .evaluate(() => document.body?.innerText?.slice(0, 1500) ?? '')
      .catch(() => '');

    const botCheck = detectBotInterstitial(status, title, bodySample);
    if (botCheck.blocked) {
      emit('blocked', botCheck.reason ?? 'Blocked by bot protection.', 100);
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
        actionsExecuted,
        consoleRecords,
        pageErrors,
        networkRecords,
        viewportMetrics,
        securityHeaders: [],
        cookieFindings: [],
        secretFindings: [],
        mixedContentUrls: [],
        sourceMapUrls: [],
        seo: null,
        performance: null,
      };
    }

    emit('security', 'Inspecting headers, cookies, and client scripts', 30);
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
    const secretFindings = scanClientSecrets([inlineScripts, ...scriptSamples].join('\n'));

    emit('performance_seo', 'Measuring performance metrics and SEO metadata', 48);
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
          domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        };
      })
      .catch(() => null);

    emit('screenshots', 'Capturing multi-viewport metrics & screenshots', 65);
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await waitForDomStability(page, 250, 1_500);
      const metrics = await page.evaluate(() => {
        const scrollWidth = document.documentElement.scrollWidth;
        const overflowX = Math.max(0, scrollWidth - window.innerWidth);
        const brokenImages = Array.from(document.querySelectorAll('img'))
          .filter((img) => img.complete && img.naturalWidth === 0)
          .map((img) => img.getAttribute('src') ?? '(empty src)');
        const smallTapTargets =
          window.innerWidth <= 768
            ? Array.from(document.querySelectorAll('a, button, [role="button"]')).filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
              }).length
            : 0;
        return { scrollWidth, overflowX, brokenImages, smallTapTargets };
      });
      const shot = options.captureScreenshots
        ? (await page.screenshot({ fullPage: false, type: 'jpeg', quality: 72 })).toString('base64')
        : undefined;
      viewportMetrics.push({
        viewport: vp.name,
        width: vp.width,
        height: vp.height,
        ...metrics,
        ...(shot ? { screenshotBase64: shot } : {}),
      });
    }

    // Safe Mode interactive exploration (bounded)
    emit('exploring', 'Running Safe Mode interactive exploration', 82);
    await page.setViewportSize({ width: viewports[0]?.width ?? 1440, height: viewports[0]?.height ?? 900 });
    const origin = new URL(validation.url).origin;
    const candidates = await page
      .evaluate(() =>
        Array.from(document.querySelectorAll('button, [role="tab"], a[href]'))
          .slice(0, 40)
          .map((el, idx) => ({
            idx,
            tag: el.tagName.toLowerCase(),
            text: (el.textContent ?? '').trim().slice(0, 80),
            aria: el.getAttribute('aria-label') ?? '',
            href: el.getAttribute('href') ?? '',
          }))
      )
      .catch(() => []);

    for (const c of candidates) {
      if (actionsExecuted.length >= maxActions) break;
      if (Date.now() - startedAt.getTime() > timeoutMs - 5_000) break;
      const label = `${c.text} ${c.aria} ${c.href}`.trim();
      if (!label || isDestructiveLabel(label)) continue;
      if (c.tag === 'a' && /^https?:\/\//i.test(c.href) && !c.href.startsWith(origin)) continue;
      try {
        const target = page.locator('button, [role="tab"], a[href]').nth(c.idx);
        if (await target.isVisible({ timeout: 500 })) {
          await target.click({ timeout: 2_500 });
          actionsExecuted.push(`Clicked ${c.tag}: "${(c.text || c.aria || c.href).slice(0, 40)}"`);
          await waitForDomStability(page, 250, 1_200);
        }
      } catch {
        // Ignore transient or detached elements during exploration
      }
    }

    emit('complete', 'Scan evidence collected successfully', 100);
    const completedAt = new Date();
    return {
      targetUrl: validation.url,
      finalUrl: page.url(),
      executionMode: mode,
      status: 'completed',
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      durationMs: completedAt.getTime() - startedAt.getTime(),
      actionsExecuted,
      consoleRecords,
      pageErrors,
      networkRecords,
      viewportMetrics,
      securityHeaders,
      cookieFindings,
      secretFindings,
      mixedContentUrls: Array.from(mixedContentUrls),
      sourceMapUrls: Array.from(sourceMapUrls),
      seo,
      performance,
    };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}
