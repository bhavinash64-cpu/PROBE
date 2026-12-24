import { NextRequest, NextResponse } from 'next/server';
import { getArtifact } from '@/lib/server/store';

export const runtime = 'nodejs';

const SAFE_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string; artifactId: string }> }
) {
  const { id, artifactId } = await context.params;
  const artifact = await getArtifact(id, artifactId);
  if (!artifact) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Artifact not found.' }, { status: 404 });
  }

  const mime = SAFE_IMAGE_MIMES.has(artifact.mimeType) ? artifact.mimeType : 'image/jpeg';
  const bytes = Buffer.from(artifact.contentBase64, 'base64');
  if (bytes.length === 0) {
    return NextResponse.json({ error: 'INVALID_ARTIFACT', message: 'Corrupt artifact payload.' }, { status: 404 });
  }

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
