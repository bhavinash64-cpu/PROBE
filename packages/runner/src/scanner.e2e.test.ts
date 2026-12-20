import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runProbeScan } from './scanner.js';

let server: http.Server;
let baseUrl = '';

const HOME_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>Buggy QA Fixture</title></head>
<body style="margin:0;padding:16px;font-family:sans-serif;">
  <main style="width:720px;background:#f5f5f5;padding:12px;">
    <h1>Buggy App Home</h1>
    <button id="dead-btn" type="button" style="min-height:44px;min-width:120px;">Broken Save Button</button>
    <button id="crash-btn" type="button" style="min-height:44px;min-width:120px;">Trigger Crash</button>
    <button id="active-tab" type="button" role="tab" aria-selected="true" style="min-height:44px;min-width:120px;">Active Tab</button>
    <button id="class-toggle-btn" type="button" style="min-height:44px;min-width:120px;">Toggle Style</button>
    <button id="scroll-btn" type="button" style="min-height:44px;min-width:120px;">Jump Down</button>
    <p id="clipped-copy" style="width:90px;overflow:hidden;white-space:nowrap;">This long label overflows its container and is clipped horizontally</p>
    <p style="width:210px;line-height:1.5;"><a href="/pricing">Very long wrapped article headline link text here</a> (<a href="/pricing">example.com</a>)</p>
    <div style="position:relative;height:48px;width:240px;">
      <button id="ov-a" type="button" style="position:absolute;left:0;top:0;width:120px;height:44px;">Real Overlap A</button>
      <button id="ov-b" type="button" style="position:absolute;left:20px;top:4px;width:120px;height:44px;">Real Overlap B</button>
    </div>
    <a href="/pricing" style="display:inline-block;padding:12px;">Pricing Page</a>
    <img src="/does-not-exist.png" alt="missing" width="120" height="80" />
    <img src="http://169.254.169.254/latest/meta-data" alt="ssrf-probe" width="10" height="10" />
    <div style="height:1000px;">Spacer for scroll verification</div>
  </main>
  <script>
    document.getElementById('crash-btn').addEventListener('click', () => {
      setTimeout(() => { throw new Error('Exploded on button click'); }, 0);
    });
    document.getElementById('class-toggle-btn').addEventListener('click', (e) => {
      e.currentTarget.classList.toggle('is-active');
    });
    document.getElementById('scroll-btn').addEventListener('click', () => {
      window.scrollTo(0, 320);
    });
  </script>
</body>
</html>`;

const PRICING_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>Pricing</title></head>
<body><h1>Pricing Plans</h1><p>Starter $19</p></body>
</html>`;

describe('Playwright mouse-clicking bot E2E on buggy fixture app', () => {
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/does-not-exist.png') {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      if (req.url === '/pricing') {
        res.setHeader('Content-Type', 'text/html');
        res.end(PRICING_HTML);
        return;
      }
      res.setHeader('Content-Type', 'text/html');
      res.end(HOME_HTML);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Failed to bind fixture server');
    baseUrl = `http://127.0.0.1:${addr.port}/`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it(
    'moves mouse, clicks real controls, catches uncaught click error, flags dead button, crawls /pricing, detects overflow & 404 image',
    async () => {
      const liveActions: string[] = [];
      let sawCursor = false;
      let sawLiveFrame = false;

      const ev = await runProbeScan({
        targetUrl: baseUrl,
        executionMode: 'local_dev',
        captureScreenshots: true,
        captureLiveFrames: true,
        maxActions: 12,
        maxPages: 2,
        onProgress: (e) => {
          if (e.action) liveActions.push(e.action);
          if (e.cursor) sawCursor = true;
          if (e.screenshotBase64) sawLiveFrame = true;
        },
      });

      expect(ev.status).toBe('completed');
      expect(sawCursor).toBe(true);
      expect(sawLiveFrame).toBe(true);
      expect(ev.actionsExecuted.length).toBeGreaterThanOrEqual(2);
      expect(ev.deadControls.some((d) => d.label.includes('Broken Save Button'))).toBe(true);
      expect(ev.deadControls.some((d) => d.label.includes('Active Tab'))).toBe(false);
      expect(ev.deadControls.some((d) => d.label.includes('Toggle Style'))).toBe(false);
      expect(ev.deadControls.some((d) => d.label.includes('Jump Down'))).toBe(false);
      expect(ev.overlaps.some((o) => o.firstLabel.includes('Very long wrapped'))).toBe(false);
      expect(
        ev.overlaps.some(
          (o) =>
            (o.firstLabel.includes('Real Overlap A') && o.secondLabel.includes('Real Overlap B')) ||
            (o.firstLabel.includes('Real Overlap B') && o.secondLabel.includes('Real Overlap A'))
        )
      ).toBe(true);
      expect(ev.pageErrors.some((p) => p.message.includes('Exploded on button click'))).toBe(true);
      expect(ev.networkRecords.some((n) => n.url.includes('/does-not-exist.png') && n.status === 404)).toBe(true);
      expect(ev.pagesVisited.some((u) => u.includes('/pricing'))).toBe(true);

      const mobile = ev.viewportMetrics.find((v) => v.viewport === 'mobile');
      expect(mobile?.overflowX).toBeGreaterThan(200);
      expect(mobile?.clippedElements).toBeGreaterThanOrEqual(1);
      expect(mobile?.brokenImages.length).toBeGreaterThanOrEqual(1);
      expect(mobile?.screenshotBase64?.length).toBeGreaterThan(1000);
      expect(ev.blockedEgressUrls.some((u) => u.includes('169.254.169.254'))).toBe(true);
      expect(ev.performance?.inpMs).toBeGreaterThanOrEqual(0);
      expect(liveActions.length).toBeGreaterThan(0);
    },
    45_000
  );

  it('rejects localhost and metadata SSRF targets in safe_cloud mode before browser launch', async () => {
    await expect(
      runProbeScan({ targetUrl: baseUrl, executionMode: 'safe_cloud' })
    ).rejects.toThrow(/LOCALHOST_REQUIRES_CLI/);

    await expect(
      runProbeScan({ targetUrl: 'http://169.254.169.254/latest/meta-data/', executionMode: 'safe_cloud' })
    ).rejects.toThrow(/SSRF_BLOCKED/);
  });
});
