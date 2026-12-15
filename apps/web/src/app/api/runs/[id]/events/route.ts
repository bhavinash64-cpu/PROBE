import { NextRequest } from 'next/server';
import { getRun } from '@/lib/server/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const run = await getRun(id);
  if (!run) {
    return new Response(JSON.stringify({ error: 'NOT_FOUND', message: 'Run not found.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      send('status', {
        runId: run.id,
        status: run.status,
        targetUrl: run.targetUrl,
        timestamp: new Date().toISOString(),
      });
      const heartbeat = setInterval(async () => {
        const latest = await getRun(id).catch(() => undefined);
        if (!latest || req.signal.aborted) {
          clearInterval(heartbeat);
          try { controller.close(); } catch { /* stream closed */ }
          return;
        }
        send('heartbeat', { runId: id, status: latest.status, ts: Date.now() });
      }, 15_000);

      req.signal.addEventListener('abort', () => {
        clearInterval(heartbeat);
        try { controller.close(); } catch { /* stream closed */ }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
