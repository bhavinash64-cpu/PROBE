#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { validateTargetUrl, type ExecutionMode, type Issue } from '@probe/schemas';
import { runProbeScan } from '@probe/runner';
import { buildCopyFixPrompt, normalizeAndScore } from '@probe/scoring';
import { analyzeScreenshotWithVision } from '@probe/ai';
import { reviewSourceDirectory } from '@probe/reviewer';
import { clearCliCredentials, loadCliCredentials, saveCliCredentials } from './credentials.js';
import { applyProposalsWithApproval, formatPatchBundle, mapIssuesToLocalRepo } from './repo-fixer.js';

interface CliArgs {
  command: 'scan' | 'review' | 'login' | 'logout' | 'help';
  url?: string;
  localOnly: boolean;
  noAi: boolean;
  stress: boolean;
  apply: boolean;
  approveLocal: boolean;
  aiReview: boolean;
  changedOnly: boolean;
  jsonOut: boolean;
  patchOut?: string;
  storageState?: string;
  repo?: string;
  output?: string;
  upload?: string;
  failOn: 'critical' | 'warning' | 'none';
  maxActions: number;
  maxPages: number;
}

function parseArgs(argv: string[]): CliArgs {
  const args = argv.slice(2);
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    return {
      command: 'help',
      localOnly: false,
      noAi: false,
      stress: false,
      apply: false,
      approveLocal: false,
      aiReview: false,
      changedOnly: false,
      jsonOut: false,
      failOn: 'none',
      maxActions: 18,
      maxPages: 3,
    };
  }

  let command: CliArgs['command'] = 'scan';
  let start = 0;
  if (args[0] === 'login') {
    command = 'login';
    start = 1;
  } else if (args[0] === 'logout') {
    command = 'logout';
    start = 1;
  } else if (args[0] === 'review') {
    command = 'review';
    start = 1;
  } else if (args[0] === 'scan') {
    start = 1;
  }

  let url: string | undefined;
  let localOnly = false;
  let noAi = false;
  let stress = false;
  let apply = false;
  let approveLocal = false;
  let aiReview = false;
  let changedOnly = false;
  let jsonOut = false;
  let patchOut: string | undefined;
  let storageState: string | undefined;
  let repo: string | undefined;
  let output: string | undefined;
  let upload: string | undefined;
  let failOn: CliArgs['failOn'] = 'none';
  let maxActions = 18;
  let maxPages = 3;

  for (let i = start; i < args.length; i++) {
    const a = args[i];
    if (!a) continue;
    if (a === '--local-only') {
      localOnly = true;
    } else if (a === '--no-ai') {
      noAi = true;
    } else if (a === '--stress') {
      stress = true;
    } else if (a === '--apply') {
      apply = true;
    } else if (a === '--approve-local') {
      approveLocal = true;
    } else if (a === '--ai') {
      aiReview = true;
    } else if (a === '--changed' || a === '--diff') {
      changedOnly = true;
    } else if (a === '--json') {
      jsonOut = true;
    } else if (a === '--patch-out' && args[i + 1]) {
      patchOut = args[++i];
    } else if (a === '--storage-state' && args[i + 1]) {
      storageState = args[++i];
    } else if (a === '--repo' && args[i + 1]) {
      repo = args[++i];
    } else if (a === '--output' && args[i + 1]) {
      output = args[++i];
    } else if (a === '--upload' && args[i + 1]) {
      upload = args[++i];
    } else if (a === '--max-actions' && args[i + 1]) {
      const n = Number(args[++i]);
      if (Number.isFinite(n) && n > 0 && n <= 40) maxActions = Math.floor(n);
    } else if (a === '--max-pages' && args[i + 1]) {
      const n = Number(args[++i]);
      if (Number.isFinite(n) && n > 0 && n <= 10) maxPages = Math.floor(n);
    } else if (a === '--fail-on' && args[i + 1]) {
      const val = args[++i];
      if (val === 'critical' || val === 'warning' || val === 'none') failOn = val;
    } else if (!a.startsWith('-') && !url) {
      url = a;
    }
  }

  return { command, url, localOnly, noAi, stress, apply, approveLocal, aiReview, changedOnly, jsonOut, patchOut, storageState, repo, output, upload, failOn, maxActions, maxPages };
}

function printHelp(): void {
  console.log(`
Probe CLI — Find what breaks before your users do.

Usage:
  probe scan <url> [options]
  probe review [dir] [--changed] [--ai] [--json]
  probe login [apiBaseUrl] [--approve-local]
  probe logout

Options:
  --local-only              Run locally with zero telemetry uploaded
  --stress                  Enable Stress Mode on localhost/local_only (double-click, input edge strings, history checks)
  --storage-state <file>    Path to Playwright storageState auth JSON (local/staging only)
  --repo <dir>              Map detected issues to local source files/lines + unified diff hints (read-only)
  --patch-out <file.patch>  Write proposed unified diffs to a .patch file without modifying source
  --apply                   Interactively prompt [y/N] to apply deterministic fixes in --repo (requires TTY)
  --no-ai                   Skip NVIDIA/OpenRouter visual critique
  --output <file.json>      Write full JSON report to disk
  --upload <apiBaseUrl>     Upload report & screenshots to Probe dashboard
  --max-actions <n>         Max live bot mouse clicks/probes (default: 18)
  --max-pages <n>           Max same-origin pages crawled (default: 3)
  --fail-on <level>         Exit non-zero on critical | warning | none (default: none)
  -h, --help                Show help
`);
}

async function runLogin(apiBaseInput: string, approveLocal: boolean): Promise<void> {
  const apiBaseUrl = apiBaseInput.replace(/\/$/, '');
  const createRes = await fetch(`${apiBaseUrl}/api/cli/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ machineName: os.hostname() }),
  });
  if (!createRes.ok) {
    throw new Error(`Failed to initiate device pairing (${createRes.status}).`);
  }
  const { session } = (await createRes.json()) as {
    session: { code: string; status: string; token?: string };
  };

  console.log(`\nProbe CLI Device Pairing`);
  console.log(`  Pairing Code : ${session.code}`);
  console.log(`  Approve URL  : ${apiBaseUrl}/app/cli?code=${session.code}`);

  if (approveLocal) {
    const approveRes = await fetch(`${apiBaseUrl}/api/cli/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve', code: session.code }),
    });
    if (!approveRes.ok) {
      throw new Error(`Auto-approval failed (${approveRes.status}).`);
    }
  } else {
    console.log(`  Waiting up to 120s for browser approval...`);
  }

  let pairedToken = '';
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const pollRes = await fetch(`${apiBaseUrl}/api/cli/session?code=${encodeURIComponent(session.code)}`);
    if (pollRes.ok) {
      const data = (await pollRes.json()) as {
        session: { status: string; token?: string };
      };
      if (data.session.status === 'paired' && data.session.token) {
        pairedToken = data.session.token;
        break;
      }
    }
    await new Promise((r) => setTimeout(r, approveLocal ? 100 : 2_000));
  }

  if (!pairedToken) {
    throw new Error('Device pairing timed out before approval.');
  }

  const savedAt = await saveCliCredentials({
    apiBaseUrl,
    token: pairedToken,
    code: session.code,
    machineName: os.hostname(),
    approvedAt: new Date().toISOString(),
  });
  console.log(`\nPaired cleanly! Credentials saved (${savedAt}).\n`);
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv);
  if (parsed.command === 'logout') {
    const removed = await clearCliCredentials();
    console.log(removed ? 'Logged out and cleared local Probe credentials.' : 'No local Probe credentials found.');
    return;
  }
  if (parsed.command === 'login') {
    await runLogin(parsed.url ?? 'http://localhost:3000', parsed.approveLocal);
    return;
  }
  if (parsed.command === 'review') {
    const targetDir = path.resolve(process.cwd(), parsed.url ?? '.');
    let onlyFiles: string[] | undefined;
    if (parsed.changedOnly) {
      try {
        const rawStatus = execFileSync('git', ['status', '--porcelain', '-u'], {
          cwd: targetDir,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        const changed = rawStatus
          .split(/\r?\n/)
          .map((line) => line.slice(3).trim().replace(/^"(.*)"$/, '$1'))
          .map((entry) => (entry.includes(' -> ') ? entry.split(' -> ')[1] ?? entry : entry))
          .filter(Boolean);
        onlyFiles = changed;
      } catch {
        onlyFiles = undefined;
      }
      if (onlyFiles && onlyFiles.length === 0) {
        const emptyReport = {
          id: 'rev_clean_tree',
          targetName: path.basename(targetDir),
          reviewedAt: new Date().toISOString(),
          durationMs: 0,
          filesScanned: 0,
          linesScanned: 0,
          overallScore: 100,
          categoryScores: [],
          summary: 'No uncommitted changes detected by git.',
          aiProviderUsed: 'skipped',
          aiTokens: 0,
          findings: [],
        };
        console.log(parsed.jsonOut ? JSON.stringify(emptyReport, null, 2) : 'Probe Code Review: working tree is clean (0 changed files).');
        return;
      }
    }
    const rev = await reviewSourceDirectory(targetDir, { aiReview: parsed.aiReview, onlyFiles });
    if (parsed.jsonOut) {
      console.log(JSON.stringify(rev, null, 2));
    } else {
      console.log(`\nProbe Code Review  •  ${rev.targetName} (${rev.filesScanned} files, ${rev.linesScanned} lines)`);
      console.log(`  Code Health Score : ${rev.overallScore}/100 (${rev.findings.length} finding(s))`);
      if (rev.scoreCapApplied) console.log(`  Score Cap         : ${rev.scoreCapApplied}`);
      for (const f of rev.findings.slice(0, 15)) {
        console.log(`  [${f.severity.toUpperCase()}] ${f.filePath}:${f.line} — ${f.title}`);
      }
      if (parsed.output) {
        await fs.writeFile(path.resolve(process.cwd(), parsed.output), JSON.stringify(rev, null, 2), 'utf8');
      }
    }
    const hasCrit = rev.findings.some((f) => f.severity === 'critical');
    const hasWarn = rev.findings.some((f) => f.severity === 'warning');
    if (parsed.failOn === 'critical' && hasCrit) process.exit(1);
    if (parsed.failOn === 'warning' && (hasCrit || hasWarn)) process.exit(1);
    return;
  }
  if (parsed.command === 'help' || !parsed.url) {
    printHelp();
    process.exit(parsed.command === 'help' ? 0 : 1);
  }

  const isLocalTarget = /localhost|127\.0\.0\.1|\[::1\]/i.test(parsed.url);
  const mode: ExecutionMode = parsed.localOnly
    ? 'local_only'
    : isLocalTarget
      ? 'local_dev'
      : 'safe_cloud';

  if (parsed.stress && mode === 'safe_cloud') {
    console.error('Refused: --stress mode is restricted to localhost / --local-only targets to protect public apps.');
    process.exit(1);
  }

  const check = validateTargetUrl(parsed.url, mode);
  if (!check.ok) {
    console.error(`Error [${check.code}]: ${check.message}`);
    process.exit(1);
  }

  console.log(`\nProbe™ CLI  •  mode=${mode}${parsed.stress ? ' (STRESS)' : ''}  •  target=${check.url}\n`);
  const evidence = await runProbeScan({
    targetUrl: check.url,
    executionMode: mode,
    captureScreenshots: true,
    stressMode: parsed.stress,
    storageStatePath: parsed.storageState ? path.resolve(process.cwd(), parsed.storageState) : undefined,
    maxActions: parsed.maxActions,
    maxPages: parsed.maxPages,
    onProgress: (ev) => {
      console.log(`  [${String(ev.progress).padStart(3)}%] ${ev.message}`);
    },
  });

  if (evidence.status === 'blocked_bot_protection') {
    console.error(`\nBlocked by bot protection: ${evidence.blockedReason ?? 'Unknown challenge'}`);
    console.error('Tip: Run Probe locally against localhost or allowlist ProbeQA-Bot/1.0 on staging.');
    process.exit(2);
  }

  const runId = `cli_${crypto.randomBytes(6).toString('hex')}`;
  const aiIssues: Issue[] = [];
  let aiTokens = 0;

  if (!parsed.noAi && !parsed.localOnly && (process.env.NVIDIA_API_KEY || process.env.OPENROUTER_API_KEY)) {
    console.log('  [ 95%] Running grounded AI Visual Critic (OpenRouter / NVIDIA)...');
    for (const vp of evidence.viewportMetrics) {
      if (!vp.screenshotBase64 || (vp.viewport !== 'desktop' && vp.viewport !== 'mobile')) continue;
      const ai = await analyzeScreenshotWithVision({
        url: evidence.targetUrl,
        viewport: `${vp.viewport} (${vp.width}×${vp.height})`,
        domFacts: {
          overflowX: vp.overflowX,
          brokenImages: vp.brokenImages.length,
          smallTapTargets: vp.smallTapTargets,
        },
        screenshotBase64: vp.screenshotBase64,
      });
      aiTokens += ai.inputTokens + ai.outputTokens;
      if (ai.skippedReason && !ai.critique) {
        console.log(`         (${vp.viewport} AI skipped: ${ai.skippedReason})`);
      }
      if (ai.critique) {
        ai.critique.issues.forEach((item, idx) => {
          aiIssues.push({
            id: `ai_${vp.viewport}_${idx}`,
            category: 'ui_ux',
            severity: item.severity,
            title: item.title,
            description: item.description,
            url: evidence.targetUrl,
            viewport: vp.viewport,
            timestamp: evidence.completedAt,
            confidence: item.confidence,
            source: 'ai_grounded',
            evidence: [{ type: 'screenshot', summary: item.evidenceSummary }],
            suggestedFix: item.suggestedFix,
            copyFixPrompt: buildCopyFixPrompt({
              title: item.title,
              severity: item.severity,
              url: evidence.targetUrl,
              viewport: `${vp.width}×${vp.height}`,
              evidenceSummary: item.evidenceSummary,
              suggestedFix: item.suggestedFix,
            }),
          });
        });
      }
    }
  }

  const report = normalizeAndScore(runId, evidence, { aiIssues });

  if (parsed.repo) {
    const repoAbs = path.resolve(process.cwd(), parsed.repo);
    const { mappedIssues, proposals } = await mapIssuesToLocalRepo(repoAbs, report.issues);
    report.issues = mappedIssues;
    if (proposals.length > 0) {
      console.log(`\nLocal Code Fixer (${proposals.length} file hint(s) mapped read-only):`);
      for (const p of proposals.slice(0, 6)) {
        console.log(`  • ${p.location.filePath}:${p.location.startLine ?? 1} — ${p.issueTitle}`);
      }
      if (parsed.patchOut) {
        const patchAbs = path.resolve(process.cwd(), parsed.patchOut);
        await fs.writeFile(patchAbs, formatPatchBundle(proposals), 'utf8');
        console.log(`  → Wrote unified patch proposals to ${patchAbs}`);
      }
      if (parsed.apply) {
        if (!process.stdin.isTTY) {
          console.log('  → Skipped --apply (non-interactive shell; explicit TTY [y/N] confirmation required).');
        } else {
          const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
          try {
            const { applied, skipped } = await applyProposalsWithApproval(repoAbs, proposals, async (p) => {
              console.log(`\nProposed patch for ${p.location.filePath}:\n${p.unifiedDiffHint}`);
              const ans = await rl.question('Apply this change? [y/N] ');
              return /^y(?:es)?$/i.test(ans.trim());
            });
            console.log(`  → Applied ${applied.length} patch(es), skipped ${skipped.length}.`);
          } finally {
            rl.close();
          }
        }
      }
    }
  }

  const screenshots = evidence.viewportMetrics
    .filter((vp): vp is typeof vp & { screenshotBase64: string } => Boolean(vp.screenshotBase64))
    .map((vp, idx) => ({
      id: `art_${runId}_${vp.viewport}_${idx}`,
      viewport: vp.viewport,
      mimeType: 'image/jpeg' as const,
      base64: vp.screenshotBase64,
    }));

  if (screenshots.length > 0) {
    report.artifacts = screenshots.map((s) => ({
      id: s.id,
      type: 'screenshot_webp',
      storageKey: `/api/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(s.id)}`,
      viewport: s.viewport,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    }));
  }

  console.log(`\n────────────────────────────────────────────────────`);
  console.log(`  Overall Score : ${report.overallScore ?? 'N/A'} / 100`);
  if (report.scoreCapApplied) console.log(`  Score Cap     : ${report.scoreCapApplied}`);
  console.log(`  Pages Crawled : ${evidence.pagesVisited.length}`);
  console.log(`  Bot Actions   : ${evidence.actionsExecuted.length} (${evidence.deadControls.length} dead button(s))`);
  console.log(`  AI Tokens     : ${aiTokens}`);
  console.log(`  Issues Found  : ${report.issues.length}`);
  console.log(`  Duration      : ${(evidence.durationMs / 1000).toFixed(1)}s`);
  console.log(`────────────────────────────────────────────────────`);

  for (const cat of report.categoryScores) {
    const val = cat.score === null ? 'Not Tested' : `${cat.score}/100`;
    console.log(`  ${cat.category.padEnd(14)} ${val}`);
  }

  if (report.issues.length > 0) {
    console.log(`\nTop Issues:`);
    for (const iss of report.issues.slice(0, 10)) {
      const loc = iss.sourceLocation ? ` [${iss.sourceLocation.filePath}:${iss.sourceLocation.startLine ?? 1}]` : '';
      console.log(`  [${iss.severity.toUpperCase()}] ${iss.title}${loc}`);
    }
  }

  if (parsed.output) {
    const outPath = path.resolve(process.cwd(), parsed.output);
    await fs.writeFile(outPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(`\nSaved JSON report → ${outPath}`);
  }

  const creds = !parsed.localOnly ? await loadCliCredentials() : null;
  const uploadTarget = parsed.upload ?? (!parsed.localOnly && creds ? creds.apiBaseUrl : undefined);
  if (uploadTarget && !parsed.localOnly) {
    const cleanBase = uploadTarget.replace(/\/$/, '');
    const endpoint = `${cleanBase}/api/cli/telemetry`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (creds && cleanBase === creds.apiBaseUrl.replace(/\/$/, '')) {
      headers.Authorization = `Bearer ${creds.token}`;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ report, screenshots }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`\nUpload failed (${res.status}): ${errText}`);
    } else {
      const payload = (await res.json()) as { reportUrl?: string; storage?: string };
      console.log(`\nUploaded (${payload.storage ?? 'ok'}) → ${cleanBase}${payload.reportUrl ?? ''}`);
    }
  }

  const hasCritical = report.issues.some((i) => i.severity === 'critical');
  const hasWarning = report.issues.some((i) => i.severity === 'warning');
  if (parsed.failOn === 'critical' && hasCritical) process.exit(1);
  if (parsed.failOn === 'warning' && (hasCritical || hasWarning)) process.exit(1);
}

main().catch((err) => {
  console.error('Probe CLI failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
