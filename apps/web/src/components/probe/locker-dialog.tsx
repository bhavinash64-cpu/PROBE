'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { CodeReviewReport } from '@probe/reviewer';
import {
  ArrowUpRight,
  FileCode2,
  FolderLock,
  FolderOpen,
  Globe,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import '@/lib/probe/desktop-bridge';
import { useVaultState } from '@/lib/probe/vault';
import type { WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

const CR_HISTORY_KEY = 'probe-code-review-history-v1';

interface LockerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  runs: WorkspaceRun[];
  onDeleteRun: (runId: string) => Promise<void>;
  onAfterPinCreated?: () => void;
  initialTab?: 'runs' | 'reviews' | 'folders';
}

export function LockerDialog({
  open,
  onOpenChange,
  runs,
  onDeleteRun,
  onAfterPinCreated,
  initialTab = 'runs',
}: LockerDialogProps) {
  const router = useRouter();
  const {
    vault,
    hasPin,
    isUnlocked,
    setPin,
    verifyPin,
    clearPin,
    lockNow,
    unlockRun,
    unlockReview,
    purgeReview,
    addFolder,
    removeFolder,
  } = useVaultState();

  const [tab, setTab] = useState<'runs' | 'reviews' | 'folders'>(initialTab);
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [submittingPin, setSubmittingPin] = useState(false);

  const [folderInput, setFolderInput] = useState('');
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [savedReviews, setSavedReviews] = useState<CodeReviewReport[]>([]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) {
      setPinInput('');
      setConfirmPinInput('');
      setPinError(null);
      return;
    }
    setIsDesktopApp(Boolean(window.probeDesktop?.isDesktop));
    try {
      const raw = window.localStorage.getItem(CR_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CodeReviewReport[];
        if (Array.isArray(parsed)) setSavedReviews(parsed);
      }
    } catch {
      setSavedReviews([]);
    }
  }, [open, vault.lockedReviewIds]);

  const lockedRuns = useMemo(() => {
    const lockedSet = new Set(vault.lockedRunIds);
    return runs.filter((r) => lockedSet.has(r.id));
  }, [runs, vault.lockedRunIds]);

  const lockedReviews = useMemo(() => {
    const lockedSet = new Set(vault.lockedReviewIds);
    return savedReviews.filter((r) => lockedSet.has(r.id));
  }, [savedReviews, vault.lockedReviewIds]);

  async function handleCreatePin(e: React.FormEvent) {
    e.preventDefault();
    const clean = pinInput.trim();
    if (clean.length < 4) {
      setPinError('Passcode must be at least 4 characters or digits.');
      return;
    }
    if (clean !== confirmPinInput.trim()) {
      setPinError('Passcodes do not match.');
      return;
    }
    setSubmittingPin(true);
    setPinError(null);
    try {
      await setPin(clean);
      setPinInput('');
      setConfirmPinInput('');
      toast.success('Locker Folder passcode active');
      onAfterPinCreated?.();
    } finally {
      setSubmittingPin(false);
    }
  }

  async function handleVerifyPin(e: React.FormEvent) {
    e.preventDefault();
    if (!pinInput.trim()) {
      setPinError('Enter your Locker passcode.');
      return;
    }
    setSubmittingPin(true);
    setPinError(null);
    try {
      const ok = await verifyPin(pinInput);
      if (!ok) {
        setPinError('Incorrect passcode. Try again.');
        return;
      }
      setPinInput('');
      toast.success('Locker Folder unlocked');
    } finally {
      setSubmittingPin(false);
    }
  }

  function handleAddFolder(e: React.FormEvent) {
    e.preventDefault();
    const clean = folderInput.trim();
    if (!clean) return;
    addFolder(clean);
    setFolderInput('');
    toast.success('Folder added to Locker protection');
  }

  async function handleBrowseDesktopFolder() {
    if (!window.probeDesktop?.pickFolder) return;
    const picked = await window.probeDesktop.pickFolder();
    if (picked) {
      addFolder(picked);
      toast.success(`Protected folder added: ${picked}`);
    }
  }

  function handleDeleteLockedReview(reviewId: string) {
    try {
      const raw = window.localStorage.getItem(CR_HISTORY_KEY);
      if (raw) {
        const list = (JSON.parse(raw) as CodeReviewReport[]).filter((r) => r.id !== reviewId);
        window.localStorage.setItem(CR_HISTORY_KEY, JSON.stringify(list));
        setSavedReviews(list);
        window.dispatchEvent(new Event('probe-local-changed'));
      }
    } catch {
      // ignore
    }
    purgeReview(reviewId);
    toast.success('Locked code review deleted');
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-[17px]">
              <span className="flex size-7 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                {hasPin && !isUnlocked ? <Lock className="size-3.5" /> : <FolderLock className="size-3.5" />}
              </span>
              Locker Folder
            </DialogTitle>
            {hasPin && isUnlocked && (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    lockNow();
                    toast.info('Locker Folder locked');
                  }}
                  className="h-7 gap-1 px-2.5 text-[11px]"
                >
                  <Lock className="size-3" /> Lock
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    clearPin();
                    toast.info('Locker passcode removed');
                  }}
                  className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                >
                  Reset PIN
                </Button>
              </div>
            )}
          </div>
          <DialogDescription>
            Passcode-protected vault for sensitive audits, code reviews, and protected local folders. Salted SHA-256 hash syncs per user—passcodes never leave in plaintext.
          </DialogDescription>
        </DialogHeader>

        {/* STEP 1: Setup Passcode if none configured */}
        {!hasPin ? (
          <form onSubmit={handleCreatePin} className="space-y-4 pt-1">
            <div className="rounded-xl border border-border bg-secondary/40 p-3.5 text-xs text-muted-foreground flex items-start gap-2.5">
              <ShieldCheck className="size-4 shrink-0 text-primary mt-0.5" />
              <span>
                Create a 4+ character PIN or passphrase to hide locked scans, reviews, and local directories from Recents, Reports, and Fixes.
              </span>
            </div>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="locker-new-pin" className="text-xs font-medium text-foreground">
                  New Locker Passcode
                </label>
                <Input
                  id="locker-new-pin"
                  type="password"
                  autoComplete="new-password"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError(null);
                  }}
                  placeholder="Enter 4–16 chars or digits"
                  className="h-9 font-mono text-sm"
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="locker-confirm-pin" className="text-xs font-medium text-foreground">
                  Confirm Passcode
                </label>
                <Input
                  id="locker-confirm-pin"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPinInput}
                  onChange={(e) => {
                    setConfirmPinInput(e.target.value);
                    setPinError(null);
                  }}
                  placeholder="Re-enter passcode"
                  className="h-9 font-mono text-sm"
                />
              </div>
              {pinError && <p className="text-xs text-destructive">{pinError}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submittingPin}>
                <KeyRound className="size-3.5" /> Create Passcode &amp; Unlock
              </Button>
            </div>
          </form>
        ) : !isUnlocked ? (
          /* STEP 2: Unlock existing Locker */
          <form onSubmit={handleVerifyPin} className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <label htmlFor="locker-unlock-pin" className="text-xs font-medium text-foreground">
                Enter Locker Passcode to view protected items
              </label>
              <Input
                id="locker-unlock-pin"
                type="password"
                autoComplete="current-password"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(null);
                }}
                placeholder="Passcode..."
                className="h-10 font-mono text-sm"
                autoFocus
              />
              {pinError && <p className="text-xs text-destructive">{pinError}</p>}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-muted-foreground">
                {vault.lockedRunIds.length + vault.lockedReviewIds.length} item(s) · {vault.lockedFolders.length} folder(s) protected
              </span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submittingPin}>
                  <Unlock className="size-3.5" /> Unlock Vault
                </Button>
              </div>
            </div>
          </form>
        ) : (
          /* STEP 3: Unlocked Vault Contents */
          <div className="space-y-4 pt-1">
            <div className="flex items-center gap-1 rounded-lg border border-border bg-secondary/50 p-1 text-xs">
              {([
                { id: 'runs' as const, label: `Scans (${lockedRuns.length})`, icon: Globe },
                { id: 'reviews' as const, label: `Code Reviews (${lockedReviews.length})`, icon: FileCode2 },
                { id: 'folders' as const, label: `Folders (${vault.lockedFolders.length})`, icon: FolderLock },
              ]).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition-colors',
                    tab === t.id
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <t.icon className="size-3.5" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {tab === 'runs' && (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {lockedRuns.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                    No locked scans yet. Use the &ldquo;...&rdquo; menu on any Recent scan or Report to move it into Locker.
                  </p>
                ) : (
                  lockedRuns.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-xs font-semibold text-foreground">
                          {stripScheme(r.targetUrl)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatDateTime(r.startedAt)} · {r.overallScore !== null ? `Score ${r.overallScore}/100` : r.status}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            onOpenChange(false);
                            router.push(`/app/reports/${encodeURIComponent(r.id)}`);
                          }}
                          className="h-7 px-2 text-[11px]"
                        >
                          Open <ArrowUpRight className="size-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Move back to Recents"
                          onClick={() => {
                            unlockRun(r.id);
                            toast.success('Moved scan back to Recents');
                          }}
                          className="h-7 px-2 text-[11px]"
                        >
                          <Unlock className="size-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Delete permanently"
                          onClick={() => void onDeleteRun(r.id)}
                          className="h-7 px-2 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'reviews' && (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {lockedReviews.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                    No locked code reviews yet. Lock any review from Code Review Studio to store it here.
                  </p>
                ) : (
                  lockedReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-xs font-semibold text-foreground">
                          {rev.targetName}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {rev.filesScanned} file(s) · Score {rev.overallScore}/100
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            try {
                              window.sessionStorage.setItem('probe_open_review_id_v1', rev.id);
                            } catch { /* ignore */ }
                            onOpenChange(false);
                            router.push('/app/code-review');
                          }}
                          className="h-7 px-2 text-[11px]"
                        >
                          Open
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Move back to Recent reviews"
                          onClick={() => {
                            unlockReview(rev.id);
                            toast.success('Moved code review back to Recents');
                          }}
                          className="h-7 px-2 text-[11px]"
                        >
                          <Unlock className="size-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteLockedReview(rev.id)}
                          className="h-7 px-2 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'folders' && (
              <div className="space-y-3">
                <form onSubmit={handleAddFolder} className="flex gap-2">
                  <Input
                    value={folderInput}
                    onChange={(e) => setFolderInput(e.target.value)}
                    placeholder="C:\Users\dev\private-repo or apps/secret"
                    className="h-8 font-mono text-xs flex-1"
                  />
                  {isDesktopApp && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleBrowseDesktopFolder()}
                      className="h-8 shrink-0 px-2.5 text-xs"
                    >
                      <FolderOpen className="size-3.5" /> Browse
                    </Button>
                  )}
                  <Button type="submit" size="sm" className="h-8 shrink-0 px-3 text-xs">
                    <Plus className="size-3.5" /> Lock Folder
                  </Button>
                </form>

                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {vault.lockedFolders.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border py-7 text-center text-xs text-muted-foreground">
                      Add sensitive local repo folders here. Code Review blocks scanning protected folders whenever Locker is locked.
                    </p>
                  ) : (
                    vault.lockedFolders.map((folder) => (
                      <div
                        key={folder.path}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-foreground">{folder.label}</p>
                          <p className="truncate font-mono text-[10.5px] text-muted-foreground">{folder.path}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              try {
                                window.sessionStorage.setItem(
                                  'probe_codereview_draft_v1',
                                  JSON.stringify({ mode: 'directory', dirPath: folder.path })
                                );
                              } catch { /* ignore */ }
                              onOpenChange(false);
                              router.push('/app/code-review');
                            }}
                            className="h-7 px-2 text-[11px]"
                          >
                            Review
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              removeFolder(folder.path);
                              toast.info('Removed folder from Locker');
                            }}
                            className="h-7 px-2 text-destructive hover:text-destructive"
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
