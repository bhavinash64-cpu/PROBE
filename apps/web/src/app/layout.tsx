import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { Providers } from '@/components/providers';
import './globals.css';

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
  display: 'swap',
});

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Probe — Find what breaks before your users do.',
  description:
    'Independent AI-assisted application QA platform. Watch 6 color-coded specialist agents test your web app live, catch runtime crashes and mobile glitches, review source code, and copy targeted fix prompts.',
  openGraph: {
    title: 'Probe — Find what breaks before your users do.',
    description:
      'Watch 6 color-coded AI QA agents test any URL or localhost app live. Real browser evidence, Replay timeline, Bug Spotlights, Code Review, and Copy Fix Prompts.',
    type: 'website',
    siteName: 'Probe',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Probe — 6-Agent Live QA & Code Review',
    description:
      'Drop any URL or scan localhost with zero tunnels. Catch real crashes, mobile overflow, dead buttons, and copy exact fix prompts.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="font-sans antialiased min-h-screen bg-background text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
