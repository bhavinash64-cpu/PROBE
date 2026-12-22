'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  DEMO_AI_CAP,
  getProviderSpec,
  TOP_AI_PROVIDERS,
  useByokConfig,
} from '@/lib/probe/byok-providers';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

export function ByokProviderPanel() {
  const [byok, setByok, clearByok] = useByokConfig();
  const [fetching, setFetching] = useState(false);
  const [demoQuota, setDemoQuota] = useState<{ used: number; limit: number; remaining: number }>({
    used: 0,
    limit: DEMO_AI_CAP,
    remaining: DEMO_AI_CAP,
  });

  const activeSpec = getProviderSpec(byok.providerId);

  useEffect(() => {
    fetch('/api/ai/models')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { demoQuota?: { used: number; limit: number; remaining: number } } | null) => {
        if (d?.demoQuota) setDemoQuota(d.demoQuota);
      })
      .catch(() => {});
  }, []);

  function selectProvider(providerId: string) {
    const spec = getProviderSpec(providerId);
    setByok({
      ...byok,
      providerId,
      baseUrl: spec.baseUrl,
      model: spec.defaultModel,
      fetchedModels: [],
    });
  }

  async function autoFetchModels() {
    if (!byok.baseUrl.trim()) {
      toast.error('Enter a valid Base URL first.');
      return;
    }
    if (activeSpec.authStyle !== 'none' && !byok.apiKey.trim()) {
      toast.error('Paste your API key to auto-load available models.');
      return;
    }
    setFetching(true);
    try {
      const res = await fetch('/api/ai/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: byok.providerId,
          baseUrl: byok.baseUrl.trim(),
          apiKey: byok.apiKey.trim(),
          authStyle: activeSpec.authStyle,
        }),
      });
      const data = (await res.json()) as { models?: string[]; message?: string };
      if (!res.ok || !data.models) {
        toast.error(data.message ?? 'Could not fetch models from provider.');
        return;
      }
      if (data.models.length === 0) {
        toast.warning('Endpoint responded, but returned 0 models.');
        return;
      }
      const nextModel = data.models.includes(byok.model) ? byok.model : data.models[0]!;
      setByok({
        ...byok,
        enabled: true,
        model: nextModel,
        fetchedModels: data.models,
      });
      toast.success(`Loaded ${data.models.length} live model(s) from ${activeSpec.name}`);
    } catch {
      toast.error('Network error reaching /api/ai/models');
    } finally {
      setFetching(false);
    }
  }

  const demoPct = Math.min(100, Math.round((demoQuota.used / Math.max(1, demoQuota.limit)) * 100));

  return (
    <div className="space-y-5">
      {/* Demo Key Usage Cap Meter */}
      <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-foreground">
              Demo key allowance (temporary)
            </p>
            <p className="text-[11px] text-muted-foreground">
              Hosted demo AI calls are strictly capped at {demoQuota.limit} runs max. Add your own key below for unlimited runs.
            </p>
          </div>
          <span
            className={cn(
              'tabular rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold',
              demoQuota.remaining === 0
                ? 'border-destructive/30 bg-destructive/10 text-destructive'
                : 'border-border bg-card text-foreground'
            )}
          >
            {demoQuota.remaining} / {demoQuota.limit} left
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className={cn(
              'h-full rounded-full transition-all',
              demoPct >= 90 ? 'bg-destructive' : demoPct >= 65 ? 'bg-warning' : 'bg-primary'
            )}
            style={{ width: `${demoPct}%` }}
          />
        </div>
      </div>

      {/* Enable BYOK Header */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <KeyRound className="size-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">
              Use my own API key (BYOK)
            </p>
            <p className="text-[11px] text-muted-foreground">
              Stored locally in your browser only — never saved to Probe&apos;s database.
            </p>
          </div>
        </div>
        <Switch
          checked={byok.enabled}
          onCheckedChange={(v) => setByok({ ...byok, enabled: v })}
        />
      </div>

      {/* Provider Picker (Top 20 + Custom) */}
      <div className="space-y-4 rounded-xl border border-border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Provider (20 + Custom)
            </span>
            <select
              value={byok.providerId}
              onChange={(e) => selectProvider(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-hidden focus:border-primary"
            >
              {TOP_AI_PROVIDERS.map((p, idx) => (
                <option key={p.id} value={p.id}>
                  {idx < 20 ? `${idx + 1}. ` : ''}{p.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col justify-end space-y-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Capabilities &amp; Key Link
            </span>
            <div className="flex h-9 items-center justify-between gap-2 rounded-md border border-border bg-secondary/40 px-3 text-xs">
              <span className="font-mono text-[10.5px] text-muted-foreground">
                {activeSpec.supportsVision ? 'Vision + Code' : 'Code / Text'}
              </span>
              {activeSpec.keysPageUrl ? (
                <a
                  href={activeSpec.keysPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  Get API key <ExternalLink className="size-3" />
                </a>
              ) : (
                <span className="text-muted-foreground">Self-hosted URL</span>
              )}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">{activeSpec.note}</p>

        {/* Base URL */}
        <label className="block space-y-1.5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            API Base URL
          </span>
          <input
            value={byok.baseUrl}
            onChange={(e) => setByok({ ...byok, baseUrl: e.target.value })}
            placeholder="https://api.example.com/v1"
            className="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-hidden focus:border-primary"
          />
        </label>

        {/* API Key */}
        <label className="block space-y-1.5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            API Key {activeSpec.authStyle === 'none' ? '(optional for local Ollama)' : ''}
          </span>
          <input
            type="password"
            autoComplete="off"
            value={byok.apiKey}
            onChange={(e) =>
              setByok({ ...byok, apiKey: e.target.value, enabled: Boolean(e.target.value.trim()) || byok.enabled })
            }
            placeholder={activeSpec.authStyle === 'none' ? 'Not required locally' : 'sk-... / paste your key'}
            className="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-hidden focus:border-primary"
          />
        </label>

        {/* Model Selector + Auto-Fetch */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Model {byok.fetchedModels.length > 0 ? `(${byok.fetchedModels.length} live loaded)` : ''}
            </span>
            <button
              type="button"
              disabled={fetching}
              onClick={() => void autoFetchModels()}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border bg-secondary px-2 font-mono text-[10px] font-medium text-foreground hover:bg-secondary/80 disabled:opacity-50"
            >
              <RefreshCw className={cn('size-2.5', fetching && 'animate-spin')} />
              {fetching ? 'Fetching...' : 'Auto-fetch models'}
            </button>
          </div>

          {byok.fetchedModels.length > 0 ? (
            <select
              value={byok.model}
              onChange={(e) => setByok({ ...byok, model: e.target.value })}
              className="h-9 w-full rounded-md border border-border bg-background px-2.5 font-mono text-xs text-foreground outline-hidden focus:border-primary"
            >
              {byok.fetchedModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={byok.model}
              onChange={(e) => setByok({ ...byok, model: e.target.value })}
              placeholder="provider/model-id"
              className="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-xs text-foreground outline-hidden focus:border-primary"
            />
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            {byok.enabled && (byok.apiKey.trim() || activeSpec.authStyle === 'none') ? (
              <>
                <Check className="size-3.5 text-success" />
                Active: {activeSpec.name} ({byok.model || 'default'})
              </>
            ) : (
              <>Using capped demo allowance ({demoQuota.remaining}/{demoQuota.limit} left)</>
            )}
          </span>

          <button
            type="button"
            onClick={() => {
              clearByok();
              toast.success('Removed saved BYOK API key');
            }}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border px-2.5 text-[11px] text-muted-foreground hover:border-destructive/40 hover:text-destructive"
          >
            <Trash2 className="size-3" /> Clear Key
          </button>
        </div>
      </div>
    </div>
  );
}
