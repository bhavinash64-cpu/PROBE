'use client';

import React, { useState } from 'react';
import { Check, ExternalLink, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import {
  pullWorkspaceSync,
  pushWorkspaceSync,
  setSyncAccountEmail,
} from '@/lib/probe/workspace-sync';
import { useOperatorSession } from '@/lib/probe/session';

export function WorkspaceSyncPanel() {
  const [session] = useOperatorSession();
  const [syncing, setSyncing] = useState(false);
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
        toast.success('Synced automatically for this account');
      } else {
        toast.error(pushed.error ?? pulled.error ?? 'Sync failed');
      }
    } finally {
      setSyncing(false);
    }
  }

  function handleSaveEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!emailInput.includes('@')) {
      toast.error('Enter a valid email address.');
      return;
    }
    setSyncAccountEmail(emailInput);
    toast.success(`Synced workspace switched to ${emailInput.toLowerCase().trim()}`);
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-secondary/35 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="font-semibold text-foreground">
            Automatic account sync (Browser &amp; Desktop)
          </p>
          <p className="text-[11px] text-muted-foreground">
            Sign in with the same email on Chrome and Probe.exe — runs, screenshots, entered text, pins, Fixes, Agents, and Automations stay identical with zero codes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncNow()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 font-medium text-foreground hover:bg-secondary disabled:opacity-50"
          >
            <RefreshCw className={`size-3 ${syncing ? 'animate-spin' : ''}`} /> Sync now
          </button>
          <a
            href="/app"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-3 text-muted-foreground hover:text-foreground"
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
          className="h-8 flex-1 min-w-[180px] rounded-full border border-border bg-background px-3.5 font-mono text-[11px] text-foreground outline-hidden focus:border-primary"
        />
        <button
          type="submit"
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-primary px-3.5 text-[11px] font-medium text-primary-foreground hover:opacity-90"
        >
          <Check className="size-3" /> Use Account
        </button>
      </form>

      <p className="font-mono text-[10.5px] text-muted-foreground">
        Synced as: <strong className="text-foreground">{activeEmail}</strong>
        {lastMsg ? ` · ${lastMsg}` : ''}
      </p>
    </div>
  );
}
