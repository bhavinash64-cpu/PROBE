import { NextResponse } from 'next/server';

const DEFAULT_WINDOWS_INSTALLER_URL =
  'https://lohrm8wf8pggwhb6.public.blob.vercel-storage.com/releases/Probe-Setup-0.1.0.exe';

export async function GET() {
  const target = process.env.PROBE_WINDOWS_EXE_URL?.trim() || DEFAULT_WINDOWS_INSTALLER_URL;
  return NextResponse.redirect(target, {
    status: 307,
    headers: {
      'Cache-Control': 'public, max-age=300',
    },
  });
}
