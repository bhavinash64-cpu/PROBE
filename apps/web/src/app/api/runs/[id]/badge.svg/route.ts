import { NextRequest, NextResponse } from 'next/server';
import { getRun } from '@/lib/server/store';

export const runtime = 'nodejs';

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (ch) => {
    switch (ch) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case "'":
        return '&apos;';
      case '"':
        return '&quot;';
      default:
        return ch;
    }
  });
}

function scoreColor(score: number | null): string {
  if (score === null) return '#667085';
  if (score >= 85) return '#027A48';
  if (score >= 60) return '#B54708';
  return '#D92D20';
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const run = await getRun(id).catch(() => null);
  const score = run?.report?.overallScore ?? run?.overallScore ?? null;
  const label = 'probe score';
  const value = !run ? 'not found' : score === null ? 'not tested' : `${score}/100`;
  const color = !run ? '#667085' : scoreColor(score);

  const leftW = 86;
  const rightW = Math.max(66, value.length * 8 + 18);
  const totalW = leftW + rightW;
  const safeValue = escapeXml(value);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="24" role="img" aria-label="${label}: ${safeValue}">
  <title>${label}: ${safeValue}</title>
  <clipPath id="r"><rect width="${totalW}" height="24" rx="5" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftW}" height="24" fill="#171B25"/>
    <rect x="${leftW}" width="${rightW}" height="24" fill="${color}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="600">
    <text x="${leftW / 2}" y="16">${label}</text>
    <text x="${leftW + rightW / 2}" y="16">${safeValue}</text>
  </g>
</svg>`;

  return new NextResponse(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    },
  });
}
