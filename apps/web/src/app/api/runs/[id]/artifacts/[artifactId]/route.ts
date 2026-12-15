import { NextRequest, NextResponse } from 'next/server';
import { getArtifact } from '@/lib/server/store';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string; artifactId: string }> }
) {
  const { id, artifactId } = await context.params;
  const artifact = await getArtifact(id, artifactId);
  if (!artifact) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'Artifact not found.' }, { status: 404 });
  }

  const bytes = Buffer.from(artifact.contentBase64, 'base64');
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      'Content-Type': artifact.mimeType || 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
