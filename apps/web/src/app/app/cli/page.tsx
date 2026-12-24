'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Check,
  ClipboardCopy,
  FileCode2,
  Laptop,
  Lock,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';

import { CodeBlock, Panel, ScoreRing } from '@/components/probe/primitives';
import { TerminalDemo } from '@/components/probe/terminal-demo';
import { copyTextReliable } from '@/lib/probe/clipboard';
import { stripScheme, formatDateTime } from '@/lib/probe/format';
import { useWorkspaceHealth, useWorkspaceRuns } from '@/lib/probe/queries';
import { cn } from '@/lib/utils';

const LOCALHOST_PRESETS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://localhost:4321',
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

function CliInner() {
  const [targetUrl, setTargetUrl] = useState('http://localhost:3000');
  const [includeRepo, setIncludeRepo] = useState(true);
  const [stressMode, setStressMode] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);
  const [writePatch, setWritePatch] = useState(false);
  const [copied, setCopied] = useState(false);

  const { data: health = null } = useWorkspaceHealth();
  const { data: runs = [] } = useWorkspaceRuns();

  const recentLocalRuns = useMemo(
    () =>
      runs
        .filter((r) => r.executionMode !== 'safe_cloud' || /localhost|127\.0\.0\.1/i.test(r.targetUrl))
        .slice(0, 4),
    [runs]
  );

  const generatedCommand = useMemo(() => {
    const cleanTarget = targetUrl.trim() || 'http://localhost:3000';
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const parts = ['node packages/cli/dist/index.js scan', cleanTarget];
    if (stressMode) parts.push('--stress');
    if (includeRepo) parts.push('--repo .');
    if (writePatch) parts.push('--patch-out probe-fixes.patch');
    if (localOnly) parts.push('--local-only');
    else parts.push(`--no-ai --upload ${origin}`);
    return parts.join(' ');
  }, [targetUrl, includeRepo, stressMode, localOnly, writePatch]);

  async function copyCommand() {
    const ok = await copyTextReliable(generatedCommand);
    if (ok) {
      setCopied(true);
      toast.success('Copied runnable CLI command');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error('Clipboard copy blocked');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-foreground">
            CLI &amp; Localhost Runner
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Inspect <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">localhost</code> behind firewalls with zero public tunnels, map errors to local code, and stream results cleanly.
          </p>
        </div>
        <Link
          href="/app?mode=code"
          className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-xs font-medium text-foreground transition hover:border-primary/45 hover:text-primary"
        >
          <FileCode2 className="size-3.5 text-primary" />
          Open Code Reviewer
        </Link>
      </div>

      {/* Interactive Localhost Command Builder + Live Preview */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Panel className="rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                <Terminal className="size-4" />
              </span>
              <div>
                <h3 className="text-[15px] font-semibold text-foreground">
                  Localhost Command Builder
                </h3>
                <p className="text-xs text-muted-foreground">
                  Builds the exact CLI command for your local server — no npm publish needed.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-foreground">
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  health?.database === 'connected' ? 'bg-success' : 'bg-warning'
                )}
              />
              {health?.database === 'connected' ? 'Upload Sync Ready' : 'Offline Ready'}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {LOCALHOST_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetUrl(preset)}
                  className={cn(
                    'cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors',
                    targetUrl === preset
                      ? 'border-primary bg-primary/10 font-semibold text-primary'
                      : 'border-border bg-secondary/50 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {preset.replace('http://', '')}
                </button>
              ))}
            </div>

            <input
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="http://localhost:3000"
              aria-label="Local target URL"
              className="h-10 w-full rounded-xl border border-border-strong/75 bg-background px-3.5 font-mono text-xs text-foreground outline-hidden focus:border-primary"
            />
          </div>

          {/* Toggleable Real CLI Flags */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: '--repo .', hint: 'Map source files', checked: includeRepo, toggle: () => setIncludeRepo((v) => !v) },
              { label: '--stress', hint: 'Chaos clicks', checked: stressMode, toggle: () => setStressMode((v) => !v) },
              { label: '--patch-out', hint: 'Save .patch', checked: writePatch, toggle: () => setWritePatch((v) => !v) },
              { label: '--local-only', hint: 'Zero upload', checked: localOnly, toggle: () => setLocalOnly((v) => !v) },
            ].map((flag) => (
              <button
                key={flag.label}
                type="button"
                onClick={flag.toggle}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors',
                  flag.checked
                    ? 'border-primary/60 bg-primary/8'
                    : 'border-border bg-secondary/40 hover:bg-secondary'
                )}
              >
                <p className={cn('font-mono text-[11px] font-semibold', flag.checked ? 'text-primary' : 'text-foreground')}>
                  {flag.label}
                </p>
                <p className="text-[10.5px] text-muted-foreground">{flag.hint}</p>
              </button>
            ))}
          </div>

          {/* Full Unclipped Command Output + Copy */}
          <div className="rounded-xl border border-border-strong/70 bg-secondary/70 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Run in project root
              </span>
              <button
                type="button"
                onClick={copyCommand}
                className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3 text-[11px] font-semibold text-primary-foreground hover:opacity-95"
              >
                {copied ? <Check className="size-3" /> : <ClipboardCopy className="size-3" />}
                {copied ? 'Copied' : 'Copy Command'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap break-all font-mono text-[12px] leading-relaxed text-foreground">
              {generatedCommand}
            </pre>
          </div>

          {/* Recent Local / CLI Runs */}
          {recentLocalRuns.length > 0 && (
            <div className="space-y-2 border-t border-border/70 pt-3">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Recent Localhost / CLI Runs
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {recentLocalRuns.map((run) => (
                  <Link
                    key={run.id}
                    href={`/app/reports/${encodeURIComponent(run.id)}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/60 px-3 py-2 hover:border-primary/45 transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ScoreRing score={run.overallScore} size={32} stroke={3} />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11.5px] font-medium text-foreground">
                          {stripScheme(run.targetUrl)}
                        </p>
                        <p className="truncate font-mono text-[9.5px] text-muted-foreground">
                          {formatDateTime(run.startedAt)}
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </Panel>

        <div className="space-y-4">
          <TerminalDemo />
          <Panel className="rounded-2xl p-5 space-y-3">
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
    <Suspense fallback={<div className="py-12 text-center text-xs text-muted-foreground">Loading CLI runner...</div>}>
      <CliInner />
    </Suspense>
  );
}
