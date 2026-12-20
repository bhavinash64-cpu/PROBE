'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  ClipboardCopy,
  FileCode2,
  KeyRound,
  Laptop,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';

import { CodeBlock, Panel } from '@/components/probe/primitives';
import { TerminalDemo } from '@/components/probe/terminal-demo';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

const INSTALL = [
  { id: 'local', command: 'node packages/cli/dist/index.js scan http://localhost:3000 --no-ai --upload http://localhost:3000' },
  { id: 'npx', command: 'npx @probe/cli scan http://localhost:3000  # after npm publish' },
  { id: 'npm', command: 'npm install -g @probe/cli  # after npm publish' },
];

const FLAG_EXAMPLES = [
  {
    flag: 'review . --ai',
    title: 'Static + AI Code Reviewer (NVIDIA / OpenRouter)',
    desc: 'Audits local TypeScript, React, Next.js, and API files for secrets, XSS/SQLi risks, async bugs, and dead handlers.',
    code: 'node packages/cli/dist/index.js review . --ai',
  },
  {
    flag: '--local-only',
    title: 'Zero Telemetry Local Audit',
    desc: 'Runs Playwright completely on your machine without uploading anything to the cloud.',
    code: 'node packages/cli/dist/index.js scan http://localhost:3000 --local-only',
  },
  {
    flag: '--stress',
    title: 'Local Stress Chaos Mode',
    desc: 'Tests double-click stability, edge string inputs, and SPA back/forward navigation (localhost/staging only).',
    code: 'node packages/cli/dist/index.js scan http://localhost:3000 --stress',
  },
  {
    flag: '--repo .',
    title: 'Source File Correlation & Patch Diffs',
    desc: 'Maps runtime errors, slow API routes, and missing alt attributes to exact files and exports reviewable patches.',
    code: 'node packages/cli/dist/index.js scan http://localhost:3000 --repo . --patch-out probe-fixes.patch',
  },
  {
    flag: '--storage-state',
    title: 'Authenticated Session Testing',
    desc: 'Pass Playwright storageState cookies locally so authenticated dashboards can be inspected safely.',
    code: 'node packages/cli/dist/index.js scan http://localhost:3000 --storage-state ./auth.json --repo .',
  },
  {
    flag: '--upload',
    title: 'Upload Report & Screenshots to Workspace',
    desc: 'Sends sanitized audit findings and viewport captures directly into your Neon PostgreSQL workspace.',
    code: 'node packages/cli/dist/index.js scan http://localhost:3000 --no-ai --upload http://localhost:3000',
  },
];

interface PairingSession {
  id: string;
  code: string;
  machineName: string;
  status: 'pending' | 'paired';
  token?: string;
  createdAt: string;
  expiresAt: string;
}

function CliInner() {
  const searchParams = useSearchParams();
  const initialCode = searchParams?.get('code')?.toUpperCase().trim() ?? '';

  const [session, setSession] = useState<PairingSession | null>(null);
  const [lookupCode, setLookupCode] = useState(initialCode);
  const [pairingBusy, setPairingBusy] = useState(false);

  useEffect(() => {
    if (!initialCode) return;
    fetch(`/api/cli/session?code=${encodeURIComponent(initialCode)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { session?: PairingSession } | null) => {
        if (d?.session) setSession(d.session);
      })
      .catch(() => {});
  }, [initialCode]);

  async function generateCode() {
    setPairingBusy(true);
    try {
      const res = await fetch('/api/cli/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceName: 'developer-workstation' }),
      });
      const d = (await res.json()) as { session?: PairingSession };
      if (!res.ok || !d.session) throw new Error('Could not generate code');
      setSession(d.session);
      setLookupCode(d.session.code);
      toast.success(`Generated pairing code ${d.session.code}`);
    } catch {
      toast.error('Failed to initiate CLI pairing session');
    } finally {
      setPairingBusy(false);
    }
  }

  async function approveCode(codeToApprove: string) {
    if (!codeToApprove) return;
    setPairingBusy(true);
    try {
      const res = await fetch('/api/cli/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', code: codeToApprove }),
      });
      const d = (await res.json()) as { session?: PairingSession; message?: string };
      if (!res.ok || !d.session) {
        toast.error(d.message ?? 'Pairing code expired or unknown');
        return;
      }
      setSession(d.session);
      toast.success(`Device ${d.session.code} paired cleanly`);
    } catch {
      toast.error('Approval request failed');
    } finally {
      setPairingBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-foreground">
            CLI &amp; Code Fixer
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Inspect <code className="rounded bg-secondary px-1 py-0.5 font-mono text-xs text-foreground">localhost</code> behind firewalls with zero public tunnels, review local source code cleanly, and pair device sessions.
          </p>
        </div>
        <a
          href="/app/code-review"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-secondary px-3 text-xs font-medium text-foreground transition hover:bg-tertiary"
        >
          <FileCode2 className="size-3.5 text-primary" />
          Open Web Code Reviewer
        </a>
      </div>

      {/* Live Device Pairing + Terminal Intro */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel className="rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                <KeyRound className="size-4 text-primary" /> Device Pairing (<code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs">probe login</code>)
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Generate or approve a <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[11px]">PROBE-XXXX</code> pairing code (15-minute expiration) to link <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[11px]">~/.probe/credentials.json</code> for authenticated uploads.
              </p>
            </div>
            <span
              className={cn(
                'rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold',
                session?.status === 'paired'
                  ? 'border-success/30 bg-success/10 text-success'
                  : session?.status === 'pending'
                    ? 'border-warning/30 bg-warning/10 text-warning'
                    : 'border-border bg-secondary text-muted-foreground'
              )}
            >
              {session ? session.status.toUpperCase() : 'DISCONNECTED'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
              placeholder="PROBE-XXXX"
              className="h-9 w-40 rounded-md border border-input bg-background px-3 font-mono text-xs uppercase text-foreground outline-hidden focus:border-ring"
            />
            <Button
              type="button"
              variant="outline"
              disabled={pairingBusy}
              onClick={generateCode}
              className="h-9 text-xs"
            >
              <RefreshCw className={cn('size-3.5', pairingBusy && 'animate-spin')} /> Generate Code
            </Button>
            <Button
              type="button"
              disabled={pairingBusy || !lookupCode.trim()}
              onClick={() => approveCode(lookupCode.trim())}
              className="h-9 bg-primary text-xs text-primary-foreground"
            >
              <CheckCircle2 className="size-3.5" /> Approve Device
            </Button>
          </div>

          {session && (
            <div className="rounded-lg border border-border bg-secondary/50 p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                <span className="font-semibold text-foreground">Code: {session.code}</span>
                <span className="text-muted-foreground">Expires in 15m ({new Date(session.expiresAt).toLocaleTimeString()})</span>
              </div>
              {session.status === 'paired' ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-success font-medium">
                    Device paired. Subsequent CLI scans against this origin automatically authenticate uploads.
                  </p>
                  {session.token && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(session.token!);
                        toast.success('Copied CLI Bearer token');
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-success/30 bg-background px-2 py-1 font-mono text-[10.5px] text-foreground"
                    >
                      <ClipboardCopy className="size-3" /> Copy Token
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-[11px] text-foreground">
                    node packages/cli/dist/index.js login http://localhost:3000
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText('node packages/cli/dist/index.js login http://localhost:3000');
                      toast.success('Copied login command');
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-border bg-background px-2 py-1 font-mono text-[11px]"
                  >
                    <ClipboardCopy className="size-3" /> Copy
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Installation Tabs */}
          <div className="pt-2 border-t border-border space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">1. Run Locally (Zero npm Publish Required)</p>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-600 dark:text-amber-400">
                @probe/cli unpublished on npm — use local tab
              </span>
            </div>
            <Tabs defaultValue="local">
              <TabsList>
                {INSTALL.map((i) => (
                  <TabsTrigger key={i.id} value={i.id}>
                    {i.id}
                  </TabsTrigger>
                ))}
              </TabsList>
              {INSTALL.map((i) => (
                <TabsContent key={i.id} value={i.id}>
                  <CodeBlock code={i.command} label="Terminal" />
                </TabsContent>
              ))}
            </Tabs>
          </div>
        </Panel>

        <div className="space-y-4">
          <TerminalDemo />
          <Panel className="rounded-xl p-5 space-y-3">
            <h3 className="text-[15px] font-semibold text-foreground">Localhost &amp; Privacy Guarantees</h3>
            <ul className="space-y-3 text-xs text-muted-foreground">
              <li className="flex gap-2.5">
                <Laptop className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  <strong className="text-foreground">Zero public tunnels required.</strong> Chromium launches locally inside your dev environment so localhost stays completely private.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Lock className="mt-0.5 size-4 shrink-0 text-success" />
                <span>
                  <strong className="text-foreground">Sensitive env files excluded.</strong> Repo mapping ignores <code className="font-mono text-[11px]">.env*</code> and keys locally and never uploads full source repositories.
                </span>
              </li>
              <li className="flex gap-2.5">
                <FileCode2 className="mt-0.5 size-4 shrink-0 text-foreground" />
                <span>
                  <strong className="text-foreground">Developer approval for apply.</strong> Unified patches write only via <code className="font-mono text-[11px]">--patch-out</code> or explicit interactive TTY confirmation.
                </span>
              </li>
            </ul>
          </Panel>
        </div>
      </div>

      {/* Supported CLI Commands & Flags Reference */}
      <section className="space-y-3">
        <div>
          <h3 className="text-[15px] font-semibold text-foreground">CLI Command &amp; Flag Reference</h3>
          <p className="text-xs text-muted-foreground">Verified supported options implemented in <code className="rounded bg-secondary px-1 py-0.5 font-mono text-[11px]">@probe/cli</code>.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {FLAG_EXAMPLES.map((item) => (
            <Panel key={item.flag} className="rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-primary">{item.flag}</span>
                <span className="text-xs font-medium text-foreground">{item.title}</span>
              </div>
              <p className="text-xs text-muted-foreground">{item.desc}</p>
              <CodeBlock code={item.code} label="Terminal" />
            </Panel>
          ))}
        </div>
      </section>

      {/* GitHub Actions CI PR Quality Gate */}
      <section className="space-y-3">
        <div>
          <h3 className="text-[15px] font-semibold text-foreground">GitHub Actions PR Quality Gate</h3>
          <p className="text-xs text-muted-foreground">
            Run automated code review on changed PR files and verify your preview deployment before merging.
          </p>
        </div>
        <Panel className="rounded-xl p-5">
          <CodeBlock
            label=".github/workflows/probe-qa.yml"
            code={`name: Probe Pre-Flight QA
on: [pull_request]
jobs:
  probe:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx @probe/cli review . --changed --fail-on critical
      - run: npx @probe/cli scan \${{ vars.PREVIEW_URL }} --fail-on critical --no-ai`}
          />
        </Panel>
      </section>
    </div>
  );
}

export default function CliPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Loading CLI setup...</div>}>
      <CliInner />
    </Suspense>
  );
}
