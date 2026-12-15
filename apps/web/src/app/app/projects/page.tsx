'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ExternalLink, FolderKanban, LayoutGrid, List, Plus, RefreshCw, Search, SearchX } from 'lucide-react';

import { EmptyState, PageHeader, Panel, ScoreText, Sparkline, StatusBadge, TONE_BG } from '@/components/probe/primitives';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { formatDate, scoreLabel, scoreTone, stripScheme } from '@/lib/probe/format';
import { projectsQuery } from '@/lib/probe/queries';
import { cn } from '@/lib/utils';

export default function ProjectsPage() {
  const { data: projects = [] } = useQuery(projectsQuery);
  const [query, setQuery] = useState('');
  const [view, setView] = useState('cards');
  const needle = query.trim().toLowerCase();
  const visible = projects.filter((p) => !needle || `${p.name} ${p.url}`.toLowerCase().includes(needle));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Each site you scan becomes a project, so you can follow its quality over time."
        actions={<Button asChild><Link href="/app/new-scan"><Plus /> Scan a new site</Link></Button>}
      />

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects" aria-label="Search projects" className="pl-9" />
        </div>
        <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v)} variant="outline" size="sm" className="ml-auto" aria-label="Layout">
          <ToggleGroupItem value="cards" aria-label="Card view"><LayoutGrid /></ToggleGroupItem>
          <ToggleGroupItem value="table" aria-label="Table view"><List /></ToggleGroupItem>
        </ToggleGroup>
      </div>

      {projects.length === 0 ? (
        <EmptyState icon={<FolderKanban />} title="No projects yet" description="Run your first scan and the site appears here." action={<Button asChild><Link href="/app/new-scan">Start a scan</Link></Button>} />
      ) : visible.length === 0 ? (
        <EmptyState icon={<SearchX />} title="No project matches that search" description="Check the spelling or clear the search." action={<Button variant="outline" size="sm" onClick={() => setQuery('')}>Clear search</Button>} />
      ) : view === 'cards' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((p) => (
            <Panel key={p.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold">{p.name}</h2>
                  <a href={p.url} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">
                    <span className="truncate">{stripScheme(p.url)}</span>
                    <ExternalLink className="size-3 shrink-0" />
                  </a>
                </div>
                <div className="shrink-0 text-right">
                  <ScoreText score={p.score} className="text-3xl tracking-tight" />
                  <p className="text-xs text-muted-foreground">{scoreLabel(p.score)}</p>
                </div>
              </div>
              <div className="mt-4 h-1 overflow-hidden rounded-full bg-muted">
                <div className={cn('h-full rounded-full', TONE_BG[scoreTone(p.score)])} style={{ width: `${p.score ?? 0}%` }} />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div><dt className="text-xs text-muted-foreground">Last scanned</dt><dd className="mt-0.5 font-medium">{p.lastScannedAt ? formatDate(p.lastScannedAt) : 'Never'}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Open issues</dt><dd className="tabular mt-0.5 font-medium">{p.issueCount}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Trend</dt><dd className="mt-0.5"><Sparkline values={p.trend} /></dd></div>
              </dl>
              {p.lastStatus && p.lastStatus !== 'completed' ? (
                <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                  <StatusBadge status={p.lastStatus} /> Latest scan · score shown is from the last scored scan
                </div>
              ) : null}
              <div className="mt-5 flex gap-2 border-t border-border pt-4">
                <Button asChild size="sm" className="flex-1 sm:flex-none">
                  <Link href={`/app/history?project=${encodeURIComponent(p.id)}`}>Open project <ArrowRight /></Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/app/new-scan?url=${encodeURIComponent(p.url)}`}><RefreshCw /> Scan again</Link>
                </Button>
              </div>
            </Panel>
          ))}
        </div>
      ) : (
        <Panel className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Last scanned</TableHead>
                <TableHead className="text-right">Score</TableHead>
                <TableHead className="text-right">Issues</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <p className="font-medium">{p.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{stripScheme(p.url)}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{p.lastScannedAt ? formatDate(p.lastScannedAt) : 'Never'}</TableCell>
                  <TableCell className="text-right"><ScoreText score={p.score} /></TableCell>
                  <TableCell className="tabular text-right">{p.issueCount}</TableCell>
                  <TableCell>
                    <Button asChild size="sm" variant="ghost" className="whitespace-nowrap">
                      <Link href={`/app/history?project=${encodeURIComponent(p.id)}`}>Open project <ArrowRight /></Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}
    </div>
  );
}
