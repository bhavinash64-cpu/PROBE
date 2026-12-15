'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import type { AuditReport } from '@probe/schemas';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Braces, Check, ChevronRight, CircleDashed, Download, ExternalLink, Eye, FileText, Gauge, Link2, MousePointerClick, Printer, RefreshCw, Search, SearchX, ShieldCheck, Sparkles, Zap, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';

import { FindingInspector } from '@/components/probe/finding-inspector';
import { EmptyState, KindBadge, Panel, ScoreRing, SEV_DOT, SeverityBadge, StatusBadge, TONE_BG, TONE_TEXT } from '@/components/probe/primitives';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { IS_DEMO_DATA } from '@/lib/probe/api';
import { CATEGORIES, CATEGORY_LABEL, SEVERITIES, SEVERITY_LABEL, SEVERITY_RANK } from '@/lib/probe/constants';
import { downloadFile, reportToMarkdown } from '@/lib/probe/export';
import { formatDateTime, formatDuration, scoreLabel, scoreTone, stripScheme } from '@/lib/probe/format';
import { reportQuery } from '@/lib/probe/queries';
import type { CategoryKey, CheckStatus, Finding, Severity } from '@/lib/probe/types';
import { cn } from '@/lib/utils';

const CATEGORY_ICON: Record<CategoryKey, LucideIcon> = {
  reliability: Zap,
  uiux: MousePointerClick,
  performance: Gauge,
  security: ShieldCheck,
  seo_a11y: Eye,
};

const CHECK_META: Record<CheckStatus, { label: string; className: string; icon: LucideIcon }> = {
  passed: { label: 'Passed', className: 'text-success', icon: Check },
  issues: { label: 'Issues found', className: 'text-destructive', icon: AlertTriangle },
  review: { label: 'Suggestion only', className: 'text-primary', icon: Sparkles },
  not_tested: { label: 'Not tested', className: 'text-muted-foreground', icon: CircleDashed },
};

const SORTS = [
  { value: 'severity', label: 'Severity' },
  { value: 'confidence', label: 'Confidence' },
  { value: 'title', label: 'Title' },
];

function ReportInner() {
  const params = useParams<{ scanId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const scanId = decodeURIComponent(params?.scanId ?? '');
  const isLiveId = scanId.startsWith('cli_') || scanId.startsWith('run_');
  const [liveReport, setLiveReport] = useState<AuditReport | null>(null);
  const [liveLoading, setLiveLoading] = useState(isLiveId);

  useEffect(() => {
    if (!isLiveId) return;
    let active = true;
    fetch(`/api/runs/${encodeURIComponent(scanId)}/report`)
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as { report?: AuditReport };
        return data.report ?? null;
      })
      .then((rep) => {
        if (active) {
          setLiveReport(rep);
          setLiveLoading(false);
        }
      })
      .catch(() => {
        if (active) setLiveLoading(false);
      });
    return () => { active = false; };
  }, [isLiveId, scanId]);

  const { data: report, isLoading } = useQuery({
    ...reportQuery(scanId),
    enabled: !isLiveId,
  });

  const rawTab = searchParams?.get('tab') ?? '';
  const tab = rawTab === 'suggestions' || rawTab === 'coverage' ? rawTab : 'confirmed';
  const q = searchParams?.get('q') ?? '';
  const sevParam = searchParams?.get('sev') ?? '';
  const activeSev = sevParam.split(',').filter((s): s is Severity => (SEVERITIES as string[]).includes(s));
  const rawCat = searchParams?.get('cat') ?? '';
  const cat = (CATEGORIES as string[]).includes(rawCat) ? (rawCat as CategoryKey) : 'all';
  const rawSort = searchParams?.get('sort') ?? '';
  const sort = SORTS.some((s) => s.value === rawSort) ? rawSort : 'severity';
  const issueId = searchParams?.get('issue') ?? '';

  const setSearch = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams?.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    router.replace(qs ? `/app/reports/${encodeURIComponent(scanId)}?${qs}` : `/app/reports/${encodeURIComponent(scanId)}`, { scroll: false });
  };

  const pool = useMemo(() => {
    if (!report) return [];
    return tab === 'suggestions'
      ? report.findings.filter((f) => f.kind === 'suggestion')
      : report.findings.filter((f) => f.kind === 'confirmed');
  }, [report, tab]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = pool.filter(
      (f) =>
        (activeSev.length === 0 || activeSev.includes(f.severity)) &&
        (cat === 'all' || f.category === cat) &&
        (!needle || `${f.title} ${f.summary} ${f.affectedUrl} ${f.route}`.toLowerCase().includes(needle))
    );
    return list.sort((a, b) =>
      sort === 'confidence'
        ? b.confidence - a.confidence
        : sort === 'title'
          ? a.title.localeCompare(b.title)
          : SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.confidence - a.confidence
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, q, sevParam, cat, sort]);

  if (isLiveId) {
    if (liveLoading) return <div className="py-20 text-center text-sm text-muted-foreground">Loading live report from Neon…</div>;
    if (!liveReport) {
      return (
        <EmptyState
          icon={<SearchX />}
          title="No live report found"
          description="This run may still be queued or does not exist in Neon PostgreSQL."
          action={<Button asChild variant="outline"><Link href="/app/history">Back to scan history</Link></Button>}
        />
      );
    }
    return (
      <div className="space-y-6">
        <nav className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-label="Breadcrumb">
          <Link href="/app/history" className="hover:text-foreground">Scan history</Link>
          <ChevronRight className="size-3" />
          <span className="font-mono text-foreground">{liveReport.runId}</span>
        </nav>
        <Panel className="p-6">
          <div className="flex flex-col gap-6 md:flex-row md:items-center">
            <ScoreRing score={liveReport.overallScore} />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status="completed" />
                <span className="rounded border border-border px-2 py-0.5 font-mono text-[11px] text-muted-foreground">Live Neon Report</span>
              </div>
              <h1 className="truncate text-2xl font-semibold tracking-tight">{stripScheme(liveReport.targetUrl)}</h1>
              <p className="text-sm text-muted-foreground">{liveReport.summary ?? 'Verified Probe audit report.'}</p>
            </div>
            <Button asChild variant="outline">
              <Link href={`/app/new-scan?url=${encodeURIComponent(liveReport.targetUrl)}`}><RefreshCw /> Scan again</Link>
            </Button>
          </div>
        </Panel>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {liveReport.categoryScores.map((c) => (
            <Panel key={c.category} className="p-4">
              <p className="text-xs font-medium capitalize text-muted-foreground">{c.category.replace('_', ' / ')}</p>
              <p className={cn('tabular mt-2 text-2xl font-semibold', c.score === null ? 'text-muted-foreground' : TONE_TEXT[scoreTone(c.score)])}>
                {c.score === null ? 'Not tested' : c.score}
              </p>
            </Panel>
          ))}
        </div>
        {liveReport.issues.length === 0 ? (
          <Panel className="p-8 text-center">
            <Check className="mx-auto size-8 text-success" />
            <h2 className="mt-3 text-base font-semibold">Zero issues found</h2>
            <p className="mt-1 text-sm text-muted-foreground">All tested checks passed cleanly.</p>
          </Panel>
        ) : (
          <div className="space-y-3">
            {liveReport.issues.map((iss) => (
              <Panel key={iss.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-border px-2 py-0.5 text-xs font-medium uppercase">{iss.severity}</span>
                  <span className="text-xs text-muted-foreground capitalize">{iss.category.replace('_', ' / ')}</span>
                </div>
                <h3 className="text-base font-semibold">{iss.title}</h3>
                <p className="text-sm text-muted-foreground">{iss.description}</p>
                <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(iss.copyFixPrompt); toast.success('Fix prompt copied'); }}>
                  Copy Fix Prompt
                </Button>
              </Panel>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (isLoading) return <div className="py-20 text-center text-sm text-muted-foreground">Loading report…</div>;
  if (!report) {
    return (
      <EmptyState
        icon={<SearchX />}
        title="No report for this scan"
        description="The scan doesn't exist, or it failed before a report could be created."
        action={<Button asChild variant="outline"><Link href="/app/history">Back to scan history</Link></Button>}
      />
    );
  }

  const confirmed = report.findings.filter((f) => f.kind === 'confirmed');
  const suggestions = report.findings.filter((f) => f.kind === 'suggestion');
  const selected = report.findings.find((f) => f.id === issueId) ?? null;
  const selectedList = selected && visible.some((f) => f.id === selected.id) ? visible : selected ? [selected] : [];
  const selectedIndex = selected ? selectedList.findIndex((f) => f.id === selected.id) : -1;
  const filtersActive = q !== '' || activeSev.length > 0 || cat !== 'all';
  const notTested = report.categories.filter((c) => c.score === null);
  const fileBase = `probe-report-${stripScheme(report.url).replace(/[^a-z0-9]+/gi, '-')}`;

  const toggleSev = (sev: Severity) => {
    const next = activeSev.includes(sev) ? activeSev.filter((s) => s !== sev) : [...activeSev, sev];
    setSearch({ sev: next.join(',') });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('Report link copied');
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-label="Breadcrumb">
        <Link href="/app/history" className="hover:text-foreground">Scan history</Link>
        <ChevronRight className="size-3" />
        <span className="truncate text-foreground">{report.id.startsWith('demo.') ? 'New scan' : report.id}</span>
      </nav>

      <Panel className="p-5 sm:p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <ScoreRing score={report.score} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={report.status} />
              <span className={cn('text-xs font-medium', TONE_TEXT[scoreTone(report.score)])}>{scoreLabel(report.score)}</span>
            </div>
            <h1 className="mt-2 flex min-w-0 items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">
              <span className="truncate">{stripScheme(report.url)}</span>
              <a href={report.url} target="_blank" rel="noreferrer" aria-label="Open site in a new tab" className="shrink-0 text-muted-foreground hover:text-foreground">
                <ExternalLink className="size-4" />
              </a>
            </h1>
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-muted-foreground">
              <div className="flex gap-1.5"><dt>Scanned</dt><dd className="text-foreground">{formatDateTime(report.startedAt)}</dd></div>
              <div className="flex gap-1.5"><dt>Duration</dt><dd className="tabular text-foreground">{formatDuration(report.durationSec)}</dd></div>
              <div className="flex gap-1.5"><dt>Pages</dt><dd className="tabular text-foreground">{report.pagesExplored}</dd></div>
              <div className="flex gap-1.5"><dt>Devices</dt><dd className="capitalize text-foreground">{report.devices.join(', ')}</dd></div>
            </dl>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 md:flex-col md:items-stretch">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button><Download /> Export report</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onSelect={() => { downloadFile(`${fileBase}.md`, reportToMarkdown(report), 'text/markdown'); toast.success('Markdown report downloaded'); }}><FileText /> Markdown (.md)</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { downloadFile(`${fileBase}.json`, JSON.stringify(report, null, 2), 'application/json'); toast.success('JSON report downloaded'); }}><Braces /> JSON (.json)</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => window.print()}><Printer /> Print or save as PDF</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void copyLink()}><Link2 /> Copy link</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button asChild variant="outline">
              <Link href={`/app/new-scan?url=${encodeURIComponent(report.url)}`}><RefreshCw /> Scan again</Link>
            </Button>
          </div>
        </div>
        {IS_DEMO_DATA ? (
          <p className="mt-5 border-t border-dashed border-border pt-4 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Demonstration report.</span> Scores, findings and evidence are sample content until Day 4–7 wires live Playwright scans.
          </p>
        ) : null}
      </Panel>

      {notTested.length > 0 ? (
        <div className="flex gap-3 rounded-xl border border-warning/40 bg-warning/5 p-4 text-sm">
          <CircleDashed className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            <span className="font-medium">{notTested.map((c) => CATEGORY_LABEL[c.key]).join(', ')} {notTested.length === 1 ? 'was' : 'were'} not tested.</span>{' '}
            <span className="text-muted-foreground">Untested areas are left out of the overall score. They have not passed.</span>
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {report.categories.map((c) => {
          const Icon = CATEGORY_ICON[c.key];
          const count = report.findings.filter((f) => f.category === c.key && f.kind === 'confirmed').length;
          const tone = scoreTone(c.score);
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setSearch({ tab: c.score === null ? 'coverage' : 'confirmed', cat: c.score === null || cat === c.key ? '' : c.key })}
              aria-pressed={cat === c.key}
              className={cn('cursor-pointer rounded-xl border bg-card p-4 text-left shadow-soft transition-colors hover:border-foreground/20 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring', cat === c.key ? 'border-primary' : 'border-border', c.score === null && 'border-dashed bg-transparent shadow-none')}
            >
              <div className="flex items-center gap-2 text-muted-foreground"><Icon className="size-4 shrink-0" /><span className="truncate text-xs font-medium">{CATEGORY_LABEL[c.key]}</span></div>
              {c.score === null ? (
                <><p className="mt-3 text-lg font-semibold text-muted-foreground">Not tested</p><p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{c.notTestedReason ?? 'No data was collected.'}</p></>
              ) : (
                <><p className={cn('tabular mt-3 text-3xl font-semibold tracking-tight', TONE_TEXT[tone])}>{c.score}</p><div className="mt-2 h-1 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', TONE_BG[tone])} style={{ width: `${c.score}%` }} /></div><p className="mt-2 text-xs text-muted-foreground">{count === 0 ? 'No confirmed issues' : `${count} confirmed ${count === 1 ? 'issue' : 'issues'}`}</p></>
              )}
            </button>
          );
        })}
      </div>

      <Tabs value={tab} onValueChange={(value) => setSearch({ tab: value === 'confirmed' ? '' : value })}>
        <div className="overflow-x-auto">
          <TabsList>
            <TabsTrigger value="confirmed">Confirmed<span className="hidden sm:inline">&nbsp;findings</span> <span className="tabular ml-1.5 text-muted-foreground">{confirmed.length}</span></TabsTrigger>
            <TabsTrigger value="suggestions"><Sparkles className="mr-1.5 size-3.5" />AI suggestions <span className="tabular ml-1.5 text-muted-foreground">{suggestions.length}</span></TabsTrigger>
            <TabsTrigger value="coverage">Coverage</TabsTrigger>
          </TabsList>
        </div>

        {(['confirmed', 'suggestions'] as const).map((value) => (
          <TabsContent key={value} value={value} className="mt-4 space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setSearch({ q: e.target.value })} placeholder="Search by title, route or URL" aria-label="Search findings" className="pl-9" />
              </div>
              <div className="flex gap-2">
                <Select value={cat} onValueChange={(v) => setSearch({ cat: v === 'all' ? '' : v })}>
                  <SelectTrigger className="w-full lg:w-48" aria-label="Filter by category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABEL[c]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={sort} onValueChange={(v) => setSearch({ sort: v === 'severity' ? '' : v })}>
                  <SelectTrigger className="w-full lg:w-44" aria-label="Sort findings"><span className="text-muted-foreground">Sort:</span><span className="mr-auto"><SelectValue /></span></SelectTrigger>
                  <SelectContent>{SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by severity">
              {SEVERITIES.map((sev) => {
                const count = pool.filter((f) => f.severity === sev).length;
                const on = activeSev.includes(sev);
                return (
                  <button key={sev} type="button" aria-pressed={on} onClick={() => toggleSev(sev)} className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors', on ? 'border-foreground bg-foreground text-background' : 'border-border bg-background text-foreground hover:bg-muted', count === 0 && !on && 'text-muted-foreground')}>
                    <span className={cn('size-1.5 rounded-full', SEV_DOT[sev])} />{SEVERITY_LABEL[sev]}<span className={cn('tabular', on ? 'opacity-70' : 'text-muted-foreground')}>{count}</span>
                  </button>
                );
              })}
              {filtersActive ? <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setSearch({ q: '', sev: '', cat: '' })}>Clear filters</Button> : null}
            </div>

            {visible.length === 0 ? (
              <EmptyState icon={<SearchX />} title="Nothing matches these filters" description="Try a different search term or clear the filters." />
            ) : (
              <FindingList findings={visible} grouped={sort === 'severity'} onOpen={(id) => setSearch({ issue: id })} />
            )}
          </TabsContent>
        ))}

        <TabsContent value="coverage" className="mt-4 space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            {report.categories.map((c) => {
              const Icon = CATEGORY_ICON[c.key];
              return (
                <Panel key={c.key}>
                  <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                    <span className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4 text-muted-foreground" />{CATEGORY_LABEL[c.key]}</span>
                    {c.score === null ? <span className="text-xs font-medium text-muted-foreground">Not tested</span> : <span className={cn('tabular text-sm font-semibold', TONE_TEXT[scoreTone(c.score)])}>{c.score}</span>}
                  </div>
                  <ul className="divide-y divide-border">
                    {c.checks.map((check) => {
                      const meta = CHECK_META[check.status];
                      return (
                        <li key={check.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm">
                          <span className="min-w-0"><span className="block truncate">{check.label}</span>{check.note ? <span className="block truncate text-xs text-muted-foreground">{check.note}</span> : null}</span>
                          <span className={cn('flex items-center gap-1.5 text-xs font-medium', meta.className)}><meta.icon className="size-3.5" />{meta.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                </Panel>
              );
            })}
          </div>
        </TabsContent>
      </Tabs>

      <FindingInspector
        finding={selected}
        position={selectedIndex >= 0 ? { index: selectedIndex, total: selectedList.length } : null}
        onClose={() => setSearch({ issue: '' })}
        onStep={(delta) => { const next = selectedList[selectedIndex + delta]; if (next) setSearch({ issue: next.id }); }}
      />
    </div>
  );
}

function FindingList({ findings, grouped, onOpen }: { findings: Finding[]; grouped: boolean; onOpen: (id: string) => void }) {
  const groups = grouped
    ? SEVERITIES.map((sev) => ({ sev, items: findings.filter((f) => f.severity === sev) })).filter((g) => g.items.length > 0)
    : [{ sev: null, items: findings }];
  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.sev ?? 'all'}>
          {group.sev ? (
            <h3 className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span className={cn('size-1.5 rounded-full', SEV_DOT[group.sev])} />{SEVERITY_LABEL[group.sev]} <span className="tabular">· {group.items.length}</span>
            </h3>
          ) : null}
          <ul className="space-y-2">
            {group.items.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => onOpen(f.id)} className={cn('group w-full cursor-pointer rounded-xl border bg-card p-4 text-left shadow-soft transition-colors hover:border-foreground/25 sm:p-5', f.kind === 'suggestion' ? 'border-dashed border-primary/30' : 'border-border')}>
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={f.severity} /><KindBadge kind={f.kind} /><span className="text-xs text-muted-foreground">{CATEGORY_LABEL[f.category]}</span>
                    <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground"><span className="tabular">{f.confidence}% confidence</span></span>
                  </div>
                  <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div className="min-w-0"><h4 className="text-[15px] font-semibold leading-snug">{f.title}</h4><p className="mt-1 text-sm text-muted-foreground">{f.summary}</p></div>
                    <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading report…</div>}>
      <ReportInner />
    </Suspense>
  );
}
