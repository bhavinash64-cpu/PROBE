'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  CalendarClock,
  ClipboardCopy,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  CADENCE_SPEC,
  DEPTH_LIMITS,
  useAutomations,
  type AutomationCadence,
  type AutomationRule,
  type DepthPreset,
} from '@/lib/probe/engine-config';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import { validateScanUrl } from '@/lib/probe/url';
import { cn } from '@/lib/utils';

function buildWorkflowSnippet(rule: AutomationRule): string {
  const depth = DEPTH_LIMITS[rule.depth];
  return [
    `# Probe regression gate — ${rule.name}`,
    `name: probe-${rule.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    `on:`,
    rule.cadence === 'manual'
      ? `  workflow_dispatch:`
      : `  schedule:\n    - cron: '${CADENCE_SPEC[rule.cadence].cron}'`,
    `jobs:`,
    `  audit:`,
    `    runs-on: ubuntu-latest`,
    `    steps:`,
    `      - run: npx probe-qa ${rule.targetUrl} --max-pages ${depth.pages} --max-actions ${depth.actions} --min-score ${rule.scoreGate}`,
  ].join('\n');
}

export default function AutomationsPage() {
  const router = useRouter();
  const [rules, setRules] = useAutomations();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [cadence, setCadence] = useState<AutomationCadence>('daily');
  const [depth, setDepth] = useState<DepthPreset>('standard');
  const [scoreGate, setScoreGate] = useState(85);
  const [runningId, setRunningId] = useState<string | null>(null);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const check = validateScanUrl(targetUrl);
    if (!check.ok) {
      toast.error(check.error);
      return;
    }
    const rule: AutomationRule = {
      id: `auto_${Date.now().toString(36)}`,
      name: name.trim() || `${stripScheme(check.url)} Watch`,
      targetUrl: check.url,
      cadence,
      depth,
      scoreGate: Math.max(50, Math.min(99, scoreGate)),
      enabled: true,
      createdAt: new Date().toISOString(),
      runCount: 0,
    };
    setRules([rule, ...rules]);
    setName('');
    setTargetUrl('');
    setShowCreate(false);
    toast.success(`Watcher "${rule.name}" created`);
  }

  function toggleEnabled(id: string) {
    setRules(rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  }

  function deleteRule(id: string) {
    setRules(rules.filter((r) => r.id !== id));
    toast.success('Watcher deleted');
  }

  async function runRuleNow(rule: AutomationRule) {
    setRunningId(rule.id);
    try {
      const limits = DEPTH_LIMITS[rule.depth];
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: rule.targetUrl,
          executionMode: 'safe_cloud',
          maxPages: limits.pages,
          maxActions: limits.actions,
          skipSecurity: false,
        }),
      });
      const data = (await res.json()) as { run?: { id: string; status: string }; message?: string };
      if (!res.ok || !data.run) {
        toast.error(data.message ?? 'Failed to dispatch scan');
        return;
      }
      const runId = data.run.id;
      setRules(
        rules.map((r) =>
          r.id === rule.id
            ? {
                ...r,
                lastRunId: runId,
                lastRunStatus: 'queued',
                lastRunAt: new Date().toISOString(),
                runCount: r.runCount + 1,
              }
            : r
        )
      );
      toast.success(`Dispatched "${rule.name}" — opening Live Swarm`);
      router.push(`/app/live?runId=${encodeURIComponent(runId)}`);
    } catch {
      toast.error('Network error dispatching scan');
    } finally {
      setRunningId(null);
    }
  }

  const activeCount = rules.filter((r) => r.enabled).length;

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-foreground">
              Automations
            </h1>
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
              {activeCount} Active · Local watchers
            </span>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Define regression gates, cadences, and depth profiles for your apps. Run immediately via Probe&apos;s live API or copy the ready-to-paste GitHub Actions workflow.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90 self-start sm:self-auto"
        >
          <Plus className="size-3.5" /> New Watcher
        </button>
      </div>

      {/* Honest Runtime Notice */}
      <div className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
        <strong className="text-foreground">How execution works:</strong> Rules are saved locally in this workspace and execute immediately via <code className="font-mono text-foreground">POST /api/runs</code> when you click <strong>Run Now</strong>. Use <strong>Copy CI YAML</strong> to run automated cron/PR gates in GitHub Actions until hosted Cloud Cron is connected.
      </div>

      {/* Create Watcher Form */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-primary/40 bg-card p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-foreground">Create Regression Watcher</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Watcher Name
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Production Landing Gate"
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-xs text-foreground outline-hidden focus:border-primary"
              />
            </label>
            <label className="space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Target URL
              </span>
              <input
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example.com"
                className="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-hidden focus:border-primary"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Cadence
              </span>
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as AutomationCadence)}
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-hidden"
              >
                {(['manual', 'hourly', 'daily', 'weekly'] as AutomationCadence[]).map((c) => (
                  <option key={c} value={c}>
                    {CADENCE_SPEC[c].label} ({CADENCE_SPEC[c].cron})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Depth Profile
              </span>
              <select
                value={depth}
                onChange={(e) => setDepth(e.target.value as DepthPreset)}
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-hidden"
              >
                {(['quick', 'standard', 'soak'] as DepthPreset[]).map((d) => (
                  <option key={d} value={d}>
                    {DEPTH_LIMITS[d].label} ({DEPTH_LIMITS[d].pages}p · {DEPTH_LIMITS[d].actions} acts)
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Score Gate (Min / 100)
              </span>
              <input
                type="number"
                min={50}
                max={99}
                value={scoreGate}
                onChange={(e) => setScoreGate(Number(e.target.value))}
                className="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-hidden focus:border-primary"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="inline-flex h-8 cursor-pointer items-center rounded-md border border-border bg-background px-3 text-xs text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex h-8 cursor-pointer items-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              Save Watcher
            </button>
          </div>
        </form>
      )}

      {/* Watchers List */}
      {rules.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center space-y-3">
          <CalendarClock className="mx-auto size-7 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">No watchers configured yet</p>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Create a watcher for your production app or staging site to trigger instant regression scans and export CI workflow gates.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground"
          >
            <Plus className="size-3.5" /> Create First Watcher
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className={cn(
                'flex flex-col gap-4 rounded-xl border bg-card p-4 transition-colors sm:flex-row sm:items-center sm:justify-between',
                rule.enabled ? 'border-border' : 'border-border/50 opacity-65'
              )}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rule.enabled}
                    onClick={() => toggleEnabled(rule.id)}
                    className={cn(
                      'inline-flex h-4.5 w-8 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors',
                      rule.enabled ? 'bg-success' : 'bg-secondary border border-border'
                    )}
                  >
                    <span
                      className={cn(
                        'size-3.5 rounded-full bg-white transition-transform',
                        rule.enabled ? 'translate-x-3.5' : 'translate-x-0'
                      )}
                    />
                  </button>
                  <p className="text-sm font-semibold text-foreground">{rule.name}</p>
                  <span className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {CADENCE_SPEC[rule.cadence].label}
                  </span>
                  <span className="rounded-md border border-border px-1.5 py-0.5 font-mono text-[10px] text-foreground tabular">
                    Gate ≥ {rule.scoreGate}
                  </span>
                </div>

                <p className="truncate font-mono text-xs text-muted-foreground">
                  {rule.targetUrl} · {DEPTH_LIMITS[rule.depth].label} ({DEPTH_LIMITS[rule.depth].pages}p / {DEPTH_LIMITS[rule.depth].actions} acts)
                </p>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
                  <span>cron: {CADENCE_SPEC[rule.cadence].cron}</span>
                  <span>runs: {rule.runCount}</span>
                  {rule.lastRunAt && <span>last: {formatDateTime(rule.lastRunAt)}</span>}
                  {rule.lastRunId && (
                    <Link
                      href={`/app/reports/${encodeURIComponent(rule.lastRunId)}`}
                      className="inline-flex items-center gap-0.5 text-primary hover:underline"
                    >
                      Last run <ArrowUpRight className="size-3" />
                    </Link>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(buildWorkflowSnippet(rule));
                    toast.success('Copied GitHub Actions workflow YAML');
                  }}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <ClipboardCopy className="size-3.5" /> CI YAML
                </button>
                <button
                  type="button"
                  disabled={runningId === rule.id}
                  onClick={() => void runRuleNow(rule)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  <Play className="size-3.5" />
                  {runningId === rule.id ? 'Starting...' : 'Run Now'}
                </button>
                <button
                  type="button"
                  onClick={() => deleteRule(rule.id)}
                  aria-label="Delete watcher"
                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
