import { describe, expect, it } from 'vitest';
import { createWorkerPool, estimateAuditCostUsd, startWorkerHttpServer } from './index.js';

describe('@probe/worker bounded concurrency pool & COGS', () => {
  it('bounds concurrent execution to configured concurrency across bursts', async () => {
    let active = 0;
    let peak = 0;
    const pool = createWorkerPool<number, number>({
      concurrency: 3,
      handler: async (jobId) => {
        active++;
        if (active > peak) peak = active;
        await new Promise((r) => setTimeout(r, 15));
        active--;
        return jobId * 2;
      },
    });

    const results = await Promise.all(
      Array.from({ length: 12 }, (_, idx) => pool.enqueue(idx + 1))
    );

    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBeGreaterThanOrEqual(2);
    expect(pool.activeCount()).toBe(0);
    expect(pool.queuedCount()).toBe(0);
    expect(results).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24]);
  });

  it('aborts in-flight jobs and rejects queued jobs cleanly on shutdown', async () => {
    const pool = createWorkerPool<number, string>({
      concurrency: 2,
      handler: async (_id, signal) => {
        await new Promise<void>((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
        return 'unreachable';
      },
    });

    const p1 = pool.enqueue(1);
    const p2 = pool.enqueue(2);
    const p3 = pool.enqueue(3);

    await new Promise((r) => setTimeout(r, 10));
    await pool.shutdown('SIGTERM');

    await expect(p1).rejects.toThrow(/SIGTERM/);
    await expect(p2).rejects.toThrow(/SIGTERM/);
    await expect(p3).rejects.toThrow(/SIGTERM/);
    await expect(pool.enqueue(4)).rejects.toThrow(/shutting down/);
  });

  it('computes transparent positive USD COGS estimates', () => {
    const cost = estimateAuditCostUsd({
      durationMs: 25_000,
      inputTokens: 1_500,
      outputTokens: 600,
      screenshotsCount: 3,
    });
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(0.01);
  });

  it('serves authenticated HTTP health and execute routes cleanly', async () => {
    const handle = startWorkerHttpServer({ port: 0, workerSecret: 'secret-123', concurrency: 2 });
    await new Promise<void>((resolve) => {
      if (handle.server.listening) return resolve();
      handle.server.once('listening', () => resolve());
    });
    const addr = handle.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    try {
      const hRes = await fetch(`http://127.0.0.1:${port}/health`);
      expect(hRes.status).toBe(200);
      const hJson = (await hRes.json()) as { ok: boolean; service: string; maxConcurrency: number };
      expect(hJson.ok).toBe(true);
      expect(hJson.service).toBe('probe-worker');
      expect(hJson.maxConcurrency).toBe(2);

      const unauth = await fetch(`http://127.0.0.1:${port}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      expect(unauth.status).toBe(401);

      const badJson = await fetch(`http://127.0.0.1:${port}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-123' },
        body: '{}',
      });
      expect(badJson.status).toBe(400);
    } finally {
      await handle.close();
    }
  });
});
