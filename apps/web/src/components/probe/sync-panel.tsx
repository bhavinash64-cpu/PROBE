'use client';

import React, { useState } from 'react';
import {
  Check,
  ClipboardCopy,
  ExternalLink,
  Link2,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  getOrCreateSyncKey,
  pullWorkspaceSync,
  pushWorkspaceSync,
  setSyncIdentity,
} from '@/lib/probe/workspace-sync';
import { useOperatorSession } from '@/lib/probe/session';

export function WorkspaceSyncPanel() {
  const [session] = useOperatorSession();
  const [syncing, setSyncing] = useState(false);
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [redeemCode, setRedeemCode] = useState('');
  const [emailInput, setEmailInput] = useState(session?.email ?? 'local@probe.dev');
  const [lastMsg, setLastMsg] = useState<string | null>(null);

  const activeEmail = (session?.email ?? 'local@probe.dev').toLowerCase().trim();

  async function handleSyncNow() {
    setSyncing(true);
    try {
      const pushed = await pushWorkspaceSync();
      const pulled = await pullWorkspaceSync();
      if (pushed.ok || pulled.ok) {
        setLastMsg(`Synced at ${new Date().toLocaleTimeString()}`);
        toast.success('Synced workspace across Browser & Desktop');
      } else {
        toast.error(pushed.error ?? pulled.error ?? 'Sync failed');
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleGenerateCode() {
    const syncKey = getOrCreateSyncKey();
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', email: activeEmail, syncKey }),
      });
      const data = (await res.json()) as { code?: string; message?: string };
      if (!res.ok || !data.code) {
        toast.error(data.message ?? 'Could not create link code');
        return;
      }
      setPairCode(data.code);
      void navigator.clipboard.writeText(data.code);
      toast.success(`Link code ${data.code} copied (valid 10 min)`);
    } catch {
      toast.error('Network error generating link code');
    }
  }

  async function handleRedeemCode(e: React.FormEvent) {
    e.preventDefault();
    if (!redeemCode.trim()) return;
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'redeem', code: redeemCode.trim() }),
      });
      const data = (await res.json()) as { email?: string; syncKey?: string; message?: string };
      if (!res.ok || !data.email || !data.syncKey) {
        toast.error(data.message ?? 'Invalid or expired link code');
        return;
      }
      setSyncIdentity(data.email, data.syncKey);
      setRedeemCode('');
      await pullWorkspaceSync();
      toast.success(`Linked to ${data.email} — workspace synced!`);
    } catch {
      toast.error('Network error redeeming link code');
    }
  }

  function handleSaveEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!emailInput.includes('@')) {
      toast.error('Enter a valid email address.');
      return;
    }
    setSyncIdentity(emailInput, getOrCreateSyncKey());
    toast.success(`Workspace account set to ${emailInput.toLowerCase().trim()}`);
  }

  return (
    <div className="space-y-4 rounded-xl border border-border bg-secondary/35 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <Link2 className="size-3.5 text-primary" /> Browser ↔ Desktop Sync (Same User Only)
          </p>
          <p className="text-[11px] text-muted-foreground">
            Keeps runs, screenshots, pinned sites, Target Bay text, Fixes checkmarks, Agents, and Automations identical in Chrome &amp; Probe.exe. BYOK API keys stay local only.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 font-medium text-foreground hover:bg-secondary disabled:opacity-50"
          >
            <RefreshCw className={`size-3 ${syncing ? 'animate-spin' : ''}`} /> Sync now
          </button>
          <a
            href="/app"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-muted-foreground hover:text-foreground"
          >
            Open Web <ExternalLink className="size-3" />
          </a>
        </div>
      </div>

      <form onSubmit={handleSaveEmail} className="flex flex-wrap items-center gap-2">
        <input
          type="email"
          value={emailInput}
          onChange={(e) => setEmailInput(e.target.value)}
          placeholder="you@domain.com"
          className="h-8 flex-1 min-w-[180px] rounded-md border border-border bg-background px-2.5 font-mono text-[11px] text-foreground outline-hidden focus:border-primary"
        />
        <button
          type="submit"
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md bg-primary px-3 text-[11px] font-medium text-primary-foreground hover:opacity-90"
        >
          <Check className="size-3" /> Set Account
        </button>
      </form>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <p className="font-medium text-foreground">Pair another device (10 min)</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGenerateCode()}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-secondary px-2.5 font-mono text-[10.5px] font-medium text-foreground hover:bg-secondary/80"
            >
              <ClipboardCopy className="size-3" /> Generate link code
            </button>
            {pairCode && (
              <span className="rounded bg-primary/10 px-2 py-1 font-mono text-[11px] font-semibold text-primary">
                {pairCode}
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleRedeemCode} className="space-y-2 rounded-lg border border-border bg-card p-3">
          <p className="font-medium text-foreground">Enter link code from Chrome / Desktop</p>
          <div className="flex items-center gap-2">
            <input
              value={redeemCode}
              onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
              placeholder="SYNC-XXXXXX"
              className="h-7 flex-1 min-w-0 rounded-md border border-border bg-background px-2 font-mono text-[11px] text-foreground outline-hidden focus:border-primary"
            />
            <button
              type="submit"
              className="inline-flex h-7 cursor-pointer items-center rounded-md bg-foreground px-2.5 text-[11px] font-medium text-background hover:opacity-90"
            >
              Link
            </button>
          </div>
        </form>
      </div>

      <p className="font-mono text-[10.5px] text-muted-foreground">
        Active sync identity: <strong className="text-foreground">{activeEmail}</strong>
        {lastMsg ? ` · ${lastMsg}` : ''}
      </p>
    </div>
  );
}
