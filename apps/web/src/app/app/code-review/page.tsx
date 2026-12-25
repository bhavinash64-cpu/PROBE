'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CodeReviewFinding, CodeReviewReport } from '@probe/reviewer';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUp,
  Check,
  ClipboardCopy,
  Code2,
  Download,
  FileCode2,
  FolderOpen,
  GitBranch,
  Globe,
  Laptop,
  Loader2,
  Lock,
  Play,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { ProbeMark } from '@/components/probe/logo';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useByokConfig } from '@/lib/probe/byok-providers';
import { copyTextReliable } from '@/lib/probe/clipboard';
import '@/lib/probe/desktop-bridge';
import {
  prepareFolderUpload,
  type PreparedFolderUpload,
} from '@/lib/probe/folder-upload';
import { scoreTone } from '@/lib/probe/format';
import { usePreferences } from '@/lib/probe/preferences';
import { matchesLockedFolder, useVaultState } from '@/lib/probe/vault';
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
  const [byok] = useByokConfig();
  const {
    vault,
    hasPin,
    isUnlocked,
    archiveReview,
    unarchiveReview,
    lockReview,
    purgeReview,
  } = useVaultState();
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [recentReports, setRecentReports] = useState<CodeReviewReport[]>([]);
  const [showArchivedReviews, setShowArchivedReviews] = useState(false);

  const autoRunTriggeredRef = useRef(false);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedFolder, setUploadedFolder] = useState<PreparedFolderUpload | null>(null);
  const [pendingAutoRun, setPendingAutoRun] = useState<{
    mode: 'directory' | 'files' | 'github' | 'snippet';
    dirPath?: string;
    repoUrl?: string;
    code?: string;
    uploaded?: PreparedFolderUpload;
    aiProvider?: 'auto' | 'openrouter' | 'nvidia' | 'groq';
  } | null>(null);

  useEffect(() => {
    setIsDesktopApp(Boolean(window.probeDesktop?.isDesktop));
    try {
      const raw = window.localStorage.getItem(HISTORY_KEY);
      let loadedReports: CodeReviewReport[] = [];
      if (raw) {
        const parsed = JSON.parse(raw) as CodeReviewReport[];
        if (Array.isArray(parsed)) {
          loadedReports = parsed.slice(0, 16);
          setRecentReports(loadedReports);
        }
      }
      const openReviewId = window.sessionStorage.getItem('probe_open_review_id_v1');
      if (openReviewId) {
        window.sessionStorage.removeItem('probe_open_review_id_v1');
        const found = loadedReports.find((r) => r.id === openReviewId);
        if (found) {
          setReport(found);
          setSelectedId(found.findings[0]?.id ?? null);
        }
      }
      const draftRaw = window.sessionStorage.getItem('probe_codereview_draft_v1');
      if (draftRaw) {
        window.sessionStorage.removeItem('probe_codereview_draft_v1');
        const draft = JSON.parse(draftRaw) as {
          mode?: 'directory' | 'files' | 'github' | 'snippet';
          dirPath?: string;
          repoUrl?: string;
          code?: string;
          aiProvider?: 'auto' | 'openrouter' | 'nvidia' | 'groq';
          autoRun?: boolean;
        };
        const pendingUpload = (
          window as unknown as { __probePendingFolderUpload?: PreparedFolderUpload }
        ).__probePendingFolderUpload;
        if (pendingUpload) {
          delete (window as unknown as { __probePendingFolderUpload?: PreparedFolderUpload })
            .__probePendingFolderUpload;
          setUploadedFolder(pendingUpload);
          setMode('directory');
          setDirPath(`${pendingUpload.targetName} (${pendingUpload.files.length} files)`);
        }
        const resolvedMode =
          draft.mode === 'files' && pendingUpload
            ? 'files'
            : draft.mode === 'github' || draft.mode === 'snippet'
              ? draft.mode
              : 'directory';
        setMode(resolvedMode === 'files' ? 'directory' : resolvedMode);
        if (draft.repoUrl) setRepoUrl(draft.repoUrl);
        if (draft.code) setSnippetCode(draft.code);
        if (draft.dirPath) setDirPath(draft.dirPath);
        if (draft.aiProvider) setAiProvider(draft.aiProvider);
        if (draft.autoRun && !autoRunTriggeredRef.current) {
          autoRunTriggeredRef.current = true;
          setPendingAutoRun({
            mode: resolvedMode,
            dirPath: draft.dirPath,
            repoUrl: draft.repoUrl,
            code: draft.code,
            uploaded: pendingUpload,
            aiProvider: draft.aiProvider,
          });
        }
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
  const [aiReview, setAiReview] = useState(true);
  const [deepMode, setDeepMode] = useState(false);
  const [aiProvider, setAiProvider] = useState<'auto' | 'openrouter' | 'nvidia' | 'groq'>('auto');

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
    if (window.probeDesktop?.pickFolder) {
      const picked = await window.probeDesktop.pickFolder();
      if (picked) {
        setUploadedFolder(null);
        setDirPath(picked);
        toast.success(`Selected folder: ${picked}`);
      }
      return;
    }
    setMode('directory');
    folderInputRef.current?.click();
  }

  async function handleBrowserFolderSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const prepared = await prepareFolderUpload(fileList);
    if (!prepared.ok) {
      setError(prepared.error);
      toast.error(prepared.error);
      return;
    }
    setUploadedFolder(prepared);
    setMode('directory');
    setDirPath(`${prepared.targetName} (${prepared.files.length} files · ${(prepared.totalBytes / 1024 / 1024).toFixed(2)} MB)`);
    toast.success(
      `Ready: ${prepared.files.length} source files from "${prepared.targetName}" (${(prepared.totalBytes / 1024 / 1024).toFixed(2)} MB / 15 MB limit)`
    );
  }

  function persistRecentReports(next: CodeReviewReport[]) {
    setRecentReports(next);
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('probe-local-changed'));
    } catch { /* ignore */ }
  }

  function handleDeleteReview(reviewId: string) {
    const next = recentReports.filter((r) => r.id !== reviewId);
    persistRecentReports(next);
    purgeReview(reviewId);
    if (report?.id === reviewId) setReport(null);
    toast.success('Deleted code review');
  }

  async function runReview(override?: {
    mode: 'directory' | 'files' | 'github' | 'snippet';
    dirPath?: string;
    repoUrl?: string;
    code?: string;
    uploaded?: PreparedFolderUpload;
    aiProvider?: 'auto' | 'openrouter' | 'nvidia' | 'groq';
  }) {
    const activeUploaded = override?.uploaded ?? uploadedFolder;
    const activeMode: 'directory' | 'files' | 'github' | 'snippet' =
      override?.mode ??
      (mode === 'directory' && activeUploaded && !window.probeDesktop?.isDesktop ? 'files' : mode);
    const activeDir = (override?.dirPath ?? dirPath).trim() || '.';
    const rawRepo = (override?.repoUrl ?? repoUrl).trim();
    const activeRepo = rawRepo.startsWith('http')
      ? rawRepo
      : rawRepo.startsWith('github.com/')
        ? `https://${rawRepo}`
        : /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/.test(rawRepo)
          ? `https://github.com/${rawRepo}`
          : rawRepo;
    const activeCode = override?.code ?? snippetCode;
    const activeAiProvider = override?.aiProvider ?? aiProvider;
    const effectiveAiReview = aiReview || deepMode;

    if (activeMode === 'directory' && !window.probeDesktop?.isDesktop && !activeUploaded) {
      // On web without typed path or if localhost, let user know they can click Upload Folder if path isn't local
    }

    if (activeMode === 'directory') {
      const lockedMatch = matchesLockedFolder(activeDir, vault.lockedFolders);
      if (lockedMatch && hasPin && !isUnlocked) {
        const lockMsg = `Folder "${lockedMatch.label}" is inside your Locker Folder. Unlock Locker in the sidebar before scanning it.`;
        setError(lockMsg);
        toast.error(lockMsg);
        return;
      }
    }

    setRunning(true);
    setError(null);
    try {
      let result: CodeReviewReport;
      if (activeMode === 'directory' && typeof window !== 'undefined' && window.probeDesktop?.isDesktop) {
        result = await window.probeDesktop.runCodeReview(activeDir, {
          aiReview: effectiveAiReview,
          aiProvider: activeAiProvider,
          deepMode,
        });
      } else {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (byok.enabled && byok.apiKey.trim()) {
          headers['x-probe-byok-key'] = byok.apiKey.trim();
          headers['x-probe-byok-provider'] = byok.providerId;
        }
        const payload =
          activeMode === 'files' && activeUploaded
            ? {
                mode: 'files' as const,
                targetName: activeUploaded.targetName,
                files: activeUploaded.files,
                totalFilesSeen: activeUploaded.totalFilesSeen,
                skippedBinaryOrVendorFiles: activeUploaded.skippedBinaryOrVendorFiles,
                skippedSensitiveFiles: activeUploaded.skippedSensitiveFiles,
                skippedLargeFiles: activeUploaded.skippedLargeFiles,
                truncated: activeUploaded.truncated,
                aiReview: effectiveAiReview,
                deepMode,
                aiProvider: activeAiProvider,
              }
            : activeMode === 'directory'
              ? { mode: 'directory' as const, dirPath: activeDir, aiReview: effectiveAiReview, deepMode, aiProvider: activeAiProvider }
              : activeMode === 'github'
                ? { mode: 'github' as const, repoUrl: activeRepo, aiReview: effectiveAiReview, deepMode, aiProvider: activeAiProvider }
                : { mode: 'snippet' as const, filename: filename.trim() || 'snippet.tsx', code: activeCode, aiReview: effectiveAiReview, deepMode, aiProvider: activeAiProvider };

        const res = await fetch('/api/code-review', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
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
      persistRecentReports([result, ...recentReports.filter((r) => r.id !== result.id)].slice(0, 16));
      toast.success(`Reviewed ${result.filesScanned} file(s) — Score ${result.overallScore}/100`);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const friendly = /failed to fetch|networkerror|load failed/i.test(rawMsg)
        ? 'Could not reach the Probe server on localhost:3000. Verify it is running, then click Retry.'
        : rawMsg;
      setError(friendly);
      toast.error(friendly);
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    if (!pendingAutoRun) return;
    const job = pendingAutoRun;
    setPendingAutoRun(null);
    void runReview(job);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoRun]);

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
        void copyTextReliable(selectedFinding.copyFixPrompt).then((ok) => {
          if (ok) toast.success('Copied Code Review Fix Prompt');
          else toast.error('Clipboard copy blocked');
        });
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
    if (/\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/i.test(file.name)) {
      const msg = `Archive files like "${file.name}" cannot be uploaded. Click Upload Folder to select the unzipped folder directly.`;
      setError(msg);
      toast.error(msg);
      return;
    }
    if (file.size > 250_000) {
      toast.error('File too large for snippet mode (max 250KB). Use Local Folder upload (max 15 MB) for full repos.');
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

  async function copyAllCodeFixes() {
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
    const ok = await copyTextReliable(text);
    if (ok) toast.success(`Copied master fix prompt for ${Math.min(report.findings.length, 15)} finding(s)`);
    else toast.error('Clipboard copy blocked');
  }

  async function copyPrCommentMarkdown() {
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
    const ok = await copyTextReliable(md);
    if (ok) toast.success('Copied GitHub PR Review Markdown comment');
    else toast.error('Clipboard copy blocked');
  }

  // Permanent Apple-clean "What should we review?" canvas when no report is active
  if (!report) {
    return (
      <div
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
        className="flex flex-1 flex-col items-center justify-center px-4 sm:px-6 py-10 min-h-[calc(100vh-48px)]"
      >
        <div className="flex w-full max-w-[700px] flex-col items-center gap-8 -mt-6">
          <div className="flex flex-col items-center text-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl text-muted-foreground/80">
              {running ? (
                <Loader2 className="size-8 animate-spin text-primary" />
              ) : (
                <ProbeMark size={38} className="text-muted-foreground/85" />
              )}
            </div>
            <h1 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.03em] text-foreground">
              {running ? 'Auditing source…' : 'What should we review?'}
            </h1>
            <p className="text-[13px] text-muted-foreground">
              {running
                ? mode === 'github'
                  ? 'Downloading GitHub tarball & deep-auditing files (takes ~10–35s for large repos)…'
                  : 'Running AST v2, cross-file graph & secret redaction checks…'
                : 'AST v2 engine · 1-request GitHub tarball · folder upload (15 MB max, zero zips)'}
            </p>
          </div>

          <div className="w-full max-w-[680px] space-y-2.5">
            {/* Clean Standalone 3-Tab Source Switcher */}
            <div className="flex justify-center sm:justify-start">
              <div
                role="tablist"
                aria-label="Code review source"
                className="inline-flex items-center gap-1 rounded-xl border border-border-strong/70 bg-secondary/85 p-1 text-[12px]"
              >
                {([
                  { id: 'directory' as const, label: 'Local folder', shortLabel: 'Folder', icon: FolderOpen },
                  { id: 'github' as const, label: 'GitHub URL', shortLabel: 'GitHub', icon: GitBranch },
                  { id: 'snippet' as const, label: 'Paste snippet', shortLabel: 'Snippet', icon: Code2 },
                ]).map((t) => {
                  const active = mode === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setMode(t.id);
                        setError(null);
                      }}
                      className={cn(
                        'inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 sm:px-3 text-[11.5px] sm:text-[12px] transition-all duration-100',
                        active
                          ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                          : 'text-foreground/75 font-medium hover:text-foreground hover:bg-card/70'
                      )}
                    >
                      <t.icon className="size-3.5 shrink-0" />
                      <span className="sm:hidden">{t.shortLabel}</span>
                      <span className="hidden sm:inline">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clean Apple-style Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runReview();
              }}
              className={cn(
                'rounded-[20px] border-2 bg-card shadow-lift p-4 space-y-3 transition-all focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15',
                dragActive ? 'border-primary border-dashed bg-primary/5' : 'border-primary/45'
              )}
            >
              {mode === 'snippet' ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={filename}
                    onChange={(e) => setFilename(e.target.value)}
                    aria-label="Filename"
                    className="h-7 w-48 rounded-md bg-secondary/60 px-2 font-mono text-[11px] text-foreground outline-hidden"
                  />
                  <textarea
                    value={snippetCode}
                    onChange={(e) => setSnippetCode(e.target.value)}
                    rows={5}
                    spellCheck={false}
                    placeholder="Paste TypeScript, React, or API handler code to audit..."
                    className="w-full resize-none bg-transparent px-1 font-mono text-[13px] font-medium leading-relaxed text-foreground outline-hidden placeholder:text-foreground/50"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    ref={(el) => {
                      folderInputRef.current = el;
                      if (el) {
                        el.setAttribute('webkitdirectory', '');
                        el.setAttribute('directory', '');
                      }
                    }}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handleBrowserFolderSelected(e.target.files);
                      e.currentTarget.value = '';
                    }}
                  />
                  <input
                    type="text"
                    value={mode === 'github' ? repoUrl : dirPath}
                    readOnly={mode === 'directory' && Boolean(uploadedFolder)}
                    onChange={(e) => {
                      if (mode === 'github') {
                        setRepoUrl(e.target.value);
                      } else {
                        setUploadedFolder(null);
                        setDirPath(e.target.value);
                      }
                    }}
                    spellCheck={false}
                    placeholder={
                      mode === 'github'
                        ? 'https://github.com/owner/repo, owner/repo, or .../pull/42'
                        : isDesktopApp
                          ? 'Local path (e.g. . or apps/web/src)'
                          : 'Click + or Upload Folder to scan your project (15 MB max, no zips)...'
                    }
                    aria-label="Code review target"
                    className="h-10 min-w-0 flex-1 bg-transparent px-1 font-mono text-[14.5px] font-medium text-foreground outline-hidden placeholder:font-sans placeholder:text-[14px] placeholder:font-normal placeholder:text-foreground/50"
                  />
                  {mode === 'directory' && uploadedFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedFolder(null);
                        setDirPath('.');
                      }}
                      aria-label="Clear uploaded folder"
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                  {mode === 'directory' && (
                    <button
                      type="button"
                      onClick={() => void handleBrowseDesktopFolder()}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-secondary px-2.5 text-[11.5px] font-semibold text-foreground hover:border-primary/50 hover:text-primary transition-colors"
                    >
                      <FolderOpen className="size-3.5" /> {isDesktopApp ? 'Browse' : 'Upload Folder'}
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  {mode === 'directory' && (
                    <button
                      type="button"
                      title={isDesktopApp ? 'Pick local folder' : 'Upload folder (max 15 MB, no zips)'}
                      onClick={() => void handleBrowseDesktopFolder()}
                      aria-label="Pick or upload folder"
                      className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border-strong/60 bg-secondary/70 text-foreground hover:border-primary/50 hover:text-primary transition-colors"
                    >
                      <Plus className="size-4" />
                    </button>
                  )}
                  <div className="inline-flex items-center rounded-full border border-border bg-secondary/70 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDeepMode(false)}
                      className={cn(
                        'cursor-pointer rounded-full px-2.5 py-0.5 font-medium transition-colors',
                        !deepMode ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      Standard
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeepMode(true);
                        setAiReview(true);
                      }}
                      className={cn(
                        'cursor-pointer rounded-full px-2.5 py-0.5 font-medium transition-colors',
                        deepMode ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      Deep · 32-file AI
                    </button>
                  </div>
                  {!deepMode && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiReview}
                        onChange={(e) => setAiReview(e.target.checked)}
                        className="size-3.5 accent-primary"
                      />
                      AI Assist
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={aiProvider}
                    onChange={(e) => setAiProvider(e.target.value as 'auto' | 'groq' | 'nvidia' | 'openrouter')}
                    aria-label="AI review engine"
                    className="h-7 cursor-pointer rounded-full bg-transparent px-2 text-[12px] font-medium text-muted-foreground outline-hidden hover:bg-secondary hover:text-foreground transition-colors"
                  >
                    <option value="auto">Auto · Fast/Deep</option>
                    <option value="groq">Groq · 120B Fast</option>
                    <option value="nvidia">NVIDIA NIM · 10x</option>
                    <option value="openrouter">OpenRouter</option>
                  </select>
                  <button
                    type="submit"
                    disabled={running}
                    aria-label="Run Code Review"
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {running ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
                  </button>
                </div>
              </div>
            </form>

            {error && (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span className="break-words">{error}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void runReview()}
                  disabled={running}
                  className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-destructive/35 bg-card px-2.5 font-mono text-[11px] font-semibold text-destructive hover:bg-destructive hover:text-white transition-colors"
                >
                  Retry
                </button>
              </div>
            )}

            <p className="mt-3 text-center text-[11px] text-muted-foreground">
              Never uploads your full repository · Secrets redacted automatically · Drop any file to audit
            </p>

            {(() => {
              const lockedSet = new Set(vault.lockedReviewIds);
              const archivedSet = new Set(vault.archivedReviewIds);
              const visibleReviews = recentReports.filter((r) => {
                if (lockedSet.has(r.id)) return false;
                const isArc = archivedSet.has(r.id);
                return showArchivedReviews ? isArc : !isArc;
              });
              const archivedCount = recentReports.filter(
                (r) => archivedSet.has(r.id) && !lockedSet.has(r.id)
              ).length;
              if (visibleReviews.length === 0 && archivedCount === 0) return null;
              return (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5 text-xs">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mr-1">
                    {showArchivedReviews ? 'Archived' : 'Recent'}
                  </span>
                  {visibleReviews.map((item) => (
                    <div
                      key={item.id}
                      className="group inline-flex items-center gap-1 rounded-full border border-border bg-card pl-2.5 pr-1.5 py-1 font-mono text-[11px] text-foreground hover:bg-secondary transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setReport(item);
                          setSelectedId(item.findings[0]?.id ?? null);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5"
                      >
                        <span className="max-w-[130px] truncate">{item.targetName}</span>
                        <span className="font-semibold text-muted-foreground">{item.overallScore}</span>
                      </button>
                      <button
                        type="button"
                        title="Move to Locker"
                        onClick={() => {
                          if (!hasPin) {
                            toast.info('Open Locker Folder in the sidebar to set a passcode first.');
                            return;
                          }
                          lockReview(item.id);
                          toast.success(`Moved ${item.targetName} to Locker`);
                        }}
                        className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground opacity-55 transition-opacity hover:text-primary hover:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
                      >
                        <Lock className="size-2.5" />
                      </button>
                      <button
                        type="button"
                        title={showArchivedReviews ? 'Restore' : 'Archive'}
                        onClick={() => {
                          if (showArchivedReviews) {
                            unarchiveReview(item.id);
                            toast.success(`Restored ${item.targetName}`);
                          } else {
                            archiveReview(item.id);
                            toast.success(`Archived ${item.targetName}`);
                          }
                        }}
                        className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground opacity-55 transition-opacity hover:text-foreground hover:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
                      >
                        {showArchivedReviews ? <ArchiveRestore className="size-2.5" /> : <Archive className="size-2.5" />}
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => handleDeleteReview(item.id)}
                        className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground opacity-55 transition-opacity hover:text-destructive hover:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
                      >
                        <Trash2 className="size-2.5" />
                      </button>
                    </div>
                  ))}
                  {archivedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowArchivedReviews((v) => !v)}
                      className="cursor-pointer rounded-full border border-dashed border-border px-2 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                    >
                      {showArchivedReviews ? 'Back to recent' : `Archived (${archivedCount})`}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Quiet Top Action Bar when viewing a Review Report */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setReport(null)}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
        >
          <ArrowLeft className="size-3.5" /> New review
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={() => void runReview()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary disabled:opacity-50"
          >
            <Play className="size-3" /> {running ? 'Re-running…' : 'Re-run'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!hasPin) {
                toast.info('Open Locker Folder in the sidebar to set a passcode first.');
                return;
              }
              lockReview(report.id);
              setReport(null);
              toast.success('Moved review to Locker Folder');
            }}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <Lock className="size-3 text-primary" /> Lock
          </button>
          <button
            type="button"
            onClick={() => {
              archiveReview(report.id);
              setReport(null);
              toast.success('Archived review');
            }}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <Archive className="size-3" /> Archive
          </button>
          <button
            type="button"
            onClick={() => handleDeleteReview(report.id)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-destructive hover:bg-destructive/10"
          >
            <Trash2 className="size-3" /> Delete
          </button>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-secondary/50 px-3 font-mono text-[11px] text-muted-foreground">
            <Laptop className="size-3 text-primary" />
            {isDesktopApp ? 'Desktop IPC' : 'Local / Web'}
          </span>
        </div>
      </div>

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
                  void copyTextReliable(brief).then((ok) => {
                      if (ok) toast.success('Copied shareable Roast Brief');
                      else toast.error('Clipboard copy blocked');
                    });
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

          {report.appOverview && (
            <div className="rounded-xl border border-border-strong/75 milky-glass p-4 shadow-soft space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 text-primary" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                    Use of App &amp; Detected Glitches
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {report.appOverview.linesInspectedByAi > 0
                    ? `AI inspected ${report.appOverview.linesInspectedByAi.toLocaleString()} / ${report.linesScanned.toLocaleString()} lines (${report.appOverview.filesInspectedByAi} files)`
                    : `AST inspected ${report.linesScanned.toLocaleString()} lines across ${report.filesScanned} file(s)`}
                </span>
              </div>
              <p className="text-[13px] leading-relaxed text-foreground">
                {report.appOverview.whatAppDoes}
              </p>
              {report.appOverview.coreFlows.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground mr-1">
                    Flows:
                  </span>
                  {report.appOverview.coreFlows.map((flow) => (
                    <span
                      key={flow}
                      className="rounded-full border border-border bg-secondary/75 px-2.5 py-0.5 font-mono text-[10.5px] text-foreground"
                    >
                      {flow}
                    </span>
                  ))}
                </div>
              )}
              {report.appOverview.appGlitches.length > 0 && (
                <div className="space-y-1 border-t border-border/70 pt-2.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-warning">
                    Product &amp; Logic Glitches Found
                  </p>
                  <ul className="space-y-1 text-xs text-foreground/90">
                    {report.appOverview.appGlitches.map((gl, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warning" />
                        <span>{gl}</span>
                      </li>
                    ))}
                  </ul>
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
                              void copyTextReliable(iss.copyFixPrompt).then((ok) => {
                                if (ok) toast.success('Copied inline Fix Prompt');
                                else toast.error('Clipboard copy blocked');
                              });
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
                    onClick={async () => {
                      const ok = await copyTextReliable(selectedFinding.copyFixPrompt);
                      if (ok) toast.success('Copied Code Review Fix Prompt');
                      else toast.error('Clipboard copy blocked');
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
