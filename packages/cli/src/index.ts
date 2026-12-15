#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { validateTargetUrl, type ExecutionMode, type Issue } from '@probe/schemas';
import { runProbeScan } from '@probe/runner';
import { buildCopyFixPrompt, normalizeAndScore } from '@probe/scoring';
import { analyzeScreenshotWithGemini } from '@probe/ai';

interface CliArgs {
  command: 'scan' | 'help';
  url?: string;
  localOnly: boolean;
  noAi: boolean;
  output?: string;
  upload?: string;
  failOn: 'critical' | 'warning' | 'none';
  maxActions: number;
  maxPages: number;
}

function parseArgs(argv: string[]): CliArgs {
  const args = argv.slice(2);
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    return { command: 'help', localOnly: false, noAi: false, failOn: 'none', maxActions: 18, maxPages: 3 };
  }

  let url: string | undefined;
  let localOnly = false;
  let noAi = false;
  let output: string | undefined;
  let upload: string | undefined;
  let failOn: CliArgs['failOn'] = 'none';
  let maxActions = 18;
  let maxPages = 3;

  const start = args[0] === 'scan' ? 1 : 0;
  for (let i = start; i < args.length; i++) {
    const a = args[i];
    if (!a) continue;
    if (a === '--local-only') {
      localOnly = true;
    } else if (a === '--no-ai') {
      noAi = true;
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

  return { command: 'scan', url, localOnly, noAi, output, upload, failOn, maxActions, maxPages };
}

function printHelp(): void {
  console.log(`
Probe CLI — Find what breaks before your users do.

Usage:
  probe scan <url> [options]

Options:
  --local-only            Run locally with zero telemetry uploaded
  --no-ai                 Skip Gemini visual critique even if GEMINI_API_KEY is set
  --output <file.json>    Write full JSON report to disk
  --upload <apiBaseUrl>   Upload report & screenshots to Probe dashboard
  --max-actions <n>       Max live bot mouse clicks/probes (default: 18)
  --max-pages <n>         Max same-origin pages crawled (default: 3)
  --fail-on <level>       Exit non-zero on critical | warning | none (default: none)
  -h, --help              Show help
`);
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv);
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

  const check = validateTargetUrl(parsed.url, mode);
  if (!check.ok) {
    console.error(`Error [${check.code}]: ${check.message}`);
    process.exit(1);
  }

  console.log(`\nProbe™ CLI  •  mode=${mode}  •  target=${check.url}\n`);
  const evidence = await runProbeScan({
    targetUrl: check.url,
    executionMode: mode,
    captureScreenshots: true,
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
  if (!parsed.noAi && !parsed.localOnly && process.env.GEMINI_API_KEY) {
    console.log('  [ 95%] Running grounded Gemini Visual Critic...');
    for (const vp of evidence.viewportMetrics) {
      if (!vp.screenshotBase64 || (vp.viewport !== 'desktop' && vp.viewport !== 'mobile')) continue;
      try {
        const ai = await analyzeScreenshotWithGemini({
          url: evidence.targetUrl,
          viewport: `${vp.viewport} (${vp.width}×${vp.height})`,
          domFacts: {
            overflowX: vp.overflowX,
            brokenImages: vp.brokenImages.length,
            smallTapTargets: vp.smallTapTargets,
          },
          screenshotBase64: vp.screenshotBase64,
        });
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
      } catch {
        // AI critic failure does not abort deterministic report
      }
    }
  }

  const report = normalizeAndScore(runId, evidence, { aiIssues });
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
      console.log(`  [${iss.severity.toUpperCase()}] ${iss.title}`);
    }
  }

  if (parsed.output) {
    const outPath = path.resolve(process.cwd(), parsed.output);
    await fs.writeFile(outPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(`\nSaved JSON report → ${outPath}`);
  }

  if (parsed.upload && !parsed.localOnly) {
    const endpoint = `${parsed.upload.replace(/\/$/, '')}/api/cli/telemetry`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report, screenshots }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`\nUpload failed (${res.status}): ${errText}`);
    } else {
      const payload = (await res.json()) as { reportUrl?: string; storage?: string };
      console.log(`\nUploaded (${payload.storage ?? 'ok'}) → ${parsed.upload.replace(/\/$/, '')}${payload.reportUrl ?? ''}`);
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
