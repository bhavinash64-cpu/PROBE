'use client';

import React, { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Cloud,
  Flame,
  Globe,
  Laptop,
  Loader2,
  Monitor,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { CATEGORIES, CATEGORY_LABEL } from '@/lib/probe/constants';
import '@/lib/probe/desktop-bridge';
import { usePreferences } from '@/lib/probe/preferences';
import { useWorkspaceInvalidate } from '@/lib/probe/queries';
import type { CategoryKey, Device } from '@/lib/probe/types';
import { validateScanUrl } from '@/lib/probe/url';
import { cn } from '@/lib/utils';

type ExecutionChoice = 'safe_cloud' | 'local_dev' | 'local_stress';

const VIEWPORT_OPTIONS: Array<{
  value: Device;
  label: string;
  size: string;
  hint: string;
  icon: typeof Monitor;
}> = [
  { value: 'desktop', label: 'Desktop', size: '1440 × 900', hint: 'Primary layout, desktop nav & CWV', icon: Monitor },
  { value: 'tablet', label: 'Tablet', size: '768 × 1024', hint: 'Responsive breakpoint & wrapping', icon: Tablet },
  { value: 'mobile', label: 'Mobile', size: '390 × 844', hint: 'Overflow, clipping & 44px touch targets', icon: Smartphone },
];

const MODULE_DESCRIPTIONS: Record<CategoryKey, string> = {
  reliability: 'Uncaught JS errors, React hydration mismatches, HTTP 4xx/5xx, and dead buttons.',
  uiux: 'Horizontal overflow, clipped text, overlapping interactive controls, and mobile tap size.',
  performance: 'LCP, CLS, measured click-to-paint INP latency, TTFB, and heavy static assets.',
  security: 'Client-exposed secrets, missing response headers, cookie flags, source maps, SSRF blocks.',
  seo_a11y: 'Document titles, descriptions, canonical links, heading hierarchy, and image alt attributes.',
};

function NewScanInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [prefs] = usePreferences();

  const initialUrl = searchParams?.get('url') ?? '';
  const [url, setUrl] = useState(initialUrl);
  const [mode, setMode] = useState<ExecutionChoice>(
    /localhost|127\.0\.0\.1/i.test(initialUrl) ? 'local_dev' : 'safe_cloud'
  );
  const [viewports, setViewports] = useState<Device[]>(['desktop', 'tablet', 'mobile']);
  const [modules, setModules] = useState<CategoryKey[]>(
    CATEGORIES.filter((c) => c !== 'security')
  );
  const [aiCritic, setAiCritic] = useState(true);
  const [aiProvider, setAiProvider] = useState<'auto' | 'openrouter' | 'nvidia'>('auto');
  const [maxPages, setMaxPages] = useState(3);
  const [maxActions, setMaxActions] = useState(18);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [desktopScanning, setDesktopScanning] = useState(false);
  const invalidateWorkspace = useWorkspaceInvalidate();

  useEffect(() => {
    setIsDesktopApp(Boolean(window.probeDesktop?.isDesktop));
  }, []);

  useEffect(() => {
    setViewports(prefs.defaultDevices.length > 0 ? prefs.defaultDevices : ['desktop', 'tablet', 'mobile']);
    setAiCritic(prefs.aiSuggestions);
    setAiProvider(prefs.preferredAiProvider);
  }, [prefs]);

  const urlCheck = useMemo(() => {
    if (mode !== 'safe_cloud') {
      const trimmed = url.trim();
      if (!trimmed) return { ok: false as const, error: 'Enter your local development URL (e.g. http://localhost:3000).' };
      if (!/^https?:\/\//i.test(trimmed)) return { ok: true as const, url: `http://${trimmed}`, host: trimmed };
      return { ok: true as const, url: trimmed, host: trimmed };
    }
    return validateScanUrl(url);
  }, [url, mode]);

  const configError = useMemo(() => {
    if (!url.trim()) return 'Enter a target URL above.';
    if (!urlCheck.ok) return urlCheck.error;
    if (viewports.length === 0) return 'Select at least one viewport to inspect.';
    if (modules.length === 0) return 'Enable at least one inspection module.';
    return null;
  }, [url, urlCheck, viewports, modules]);

  function toggleViewport(v: Device) {
    setViewports((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));
  }

  function toggleModule(m: CategoryKey) {
    setModules((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  }

  const cliCommand = useMemo(() => {
    const target = urlCheck.ok ? urlCheck.url : 'http://localhost:3000';
    const stressFlag = mode === 'local_stress' ? ' --stress' : '';
    const aiFlag = aiCritic ? '' : ' --no-ai';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `node packages/cli/dist/index.js scan ${target}${stressFlag}${aiFlag} --max-pages ${maxPages} --max-actions ${maxActions} --repo . --upload ${origin}`;
  }, [urlCheck, mode, aiCritic, maxPages, maxActions]);

  async function handleStartInspection(e: FormEvent) {
    e.preventDefault();
    if (!urlCheck.ok) {
      setError(urlCheck.error);
      return;
    }
    if (configError) {
      setError(configError);
      return;
    }

    if (mode !== 'safe_cloud') {
      if (isDesktopApp && window.probeDesktop?.runLocalScan) {
        setDesktopScanning(true);
        try {
          const isDeepPreset = maxPages >= 10 || maxActions >= 60;
          const report = await window.probeDesktop.runLocalScan({
            url: urlCheck.url,
            stress: mode === 'local_stress',
            deepSoak: isDeepPreset,
            maxPages,
            maxActions,
          });
          await fetch('/api/cli/telemetry', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ report }),
          }).catch(() => null);
          await invalidateWorkspace();
          toast.success(`Desktop scan finished (${report.overallScore ?? 'N/A'}/100)`);
          router.push(`/app/reports/${encodeURIComponent(report.runId)}`);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Local desktop scan failed.');
        } finally {
          setDesktopScanning(false);
        }
        return;
      }
      void navigator.clipboard.writeText(cliCommand);
      toast.success('Copied exact CLI command', {
        description: 'Run this command in your project terminal to stream findings back into Probe.',
      });
      return;
    }

    const isDeepPreset = maxPages >= 10 || maxActions >= 60;
    const qs = new URLSearchParams({
      url: urlCheck.url,
      viewports: viewports.join(','),
      maxPages: String(maxPages),
      maxActions: String(maxActions),
      skipAi: aiCritic ? '0' : '1',
      aiProvider,
      ...(isDeepPreset ? { deepSoak: '1' } : {}),
    });
    router.push(`/app/live?${qs.toString()}`);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-[22px] font-semibold tracking-tight text-foreground">
          Configure Browser Inspection
        </h2>
        <p className="text-sm text-muted-foreground">
          Define target access mode, responsive viewports, deterministic modules, and execution bounds before dispatching Playwright.
        </p>
      </div>

      <form onSubmit={handleStartInspection} noValidate className="space-y-5">
        {/* SECTION A: TARGET & MODE */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                Section A · Target
              </span>
              <h3 className="text-[15px] font-semibold text-foreground">Target URL &amp; Execution Mode</h3>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              <ShieldCheck className="size-3.5 text-success" />
              {mode === 'safe_cloud' ? 'SSRF + Write Guard Active' : 'Local Machine Context'}
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {(
              [
                {
                  id: 'safe_cloud',
                  label: 'Safe Cloud',
                  desc: 'Public URLs · Read-only Safe Mode',
                  icon: Cloud,
                },
                {
                  id: 'local_dev',
                  label: 'Local CLI',
                  desc: 'localhost without public tunnels',
                  icon: Terminal,
                },
                {
                  id: 'local_stress',
                  label: 'Local Stress',
                  desc: 'Double-click & input edge probes',
                  icon: Flame,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setMode(opt.id);
                  setError(null);
                }}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-left transition-colors',
                  mode === opt.id
                    ? 'border-primary bg-primary/5 text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                )}
              >
                <opt.icon className={cn('mt-0.5 size-4 shrink-0', mode === opt.id && 'text-primary')} />
                <span>
                  <span className="block text-xs font-semibold text-foreground">{opt.label}</span>
                  <span className="block text-[11px] text-muted-foreground">{opt.desc}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="target-url-input" className="text-xs font-medium">
              Application URL
            </Label>
            <div className="relative">
              <Globe className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="target-url-input"
                type="url"
                value={url}
                onChange={(e) => {
                  const val = e.target.value;
                  setUrl(val);
                  if (/localhost|127\.0\.0\.1/i.test(val) && mode === 'safe_cloud') {
                    setMode('local_dev');
                  }
                  if (error) setError(null);
                }}
                placeholder={mode === 'safe_cloud' ? 'https://your-app.com' : 'http://localhost:3000'}
                spellCheck={false}
                className={cn(
                  'h-10 pl-9 font-mono text-sm',
                  error && 'border-destructive focus-visible:ring-destructive'
                )}
              />
            </div>
            {error ? (
              <p role="alert" className="flex items-center gap-1.5 text-xs text-destructive">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>{error}</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {mode === 'safe_cloud'
                  ? 'Hosted workers enforce DNS rebinding & SSRF blocking, halt cleanly on CAPTCHAs, and never submit payments or destructive requests.'
                  : 'Local CLI executes Chromium inside your machine with zero external tunnels. Sensitive .env files are excluded automatically.'}
              </p>
            )}
          </div>
        </section>

        {/* SECTION B: VIEWPORTS */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft space-y-3">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
              Section B · Viewports
            </span>
            <h3 className="text-[15px] font-semibold text-foreground">Selectable Screen Sizes</h3>
            <p className="text-xs text-muted-foreground">
              Each viewport captures an isolated layout measurement and visual evidence frame.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {VIEWPORT_OPTIONS.map((vp) => {
              const selected = viewports.includes(vp.value);
              return (
                <button
                  key={vp.value}
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  onClick={() => toggleViewport(vp.value)}
                  className={cn(
                    'flex cursor-pointer flex-col gap-2 rounded-lg border p-3.5 text-left transition-colors',
                    selected
                      ? 'border-primary bg-primary/5'
                      : 'border-border bg-background hover:bg-secondary/60'
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <vp.icon className={cn('size-4', selected ? 'text-primary' : 'text-muted-foreground')} />
                    <span
                      className={cn(
                        'flex size-4 items-center justify-center rounded border text-[10px]',
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-input bg-background'
                      )}
                    >
                      {selected ? <Check className="size-3" /> : null}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">{vp.label}</p>
                    <p className="font-mono text-[11px] text-primary">{vp.size}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{vp.hint}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* SECTION C: INSPECTION MODULES */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft space-y-4">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
              Section C · Inspection Modules
            </span>
            <h3 className="text-[15px] font-semibold text-foreground">Signal Collectors &amp; AI Critic</h3>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {CATEGORIES.map((cat) => {
              const isPausedSecurity = cat === 'security' && mode === 'safe_cloud';
              return (
                <label
                  key={cat}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border border-border bg-background p-3 transition-colors',
                    isPausedSecurity
                      ? 'opacity-65 cursor-not-allowed'
                      : 'cursor-pointer hover:bg-secondary/40'
                  )}
                >
                  <Checkbox
                    className="mt-0.5"
                    checked={!isPausedSecurity && modules.includes(cat)}
                    disabled={isPausedSecurity}
                    onCheckedChange={() => {
                      if (!isPausedSecurity) toggleModule(cat);
                    }}
                  />
                  <span className="space-y-0.5 flex-1">
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                      {CATEGORY_LABEL[cat]}
                      {isPausedSecurity && (
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          Paused
                        </span>
                      )}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {isPausedSecurity
                        ? 'Security checks paused during current preview — reported honestly as Not Tested.'
                        : MODULE_DESCRIPTIONS[cat]}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-secondary/40 p-3.5">
            <div className="space-y-0.5">
              <Label htmlFor="ai-critic-switch" className="flex items-center gap-1.5 text-sm font-medium">
                <Sparkles className="size-3.5 text-primary" />
                AI Visual Critic (NVIDIA / OpenRouter)
              </Label>
              <p className="text-xs text-muted-foreground">
                Evaluates desktop &amp; mobile screenshots anchored strictly in DOM facts. Suggestions below 75% confidence are discarded.
              </p>
            </div>
            <Switch id="ai-critic-switch" checked={aiCritic} onCheckedChange={setAiCritic} />
          </div>
        </section>

        {/* SECTION D: EXECUTION SETTINGS (Progressive Disclosure) */}
        <section className="rounded-xl border border-border bg-card shadow-soft overflow-hidden">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            aria-expanded={advancedOpen}
            className="flex w-full cursor-pointer items-center justify-between px-5 py-4 text-left hover:bg-secondary/40 transition-colors"
          >
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                Section D · Execution Limits
              </span>
              <h3 className="text-[15px] font-semibold text-foreground">
                Bounds &amp; AI Routing ({maxPages} pages · {maxActions} bot clicks · {aiProvider})
              </h3>
            </div>
            {advancedOpen ? (
              <ChevronUp className="size-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="size-4 text-muted-foreground" />
            )}
          </button>

          {advancedOpen && (
            <div className="border-t border-border p-5 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-muted-foreground mr-1">Depth Preset:</span>
                {[
                  { label: 'Quick (~45s)', pages: 2, actions: 10 },
                  { label: 'Standard (~2m)', pages: 5, actions: 24 },
                  { label: 'Deep Soak (5–10m)', pages: 20, actions: 100 },
                ].map((preset) => {
                  const active = maxPages === preset.pages && maxActions === preset.actions;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setMaxPages(preset.pages);
                        setMaxActions(preset.actions);
                      }}
                      className={cn(
                        'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background text-foreground hover:bg-secondary'
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-5 sm:grid-cols-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium">
                  <Label htmlFor="max-pages-range">Max Pages</Label>
                  <span className="tabular font-mono text-primary">{maxPages}</span>
                </div>
                <input
                  id="max-pages-range"
                  type="range"
                  min={1}
                  max={25}
                  value={maxPages}
                  onChange={(e) => setMaxPages(Number(e.target.value))}
                  className="w-full accent-primary cursor-pointer"
                />
                <p className="text-[11px] text-muted-foreground">Same-origin routes explored (1–25).</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium">
                  <Label htmlFor="max-actions-range">Max Bot Clicks</Label>
                  <span className="tabular font-mono text-primary">{maxActions}</span>
                </div>
                <input
                  id="max-actions-range"
                  type="range"
                  min={4}
                  max={120}
                  step={2}
                  value={maxActions}
                  onChange={(e) => setMaxActions(Number(e.target.value))}
                  className="w-full accent-primary cursor-pointer"
                />
                <p className="text-[11px] text-muted-foreground">Interactive controls tested (4–120).</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ai-provider-select" className="text-xs font-medium">
                  AI Provider Route
                </Label>
                <select
                  id="ai-provider-select"
                  value={aiProvider}
                  onChange={(e) => setAiProvider(e.target.value as 'auto' | 'openrouter' | 'nvidia')}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-hidden focus:border-ring"
                >
                  <option value="auto">Auto (NVIDIA NIM → OpenRouter)</option>
                  <option value="openrouter">OpenRouter only</option>
                  <option value="nvidia">NVIDIA NIM only</option>
                </select>
                <p className="text-[11px] text-muted-foreground">Used only when AI Visual Critic is enabled.</p>
              </div>
              </div>
            </div>
          )}
        </section>

        {/* Configuration Confirmation Summary & CTA */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-foreground">Configuration Summary</p>
            <p className="text-xs text-muted-foreground truncate">
              {urlCheck.ok ? urlCheck.url : 'No valid URL'} · {viewports.length} viewport(s) ·{' '}
              {modules.length} module(s) · up to {maxPages} page(s) &amp; {maxActions} click(s) ·{' '}
              {aiCritic ? `AI ${aiProvider}` : 'Deterministic only'}
            </p>
            {mode !== 'safe_cloud' && (
              isDesktopApp ? (
                <div className="inline-flex items-center gap-2 rounded bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
                  <Laptop className="size-3.5 shrink-0" />
                  Probe Desktop Native Runner ready — runs local Playwright directly with zero CLI setup.
                </div>
              ) : (
                <code className="block truncate rounded bg-secondary px-2 py-1 font-mono text-[11px] text-foreground">
                  {cliCommand}
                </code>
              )
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {mode !== 'safe_cloud' && !isDesktopApp && (
              <Button variant="outline" type="button" asChild>
                <Link href="/app/cli">Pairing Guide</Link>
              </Button>
            )}
            <Button
              type="submit"
              disabled={Boolean(configError) || desktopScanning}
              className="h-10 bg-primary px-6 text-primary-foreground hover:opacity-90"
            >
              {desktopScanning ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Running Desktop Scan...
                </>
              ) : mode === 'safe_cloud' ? (
                <>
                  Start Inspection <ArrowRight className="size-4" />
                </>
              ) : isDesktopApp ? (
                <>
                  <Laptop className="size-4" /> Run in Desktop App
                </>
              ) : (
                <>
                  <ClipboardCopy className="size-4" /> Copy CLI Command
                </>
              )}
            </Button>
          </div>
        </section>
      </form>
    </div>
  );
}

export default function NewScanPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading configuration...</div>}>
      <NewScanInner />
    </Suspense>
  );
}
