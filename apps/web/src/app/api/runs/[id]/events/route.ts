import { NextRequest } from 'next/server';
import { subscribeToLiveRun } from '@/lib/server/live-runner';
import { getTrustedClientIp, isValidResourceId } from '@/lib/server/request-security';
import { checkRateLimit, getRun } from '@/lib/server/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const clientIp = getTrustedClientIp(req);
  if (!checkRateLimit(`sse:${clientIp}`, 35, 60_000)) {
    return new Response(JSON.stringify({ error: 'RATE_LIMITED', message: 'Too many stream connections.' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { id } = await context.params;
  if (!isValidResourceId(id)) {
    return new Response(JSON.stringify({ error: 'INVALID_ID', message: 'Invalid run ID format.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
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
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      };

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          close();
        }
      };

      send('status', {
        runId: run.id,
        status: run.status,
        targetUrl: run.targetUrl,
        timestamp: new Date().toISOString(),
      });

      if (run.status === 'completed' && run.report) {
        send('complete', {
          runId: run.id,
          overallScore: run.report.overallScore,
          issueCount: run.report.issues.length,
        });
        close();
        return;
      }

      if (run.status === 'cancelled' || run.status === 'failed' || run.status === 'blocked_bot_protection') {
        send(run.status === 'blocked_bot_protection' ? 'blocked' : run.status, {
          runId: run.id,
          status: run.status,
        });
        close();
        return;
      }

      const unsubscribe = subscribeToLiveRun(id, (msg) => {
        send(msg.event, msg.data);
        if (
          msg.event === 'complete' ||
          msg.event === 'blocked' ||
          msg.event === 'cancelled' ||
          msg.event === 'failed'
        ) {
          unsubscribe();
          clearInterval(heartbeat);
          close();
        }
      });

      const heartbeat = setInterval(async () => {
        if (req.signal.aborted || closed) {
          clearInterval(heartbeat);
          unsubscribe();
          close();
          return;
        }
        const latest = await getRun(id).catch(() => undefined);
        if (!latest) return;
        if (latest.status === 'completed' && latest.report) {
          send('complete', {
            runId: id,
            overallScore: latest.report.overallScore,
            issueCount: latest.report.issues.length,
          });
          clearInterval(heartbeat);
          unsubscribe();
          close();
          return;
        }
        send('heartbeat', { runId: id, status: latest.status, ts: Date.now() });
      }, 5_000);

      req.signal.addEventListener('abort', () => {
        clearInterval(heartbeat);
        unsubscribe();
        close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Content-Type-Options': 'nosniff',
      Connection: 'keep-alive',
    },
  });
}
