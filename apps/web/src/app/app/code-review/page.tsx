'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { CodeReviewFinding, CodeReviewReport } from '@probe/reviewer';
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Code2,
  Download,
  FileCode2,
  FolderOpen,
  Globe,
  Laptop,
  Play,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import '@/lib/probe/desktop-bridge';
import { scoreTone } from '@/lib/probe/format';
import { usePreferences } from '@/lib/probe/preferences';
import { cn } from '@/lib/utils';

const SAMPLE_SNIPPET = `'use client';
import { useState } from 'react';

export function CheckoutCard() {
  const secret = process.env.STRIPE_SECRET_KEY;
  const [status, setStatus] = useState('idle');

  async function submitOrder() {
    try {
      const data = (await fetch('/api/checkout')).json();
      setStatus(String(data));
    } catch {}
  }

  return (
    <div className="p-4">
      <img src="/badge.png" />
      <button onClick={() => {}}>Pay Now</button>
    </div>
  );
}`;

const SEV_BADGE: Record<CodeReviewFinding['severity'], string> = {
  critical: 'border-destructive/30 bg-destructive/10 text-destructive',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  polish: 'border-border bg-secondary text-muted-foreground',
};

const HISTORY_KEY = 'probe-code-review-history-v1';

export default function CodeReviewPage() {
  const [prefs] = usePreferences();
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [recentReports, setRecentReports] = useState<CodeReviewReport[]>([]);

  useEffect(() => {
    setIsDesktopApp(Boolean(window.probeDesktop?.isDesktop));
    try {
      const raw = window.localStorage.getItem(HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CodeReviewReport[];
        if (Array.isArray(parsed)) setRecentReports(parsed.slice(0, 6));
      }
      const draftRaw = window.sessionStorage.getItem('probe_codereview_draft_v1');
      if (draftRaw) {
        window.sessionStorage.removeItem('probe_codereview_draft_v1');
        const draft = JSON.parse(draftRaw) as {
          mode?: 'directory' | 'github' | 'snippet';
          dirPath?: string;
          repoUrl?: string;
          code?: string;
          aiProvider?: 'auto' | 'openrouter' | 'nvidia';
        };
        if (draft.mode === 'github') {
          setMode('github');
          if (draft.repoUrl) setRepoUrl(draft.repoUrl);
        } else if (draft.mode === 'snippet') {
          setMode('snippet');
          if (draft.code) setSnippetCode(draft.code);
        } else if (draft.mode === 'directory') {
          setMode('directory');
          if (draft.dirPath) setDirPath(draft.dirPath);
        }
        if (draft.aiProvider) setAiProvider(draft.aiProvider);
      }
    } catch { /* ignore */ }
  }, []);

  const [mode, setMode] = useState<'directory' | 'github' | 'snippet'>('directory');
  const [dirPath, setDirPath] = useState('.');
  const [repoUrl, setRepoUrl] = useState('https://github.com/bhavinash64-cpu/PROBE');
  const [fileFilter, setFileFilter] = useState<string>('all');
  const [filename, setFilename] = useState('CheckoutCard.tsx');
  const [snippetCode, setSnippetCode] = useState(SAMPLE_SNIPPET);
  const [dragActive, setDragActive] = useState(false);
  const [aiReview, setAiReview] = useState(false);
  const [aiProvider, setAiProvider] = useState<'auto' | 'openrouter' | 'nvidia'>('auto');

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<CodeReviewReport | null>(null);
  const [sevFilter, setSevFilter] = useState<'all' | 'critical' | 'warning' | 'polish'>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [resolvedIds, setResolvedIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!report) {
      setResolvedIds([]);
      return;
    }
    try {
      const raw = window.localStorage.getItem(`probe-cr-triage-${report.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) {
          setResolvedIds(parsed);
          return;
        }
      }
      setResolvedIds([]);
    } catch {
      setResolvedIds([]);
    }
  }, [report]);

  function toggleResolved(findingId: string) {
    if (!report) return;
    setResolvedIds((prev) => {
      const next = prev.includes(findingId) ? prev.filter((x) => x !== findingId) : [...prev, findingId];
      try {
        window.localStorage.setItem(`probe-cr-triage-${report.id}`, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
  }

  async function handleBrowseDesktopFolder() {
    if (!window.probeDesktop) return;
    const picked = await window.probeDesktop.pickFolder();
    if (picked) {
      setDirPath(picked);
      toast.success(`Selected folder: ${picked}`);
    }
  }

  async function runReview() {
    setRunning(true);
    setError(null);
    try {
      let result: CodeReviewReport;
      if (mode === 'directory' && typeof window !== 'undefined' && window.probeDesktop?.isDesktop) {
        result = await window.probeDesktop.runCodeReview(dirPath.trim() || '.', {
          aiReview,
          aiProvider,
        });
      } else {
        const res = await fetch('/api/code-review', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            mode === 'directory'
              ? { mode: 'directory', dirPath: dirPath.trim() || '.', aiReview, aiProvider }
              : mode === 'github'
                ? { mode: 'github', repoUrl: repoUrl.trim(), aiReview, aiProvider }
                : { mode: 'snippet', filename: filename.trim() || 'snippet.tsx', code: snippetCode, aiReview, aiProvider }
          ),
        });
        const data = (await res.json()) as { report?: CodeReviewReport; message?: string };
        if (!res.ok || !data.report) {
          throw new Error(data.message ?? `Review failed (${res.status})`);
        }
        result = data.report;
      }
      setReport(result);
      setFileFilter('all');
      setSelectedId(result.findings[0]?.id ?? null);
      setRecentReports((prev) => {
        const next = [result, ...prev.filter((r) => r.id !== result.id)].slice(0, 6);
        try {
          window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch { /* ignore */ }
        return next;
      });
      toast.success(`Reviewed ${result.filesScanned} file(s) — Score ${result.overallScore}/100`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setRunning(false);
    }
  }

  const visibleFindings = useMemo(() => {
    if (!report) return [];
    const q = searchQuery.trim().toLowerCase();
    return report.findings.filter((f) => {
      if (sevFilter !== 'all' && f.severity !== sevFilter) return false;
      if (catFilter !== 'all' && f.category !== catFilter) return false;
      if (fileFilter !== 'all' && f.filePath !== fileFilter) return false;
      if (
        q &&
        !`${f.title} ${f.description} ${f.filePath} ${f.ruleId} ${f.snippet}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [report, sevFilter, catFilter, fileFilter, searchQuery]);

  const projectedScore = useMemo(() => {
    if (!report || resolvedIds.length === 0) return report?.overallScore ?? null;
    const remaining = report.findings.filter((f) => !resolvedIds.includes(f.id));
    let total = 0;
    for (const c of report.categoryScores) {
      let score = 100;
      for (const f of remaining) {
        if (f.category !== c.category) continue;
        score -= f.severity === 'critical' ? 24 : f.severity === 'warning' ? 9 : 3;
      }
      total += Math.max(0, Math.min(100, score)) * c.weight;
    }
    let next = Math.round(total);
    if (remaining.some((f) => f.category === 'security' && f.severity === 'critical') && next > 59) {
      next = 59;
    }
    return next;
  }, [report, resolvedIds]);

  const patchCount = useMemo(
    () => report?.findings.filter((f) => Boolean(f.unifiedDiff)).length ?? 0,
    [report]
  );

  function downloadUnifiedPatch() {
    if (!report) return;
    const patches = report.findings
      .filter((f): f is CodeReviewFinding & { unifiedDiff: string } => Boolean(f.unifiedDiff))
      .map((f) => `# ${f.title} (${f.filePath}:${f.line})\n${f.unifiedDiff}`);
    if (patches.length === 0) return;
    const blob = new Blob([patches.join('\n\n') + '\n'], { type: 'text/x-patch' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `probe-fixes-${report.id}.patch`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${patches.length} unified diff patch(es)`);
  }

  const selectedFinding =
    visibleFindings.find((f) => f.id === selectedId) ?? visibleFindings[0] ?? null;

  // Keyboard triage: J/K step through findings, C copies active Fix Prompt
  useEffect(() => {
    if (visibleFindings.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        const idx = Math.max(0, visibleFindings.findIndex((f) => f.id === selectedFinding?.id));
        const nextIdx =
          key === 'j'
            ? Math.min(visibleFindings.length - 1, idx + 1)
            : Math.max(0, idx - 1);
        setSelectedId(visibleFindings[nextIdx]!.id);
      } else if (key === 'c' && selectedFinding) {
        void navigator.clipboard.writeText(selectedFinding.copyFixPrompt);
        toast.success('Copied Code Review Fix Prompt');
      } else if (key === 'x' && selectedFinding) {
        toggleResolved(selectedFinding.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleFindings, selectedFinding, report]);

  async function handleDroppedFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 250_000) {
      toast.error('File too large for snippet mode (max 250KB). Use Directory mode for full repos.');
      return;
    }
    try {
      const content = await file.text();
      setMode('snippet');
      setFilename(file.name);
      setSnippetCode(content);
      toast.success(`Loaded ${file.name} (${content.split('\n').length} lines)`);
    } catch {
      toast.error('Could not read dropped file.');
    }
  }

  function downloadJson() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `probe-code-review-${report.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyAllCodeFixes() {
    if (!report || report.findings.length === 0) return;
    const text = [
      `Fix these verified code review findings on ${report.targetName} (Score: ${report.overallScore}/100):`,
      '',
      ...report.findings.slice(0, 15).map(
        (f, idx) =>
          `${idx + 1}. [${f.severity.toUpperCase()}] ${f.title} (${f.filePath}:${f.line})\n   Snippet: ${f.snippet}\n   Fix: ${f.suggestedFix}`
      ),
      '',
      'After applying fixes, re-run Probe Code Review and TypeScript typecheck cleanly.',
    ].join('\n');
    void navigator.clipboard.writeText(text);
    toast.success(`Copied master fix prompt for ${Math.min(report.findings.length, 15)} finding(s)`);
  }

  function copyPrCommentMarkdown() {
    if (!report) return;
    const rows = report.categoryScores
      .map((c) => `| ${c.label} (${Math.round(c.weight * 100)}%) | **${c.score}/100** |`)
      .join('\n');
    const topFindings =
      report.findings.length === 0
        ? '- No security, reliability, or accessibility blockers detected.'
        : report.findings
            .slice(0, 10)
            .map((f) => `- **[${f.severity.toUpperCase()}]** \`${f.filePath}:${f.line}\` — ${f.title}`)
            .join('\n');
    const md = [
      `### Probe Code Review — ${report.targetName} (**${report.overallScore}/100**)`,
      ``,
      report.scoreCapApplied ? `> **Warning:** ${report.scoreCapApplied}\n` : '',
      `| Category | Score |`,
      `| --- | --- |`,
      rows,
      ``,
      `#### Key Findings (${report.findings.length})`,
      topFindings,
      ``,
      `_Reviewed ${report.filesScanned} file(s) (${report.linesScanned} lines) in ${report.durationMs}ms via Probe Code Reviewer._`,
    ]
      .filter(Boolean)
      .join('\n');
    void navigator.clipboard.writeText(md);
    toast.success('Copied GitHub PR Review Markdown comment');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-foreground">
            Code Review &amp; Static Security Auditor
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Inspect repositories or snippets for credential leaks, client env exposure, SQL injection, dead handlers, SSR crashes, and accessibility gaps.
          </p>
        </div>

        <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs text-muted-foreground shrink-0">
          <Laptop className="size-3.5 text-primary" />
          {isDesktopApp ? 'Windows Desktop IPC Ready' : 'Local Workspace & Snippet Mode'}
        </span>
      </div>

      {/* Controls Card with Drag-and-Drop File Support */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          void handleDroppedFile(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          'rounded-xl border bg-card p-5 shadow-soft space-y-4 transition-colors',
          dragActive ? 'border-primary border-dashed bg-primary/5' : 'border-border'
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border bg-secondary p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode('directory')}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3 font-medium transition-colors',
                mode === 'directory' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <FolderOpen className="size-3.5 shrink-0" /> Directory
            </button>
            <button
              type="button"
              onClick={() => setMode('github')}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3 font-medium transition-colors',
                mode === 'github' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Globe className="size-3.5 shrink-0" /> GitHub Repo
            </button>
            <button
              type="button"
              onClick={() => setMode('snippet')}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3 font-medium transition-colors',
                mode === 'snippet' ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Code2 className="size-3.5 shrink-0" /> Snippet
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Switch id="cr-ai-toggle" checked={aiReview} onCheckedChange={setAiReview} />
              <Label htmlFor="cr-ai-toggle" className="text-xs font-medium flex items-center gap-1 cursor-pointer">
                <Sparkles className="size-3.5 text-primary" /> NVIDIA / OpenRouter Deep Review
              </Label>
            </div>
            {aiReview && (
              <select
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as 'auto' | 'openrouter' | 'nvidia')}
                aria-label="AI provider"
                className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              >
                <option value="auto">Auto (NVIDIA → OpenRouter)</option>
                <option value="openrouter">OpenRouter</option>
                <option value="nvidia">NVIDIA NIM</option>
              </select>
            )}
          </div>
        </div>

        {mode === 'directory' ? (
          <div className="space-y-2">
            <Label htmlFor="cr-dir-input" className="text-xs font-medium">
              Repository Folder Path (excludes .env*, private keys, node_modules, .next automatically)
            </Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="cr-dir-input"
                type="text"
                value={dirPath}
                onChange={(e) => setDirPath(e.target.value)}
                placeholder=". or C:\Users\...\my-app"
                className="h-10 flex-1 rounded-md border border-input bg-background px-3 font-mono text-sm text-foreground outline-hidden focus:border-ring"
              />
              {isDesktopApp && (
                <Button type="button" variant="outline" onClick={handleBrowseDesktopFolder} className="h-10">
                  <FolderOpen className="size-4" /> Browse Folder
                </Button>
              )}
              <Button
                type="button"
                disabled={running}
                onClick={runReview}
                className="h-10 bg-primary px-5 text-primary-foreground"
              >
                <Play className="size-4" /> {running ? 'Reviewing...' : 'Run Code Review'}
              </Button>
            </div>
          </div>
        ) : mode === 'github' ? (
          <div className="space-y-2">
            <Label htmlFor="cr-gh-input" className="text-xs font-medium">
              Public GitHub Repo, Branch, PR, Subfolder, or File URL (single-request tarball · up to 250 source files)
            </Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="cr-gh-input"
                type="url"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repo, .../pull/42, or .../tree/branch/src"
                className="h-10 flex-1 rounded-md border border-input bg-background px-3 font-mono text-sm text-foreground outline-hidden focus:border-ring"
              />
              <Button
                type="button"
                disabled={running || !repoUrl.trim()}
                onClick={runReview}
                className="h-10 bg-primary px-5 text-primary-foreground"
              >
                <Play className="size-4" /> {running ? 'Downloading tarball & analyzing...' : 'Review GitHub Repo'}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Zero manual download needed — streams <span className="font-mono">codeload.github.com</span> <span className="font-mono">.tar.gz</span> in memory with zip-bomb &amp; path-traversal protection. Supports <span className="font-mono">/tree/</span>, <span className="font-mono">/blob/</span>, <span className="font-mono">/commit/</span>, and <span className="font-mono">/pull/&lt;n&gt;</span>.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <input
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                aria-label="Filename"
                className="h-9 w-full sm:w-64 rounded-md border border-input bg-background px-3 font-mono text-xs text-foreground"
              />
              <Button
                type="button"
                disabled={running || !snippetCode.trim()}
                onClick={runReview}
                className="h-9 bg-primary px-5 text-xs text-primary-foreground"
              >
                <Play className="size-3.5" /> {running ? 'Reviewing...' : 'Analyze Code Snippet'}
              </Button>
            </div>
            <textarea
              value={snippetCode}
              onChange={(e) => setSnippetCode(e.target.value)}
              rows={9}
              spellCheck={false}
              aria-label="Code snippet input"
              className="w-full rounded-lg border border-input bg-terminal p-3 font-mono text-xs leading-relaxed text-terminal-foreground outline-hidden focus:border-ring"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Upload className="size-3.5 text-primary" />
                Drag &amp; drop any <span className="font-mono">.ts/.tsx/.js/.py</span> file onto this card to load it instantly.
              </span>
              <span className="font-mono">{snippetCode.split('\n').length} lines</span>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            {error}
          </div>
        )}

        {recentReports.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Recent:
            </span>
            {recentReports.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setReport(item);
                  setSelectedId(item.findings[0]?.id ?? null);
                }}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors',
                  report?.id === item.id
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-secondary/60 text-foreground hover:bg-secondary'
                )}
              >
                <span className="max-w-[160px] truncate">{item.targetName}</span>
                <span className="font-semibold">{item.overallScore}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Review Report Output */}
      {report && (
        <div className="space-y-5">
          {prefs.autoExpandRoast && report.roastSummary && (
            <div className="rounded-xl border border-border bg-card p-4 shadow-soft space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-foreground px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-background">
                      Probe Verdict
                    </span>
                    {report.coverage && (
                      <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[10px] text-foreground">
                        {report.coverage.sourceMode === 'github_tarball'
                          ? 'GitHub Tarball'
                          : report.coverage.sourceMode === 'github_pr'
                            ? 'GitHub PR Diff'
                            : report.coverage.sourceMode === 'github_blob'
                              ? 'GitHub Blob'
                              : report.coverage.sourceMode === 'local'
                                ? 'Local Disk'
                                : 'Snippet'}{' '}
                        · {report.coverage.filesScanned}/{report.coverage.totalFilesSeen} seen
                        {report.coverage.skippedSensitiveFiles > 0
                          ? ` · ${report.coverage.skippedSensitiveFiles} secret file(s) skipped`
                          : ''}
                        {report.coverage.truncated ? ' · truncated' : ''}
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] font-medium leading-relaxed text-foreground">
                    {report.roastSummary}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const brief = [
                      `# Probe Roast — ${report.targetName} (${report.overallScore}/100)`,
                      `> ${report.roastSummary}`,
                      report.scoreCapApplied ? `\n**Cap:** ${report.scoreCapApplied}` : '',
                      report.coverage
                        ? `\n**Coverage:** ${report.coverage.sourceMode} — ${report.coverage.filesScanned} source files scanned (${report.coverage.totalFilesSeen} seen)`
                        : '',
                      report.hotspots?.length
                        ? `\n**Top Hotspots:** ${report.hotspots.map((h) => `\`${h.filePath}\` (${h.critical}C/${h.warning}W/${h.polish}P)`).join(', ')}`
                        : '',
                      `\n**Top Findings:**`,
                      ...report.findings.slice(0, 10).map((f) => `- [${f.severity.toUpperCase()}] \`${f.filePath}:${f.line}\` — ${f.title}`),
                    ]
                      .filter(Boolean)
                      .join('\n');
                    void navigator.clipboard.writeText(brief);
                    toast.success('Copied shareable Roast Brief');
                  }}
                  className="h-8 shrink-0 text-xs"
                >
                  <ClipboardCopy className="size-3.5" /> Copy Roast Brief
                </Button>
              </div>

              {report.complexity && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/70 pt-2.5 font-mono text-[11px] text-muted-foreground">
                  <span>{report.complexity.functionsAnalyzed} fns analyzed</span>
                  <span>
                    Max CC:{' '}
                    <strong className={report.complexity.maxCyclomaticComplexity > 22 ? 'text-warning' : 'text-foreground'}>
                      {report.complexity.maxCyclomaticComplexity}
                    </strong>
                  </span>
                  <span>
                    Longest fn:{' '}
                    <strong className="text-foreground">{report.complexity.maxFunctionLines}L</strong>
                  </span>
                  <span>
                    <code className="text-foreground">any</code>: {report.complexity.anyCount}
                  </span>
                  <span>
                    Cycles:{' '}
                    <strong className={(report.circularDependencies?.length ?? 0) > 0 ? 'text-warning' : 'text-foreground'}>
                      {report.circularDependencies?.length ?? 0}
                    </strong>
                  </span>
                  <span>
                    Duplicates: <strong className="text-foreground">{report.duplicateBlocks?.length ?? 0}</strong>
                  </span>
                </div>
              )}

              {(report.hotspots?.length ?? 0) > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mr-1">
                    Hotspots:
                  </span>
                  {fileFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setFileFilter('all')}
                      className="cursor-pointer rounded-full border border-primary bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary"
                    >
                      Clear filter ×
                    </button>
                  )}
                  {report.hotspots.map((h) => {
                    const active = fileFilter === h.filePath;
                    const shortName = h.filePath.split('/').slice(-2).join('/');
                    return (
                      <button
                        key={h.filePath}
                        type="button"
                        onClick={() => setFileFilter(active ? 'all' : h.filePath)}
                        title={`Filter findings to ${h.filePath}`}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] transition-colors',
                          active
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-secondary/70 text-foreground hover:bg-secondary'
                        )}
                      >
                        <span>{shortName}</span>
                        <span className="text-muted-foreground">
                          {h.critical > 0 ? `${h.critical}C ` : ''}
                          {h.warning > 0 ? `${h.warning}W` : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {report.scoreCapApplied && (
            <div className="flex items-center gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive">
              <ShieldAlert className="size-4 shrink-0" />
              <span>
                <strong className="font-semibold">Security Cap Applied:</strong> {report.scoreCapApplied}
              </span>
            </div>
          )}

          {/* Header Summary + Category Scores */}
          <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
            <div className="rounded-xl border border-border bg-card p-5 shadow-soft flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Code Health Score</p>
                <p
                  className={cn(
                    'tabular mt-2 text-4xl font-semibold tracking-tight',
                    scoreTone(report.overallScore) === 'good'
                      ? 'text-success'
                      : scoreTone(report.overallScore) === 'warn'
                        ? 'text-warning'
                        : 'text-destructive'
                  )}
                >
                  {report.overallScore}/100
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  {report.filesScanned} file(s) · {report.linesScanned} lines · {report.durationMs}ms
                  {report.aiProviderUsed && report.aiProviderUsed !== 'skipped'
                    ? ` · AI ${report.aiProviderUsed} (${report.aiTokens} tok)`
                    : ''}
                </p>
              </div>
              <div className="mt-4 flex flex-col gap-2">
                {report.findings.length > 0 && (
                  <Button type="button" onClick={copyAllCodeFixes} className="h-8 w-full bg-primary text-xs text-primary-foreground">
                    <ClipboardCopy className="size-3.5" /> Copy All Fixes Prompt
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={copyPrCommentMarkdown} className="h-8 w-full text-xs">
                  <ClipboardCopy className="size-3.5" /> Copy GitHub PR Comment
                </Button>
                {prefs.includeUnifiedDiffs && patchCount > 0 && (
                  <Button type="button" variant="outline" onClick={downloadUnifiedPatch} className="h-8 w-full text-xs">
                    <Download className="size-3.5" /> Export .patch ({patchCount})
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={downloadJson} className="h-8 w-full text-xs">
                  <Download className="size-3.5" /> Export JSON Report
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {report.categoryScores.map((c) => {
                const activeCat = catFilter === c.category;
                return (
                  <button
                    key={c.category}
                    type="button"
                    onClick={() => setCatFilter(activeCat ? 'all' : c.category)}
                    className={cn(
                      'cursor-pointer rounded-xl border p-4 text-left shadow-soft transition-colors',
                      activeCat ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary/50'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">{c.label}</span>
                      <span className="font-mono text-[11px] text-muted-foreground shrink-0">{Math.round(c.weight * 100)}%</span>
                    </div>
                    <p className="tabular mt-2 font-mono text-2xl font-semibold text-foreground">{c.score}/100</p>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      {activeCat ? 'Filtering · click to reset' : 'Click to filter'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs text-muted-foreground">{report.summary}</p>
              {resolvedIds.length > 0 && projectedScore !== null && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-success">
                  {resolvedIds.length} fixed → Projected {report.overallScore} → {projectedScore}/100
                </span>
              )}
              {prefs.showShortcutHints && visibleFindings.length > 0 && (
                <span className="hidden md:inline font-mono text-[10px] text-muted-foreground">
                  J/K navigate · X fixed · C copy
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-8 w-48 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs">
                <Search className="size-3.5 shrink-0 text-muted-foreground" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search findings..."
                  className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
                />
              </div>
              <div className="inline-flex rounded-lg border border-border bg-secondary p-0.5 text-xs">
                {(['all', 'critical', 'warning', 'polish'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSevFilter(s)}
                    className={cn(
                      'cursor-pointer rounded-md px-3 py-1 capitalize transition-colors',
                      sevFilter === s ? 'bg-card font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Line-Numbered Inline Issue Gutter (Snippet Mode) */}
          {mode === 'snippet' && snippetCode.trim() && report.findings.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
              <div className="flex items-center justify-between border-b border-border bg-secondary/50 px-4 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-mono font-medium text-foreground">
                  <FileCode2 className="size-3.5 text-primary" /> {filename}
                </span>
                <span className="font-mono text-[10.5px] text-muted-foreground">
                  Click highlighted lines to inspect inline fixes
                </span>
              </div>
              <div className="max-h-72 overflow-auto bg-terminal p-2 font-mono text-[11px] leading-relaxed text-terminal-foreground">
                {snippetCode.split('\n').map((text, idx) => {
                  const lineNo = idx + 1;
                  const lineIssues = visibleFindings.filter((f) => f.line === lineNo);
                  const hasCrit = lineIssues.some((f) => f.severity === 'critical');
                  const hasWarn = lineIssues.some((f) => f.severity === 'warning');
                  const isFocused = lineIssues.some((f) => f.id === selectedFinding?.id);
                  return (
                    <React.Fragment key={lineNo}>
                      <div
                        role={lineIssues.length > 0 ? 'button' : undefined}
                        tabIndex={lineIssues.length > 0 ? 0 : undefined}
                        onClick={() => {
                          if (lineIssues[0]) setSelectedId(lineIssues[0].id);
                        }}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && lineIssues[0]) {
                            e.preventDefault();
                            setSelectedId(lineIssues[0].id);
                          }
                        }}
                        className={cn(
                          'flex items-start gap-3 rounded px-2 py-0.5 transition-colors',
                          lineIssues.length > 0 && 'cursor-pointer',
                          hasCrit
                            ? 'bg-rose-500/20'
                            : hasWarn
                              ? 'bg-amber-500/20'
                              : lineIssues.length > 0
                                ? 'bg-indigo-500/20'
                                : '',
                          isFocused && 'ring-1 ring-primary'
                        )}
                      >
                        <span className="w-7 shrink-0 select-none text-right text-muted-foreground/70">
                          {lineNo}
                        </span>
                        <span className="w-2.5 shrink-0 pt-1.5">
                          {lineIssues.length > 0 && (
                            <span
                              className={cn(
                                'block size-2 rounded-full',
                                hasCrit ? 'bg-rose-400' : hasWarn ? 'bg-amber-400' : 'bg-indigo-400'
                              )}
                            />
                          )}
                        </span>
                        <span className="whitespace-pre text-terminal-foreground">{text || ' '}</span>
                      </div>
                      {lineIssues.map((iss) => (
                        <div
                          key={iss.id}
                          className="ml-12 my-1 rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-[10.5px] text-white/90 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            <strong className={cn('mr-1.5 uppercase', iss.severity === 'critical' ? 'text-rose-400' : iss.severity === 'warning' ? 'text-amber-300' : 'text-indigo-300')}>
                              {iss.severity}
                            </strong>
                            {iss.title}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void navigator.clipboard.writeText(iss.copyFixPrompt);
                              toast.success('Copied inline Fix Prompt');
                            }}
                            className="shrink-0 cursor-pointer rounded bg-white/10 px-1.5 py-0.5 text-[10px] hover:bg-white/20"
                          >
                            Copy Fix
                          </button>
                        </div>
                      ))}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}

          {/* Findings Split Inspector */}
          {visibleFindings.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center space-y-2">
              <Check className="mx-auto size-7 text-success" />
              <p className="text-sm font-semibold text-foreground">Zero code review issues found</p>
              <p className="text-xs text-muted-foreground">All inspected static security, reliability, and accessibility rules passed.</p>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
              <div className="min-w-0 space-y-2">
                {visibleFindings.map((f) => {
                  const active = selectedFinding?.id === f.id;
                  const fixed = resolvedIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedId(f.id)}
                      className={cn(
                        'w-full cursor-pointer rounded-xl border p-3.5 text-left transition-colors',
                        active ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary/50',
                        fixed && 'opacity-55'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={cn('rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase', SEV_BADGE[f.severity])}>
                            {f.severity}
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {f.filePath}:{f.line}
                          </span>
                          {fixed && (
                            <span className="rounded bg-success/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-success">
                              Fixed
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground">{f.ruleId}</span>
                      </div>
                      <p className={cn('mt-1.5 text-sm font-semibold text-foreground', fixed && 'line-through')}>
                        {f.title}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{f.description}</p>
                    </button>
                  );
                })}
              </div>

              {selectedFinding && (
                <aside className="min-w-0 h-fit space-y-4 overflow-hidden rounded-xl border border-border bg-card p-5 shadow-soft lg:sticky lg:top-6">
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('rounded border px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase', SEV_BADGE[selectedFinding.severity])}>
                      {selectedFinding.severity}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleResolved(selectedFinding.id)}
                        className={cn(
                          'inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-2 font-mono text-[10.5px] font-medium transition-colors',
                          resolvedIds.includes(selectedFinding.id)
                            ? 'border-success/30 bg-success/10 text-success'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <Check className="size-3" />
                        {resolvedIds.includes(selectedFinding.id) ? 'Fixed' : 'Mark Fixed'}
                      </button>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {Math.round(selectedFinding.confidence * 100)}%
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-foreground">{selectedFinding.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{selectedFinding.description}</p>
                  </div>

                  <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2 font-mono text-xs text-foreground">
                    <FileCode2 className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate">
                      {selectedFinding.filePath}:{selectedFinding.line}
                    </span>
                  </div>

                  {selectedFinding.snippet && (
                    <pre className="overflow-x-auto rounded-lg bg-terminal p-3 font-mono text-[11px] text-terminal-foreground">
                      {selectedFinding.snippet}
                    </pre>
                  )}

                  {selectedFinding.unifiedDiff && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Proposed Unified Diff
                      </p>
                      <pre className="overflow-x-auto rounded-lg border border-border bg-secondary/60 p-3 font-mono text-[11px] text-foreground">
                        {selectedFinding.unifiedDiff}
                      </pre>
                    </div>
                  )}

                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Suggested Fix
                    </p>
                    <p className="text-xs leading-relaxed text-foreground">{selectedFinding.suggestedFix}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(selectedFinding.copyFixPrompt);
                      toast.success('Copied Code Review Fix Prompt');
                    }}
                    className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-primary text-xs font-medium text-primary-foreground hover:opacity-90"
                  >
                    <ClipboardCopy className="size-3.5" /> Copy Fix Prompt
                  </button>
                </aside>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
