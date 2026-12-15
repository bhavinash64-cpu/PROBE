'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, Globe, Info, Monitor, Smartphone, Terminal } from 'lucide-react';

import { PageHeader, Panel } from '@/components/probe/primitives';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { CATEGORIES, CATEGORY_FLAG, CATEGORY_LABEL, DEPTHS } from '@/lib/probe/constants';
import { usePreferences } from '@/lib/probe/preferences';
import type { CategoryKey, Device, ScanDepth } from '@/lib/probe/types';
import { validateScanUrl } from '@/lib/probe/url';
import { cn } from '@/lib/utils';

const DEVICES: { value: Device; label: string; hint: string; icon: typeof Monitor }[] = [
  { value: 'desktop', label: 'Desktop', hint: '1440 × 900 viewport', icon: Monitor },
  { value: 'mobile', label: 'Mobile', hint: '390 × 844, touch, throttled network', icon: Smartphone },
];

const CATEGORY_HINT: Record<CategoryKey, string> = {
  reliability: 'Console errors, failed requests, broken links',
  uiux: 'Layout, overflow, contrast at each viewport',
  performance: 'Core Web Vitals and heavy assets',
  security: 'Exposed secrets and missing headers',
  seo_a11y: 'Meta tags, alt text, structure',
};

function NewScanInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [prefs] = usePreferences();

  const [url, setUrl] = useState(searchParams?.get('url') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<Device[]>(['desktop', 'mobile']);
  const [depth, setDepth] = useState<ScanDepth>('standard');
  const [categories, setCategories] = useState<CategoryKey[]>(CATEGORIES);
  const [ai, setAi] = useState(true);

  useEffect(() => {
    setDevices(prefs.defaultDevices);
    setDepth(prefs.defaultDepth);
    setAi(prefs.aiSuggestions);
  }, [prefs]);

  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  const configError =
    devices.length === 0 ? 'Choose at least one device to inspect.' : categories.length === 0 ? 'Choose at least one area to test.' : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = validateScanUrl(url);
    if (!result.ok) {
      setError(result.error);
      document.getElementById('scan-url')?.focus();
      return;
    }
    if (configError) return;
    const flags =
      (devices.includes('desktop') ? 'd' : '') +
      (devices.includes('mobile') ? 'm' : '') +
      CATEGORIES.filter((c) => categories.includes(c)).map((c) => CATEGORY_FLAG[c]).join('');
    router.push(`/app/live?url=${encodeURIComponent(result.url)}&flags=${encodeURIComponent(flags)}&depth=${encodeURIComponent(depth)}`);
  };

  const isLocal = /localhost|127\.0\.0\.1/i.test(url);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 sm:p-8">
      <PageHeader title="New scan" description="Point Probe at a site. It opens the pages in a real browser, records what breaks and writes up the fixes." />

      <form onSubmit={submit} noValidate className="space-y-4">
        <Panel className="p-5 sm:p-6">
          <Label htmlFor="scan-url" className="text-sm font-medium">Website address</Label>
          <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="relative">
              <Globe className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="scan-url"
                type="url"
                inputMode="url"
                autoComplete="url"
                autoFocus
                spellCheck={false}
                placeholder="https://your-app.com"
                value={url}
                onChange={(e) => { setUrl(e.target.value); if (error) setError(null); }}
                aria-invalid={error !== null}
                aria-describedby={error ? 'scan-url-error' : 'scan-url-hint'}
                className={cn('h-11 pl-9 font-mono text-sm', error && 'border-destructive focus-visible:ring-destructive')}
              />
            </div>
            <Button type="submit" size="lg" className="h-11 px-5" disabled={configError !== null}>
              Start scan <ArrowRight />
            </Button>
          </div>
          {error ? (
            <p id="scan-url-error" role="alert" className="mt-2 flex items-start gap-1.5 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>
                {error}{' '}
                {isLocal ? <Link href="/app/cli" className="font-medium underline underline-offset-4">Open CLI setup</Link> : null}
              </span>
            </p>
          ) : (
            <p id="scan-url-hint" className="mt-2 text-xs text-muted-foreground">
              Use a public address. Probe starts here and follows links on the same domain.
            </p>
          )}
        </Panel>

        <Panel className="divide-y divide-border">
          <fieldset className="p-5 sm:p-6">
            <legend className="float-left text-sm font-medium">Devices</legend>
            <p className="clear-both pt-1 text-xs text-muted-foreground">Each device runs separately. Anything you leave out is reported as not tested.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {DEVICES.map((d) => {
                const on = devices.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setDevices(toggle(devices, d.value))}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
                      on ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50'
                    )}
                  >
                    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-md border', on ? 'border-primary/30 bg-background text-primary' : 'border-border text-muted-foreground')}>
                      <d.icon className="size-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{d.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{d.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="p-5 sm:p-6">
            <legend className="float-left text-sm font-medium">Depth</legend>
            <p className="clear-both pt-1 text-xs text-muted-foreground">How many pages Probe explores from the starting address.</p>
            <div role="radiogroup" aria-label="Scan depth" className="mt-3 grid gap-3 sm:grid-cols-3">
              {DEPTHS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  role="radio"
                  aria-checked={depth === d.value}
                  onClick={() => setDepth(d.value)}
                  className={cn(
                    'cursor-pointer rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
                    depth === d.value ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50'
                  )}
                >
                  <span className="block text-sm font-medium">{d.label}</span>
                  <span className="block text-xs text-muted-foreground">{d.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="p-5 sm:p-6">
            <legend className="float-left text-sm font-medium">What to test</legend>
            <p className="clear-both pt-1 text-xs text-muted-foreground">All areas are on by default.</p>
            <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {CATEGORIES.map((c) => (
                <label key={c} className="flex cursor-pointer items-start gap-3">
                  <Checkbox className="mt-0.5" checked={categories.includes(c)} onCheckedChange={() => setCategories(toggle(categories, c))} />
                  <span>
                    <span className="block text-sm font-medium">{CATEGORY_LABEL[c]}</span>
                    <span className="block text-xs text-muted-foreground">{CATEGORY_HINT[c]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex items-start justify-between gap-4 p-5 sm:p-6">
            <div>
              <Label htmlFor="ai-suggestions" className="text-sm font-medium">Include AI suggestions</Label>
              <p className="mt-1 text-xs text-muted-foreground">Extra ideas Probe infers but did not verify. They are always listed separately from confirmed findings.</p>
            </div>
            <Switch id="ai-suggestions" checked={ai} onCheckedChange={setAi} />
          </div>
        </Panel>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p className="text-muted-foreground"><span className="font-medium text-foreground">Read-only by design.</span> Probe loads pages and observes them. It does not submit forms or change data.</p>
          </div>
          <div className="flex gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
            <Terminal className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p className="text-muted-foreground"><span className="font-medium text-foreground">Working on localhost?</span> Hosted scans can&apos;t reach your machine. <Link href="/app/cli" className="font-medium text-foreground underline underline-offset-4">Use the CLI</Link> instead.</p>
          </div>
        </div>
      </form>
    </div>
  );
}

export default function NewScanPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading scanner…</div>}>
      <NewScanInner />
    </Suspense>
  );
}
