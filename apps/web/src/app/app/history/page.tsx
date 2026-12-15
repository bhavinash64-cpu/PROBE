'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowRight, ArrowUp, GitCompareArrows, History, Minus, ScanSearch } from 'lucide-react';

import { EmptyState, PageHeader, Panel, ScoreText, StatusBadge } from '@/components/probe/primitives';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CATEGORIES, CATEGORY_LABEL, SEVERITIES, SEVERITY_LABEL } from '@/lib/probe/constants';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import { projectsQuery, scansQuery } from '@/lib/probe/queries';
import type { ScanSummary } from '@/lib/probe/types';
import { cn } from '@/lib/utils';

function Delta({ before, after, invert = false }: { before: number | null; after: number | null; invert?: boolean }) {
  if (before === null || after === null) return <span className="text-xs text-muted-foreground">Not comparable</span>;
  const diff = after - before;
  if (diff === 0) return <span className="flex items-center justify-end gap-1 text-xs text-muted-foreground"><Minus className="size-3" />No change</span>;
  const better = invert ? diff < 0 : diff > 0;
  const Icon = diff > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={cn('tabular flex items-center justify-end gap-0.5 text-xs font-medium', better ? 'text-success' : 'text-destructive')}>
      <Icon className="size-3" />
      {Math.abs(diff)}
    </span>
  );
}

function HistoryInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: scans = [] } = useQuery(scansQuery);
  const { data: projects = [] } = useQuery(projectsQuery);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  const rawProj = searchParams?.get('project') ?? '';
  const rawStatus = searchParams?.get('status') ?? '';
  const project = projects.some((p) => p.id === rawProj) ? rawProj : 'all';
  const status = ['completed', 'partial', 'failed'].includes(rawStatus) ? rawStatus : 'all';
  const visible = scans.filter((s) => (project === 'all' || s.projectId === project) && (status === 'all' || s.status === status));

  const setFilter = (patch: { project?: string; status?: string }) => {
    const next = new URLSearchParams(searchParams?.toString());
    if (patch.project !== undefined) {
      if (patch.project) next.set('project', patch.project);
      else next.delete('project');
    }
    if (patch.status !== undefined) {
      if (patch.status) next.set('status', patch.status);
      else next.delete('status');
    }
    const qs = next.toString();
    router.replace(qs ? `/app/history?${qs}` : '/app/history');
  };

  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 2 ? [cur[1] ?? id, id] : [...cur, id]));

  const pair = selected
    .map((id) => scans.find((s) => s.id === id))
    .filter((s): s is ScanSummary => s !== undefined)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const [older, newer] = pair;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scan history"
        description="Every scan, newest first. Select two scans to compare them."
        actions={
          <Button onClick={() => setComparing(true)} disabled={selected.length !== 2} variant={selected.length === 2 ? 'default' : 'outline'}>
            <GitCompareArrows /> Compare{selected.length > 0 ? ` (${selected.length}/2)` : ' scans'}
          </Button>
        }
      />

      <div className="flex flex-col gap-2 sm:flex-row">
        <Select value={project} onValueChange={(v) => setFilter({ project: v === 'all' ? '' : v })}>
          <SelectTrigger className="sm:w-52" aria-label="Filter by project"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All projects</SelectItem>
            {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => setFilter({ status: v === 'all' ? '' : v })}>
          <SelectTrigger className="sm:w-48" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="partial">Partially tested</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>
        {project !== 'all' || status !== 'all' ? (
          <Button variant="ghost" onClick={() => setFilter({ project: '', status: '' })}>Clear filters</Button>
        ) : null}
      </div>

      {scans.length === 0 ? (
        <EmptyState icon={<History />} title="No scans yet" description="Your scans will be listed here once you run one." action={<Button asChild><Link href="/app/new-scan"><ScanSearch /> Start a scan</Link></Button>} />
      ) : visible.length === 0 ? (
        <EmptyState icon={<History />} title="No scans match these filters" description="Try another project or status." action={<Button variant="outline" size="sm" onClick={() => setFilter({ project: '', status: '' })}>Clear filters</Button>} />
      ) : (
        <Panel className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10"><span className="sr-only">Select to compare</span></TableHead>
                <TableHead>Site</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Score</TableHead>
                <TableHead className="text-right">Issues</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((scan) => {
                const failed = scan.status === 'failed';
                return (
                  <TableRow key={scan.id} data-state={selected.includes(scan.id) ? 'selected' : undefined}>
                    <TableCell>
                      <Checkbox checked={selected.includes(scan.id)} onCheckedChange={() => toggle(scan.id)} disabled={failed} aria-label={failed ? "Failed scans can't be compared" : `Select scan of ${stripScheme(scan.url)}`} />
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{scan.projectName}</p>
                      <p className="font-mono text-xs text-muted-foreground">{stripScheme(scan.url)}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(scan.startedAt)}</TableCell>
                    <TableCell>
                      <StatusBadge status={scan.status} />
                      {scan.failureReason ? <p className="mt-1 max-w-52 text-xs text-muted-foreground">{scan.failureReason}</p> : null}
                    </TableCell>
                    <TableCell className="text-right">{failed ? <span className="text-xs text-muted-foreground">No score</span> : <ScoreText score={scan.score} />}</TableCell>
                    <TableCell className="tabular text-right">{failed ? '—' : scan.issueCount}</TableCell>
                    <TableCell>
                      {failed ? (
                        <Button asChild size="sm" variant="ghost" className="whitespace-nowrap">
                          <Link href={`/app/new-scan?url=${encodeURIComponent(scan.url)}`}>Retry</Link>
                        </Button>
                      ) : (
                        <Button asChild size="sm" variant="ghost" className="whitespace-nowrap">
                          <Link href={`/app/reports/${scan.id}`}>View report <ArrowRight /></Link>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Panel>
      )}

      <Dialog open={comparing && older !== undefined && newer !== undefined} onOpenChange={setComparing}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {older && newer ? (
            <>
              <DialogHeader>
                <DialogTitle>Compare scans</DialogTitle>
                <DialogDescription>
                  Change from the earlier scan to the later one.
                  {older.projectId !== newer.projectId ? ' These scans are from different sites, so differences reflect the sites, not progress.' : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium" />
                      {[older, newer].map((scan, i) => (
                        <th key={scan.id} className="py-2 pl-3 text-right font-medium">
                          <span className="block text-foreground">{i === 0 ? 'Earlier' : 'Later'} · {scan.projectName}</span>
                          <span className="block font-normal">{formatDateTime(scan.startedAt)}</span>
                        </th>
                      ))}
                      <th className="py-2 pl-4 text-right font-medium">Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr className="font-medium">
                      <td className="py-2.5 pr-3">Overall score</td>
                      <td className="py-2.5 pl-3 text-right"><ScoreText score={older.score} /></td>
                      <td className="py-2.5 pl-3 text-right"><ScoreText score={newer.score} /></td>
                      <td className="py-2.5 pl-4"><Delta before={older.score} after={newer.score} /></td>
                    </tr>
                    {CATEGORIES.map((c) => (
                      <tr key={c}>
                        <td className="py-2.5 pr-3 text-muted-foreground">{CATEGORY_LABEL[c]}</td>
                        <td className="py-2.5 pl-3 text-right"><ScoreText score={older.categoryScores[c]} /></td>
                        <td className="py-2.5 pl-3 text-right"><ScoreText score={newer.categoryScores[c]} /></td>
                        <td className="py-2.5 pl-4"><Delta before={older.categoryScores[c]} after={newer.categoryScores[c]} /></td>
                      </tr>
                    ))}
                    <tr className="font-medium">
                      <td className="py-2.5 pr-3">Total issues</td>
                      <td className="tabular py-2.5 pl-3 text-right">{older.issueCount}</td>
                      <td className="tabular py-2.5 pl-3 text-right">{newer.issueCount}</td>
                      <td className="py-2.5 pl-4"><Delta before={older.issueCount} after={newer.issueCount} invert /></td>
                    </tr>
                    {SEVERITIES.map((sev) => (
                      <tr key={sev}>
                        <td className="py-2.5 pr-3 text-muted-foreground">{SEVERITY_LABEL[sev]}</td>
                        <td className="tabular py-2.5 pl-3 text-right">{older.severityCounts[sev]}</td>
                        <td className="tabular py-2.5 pl-3 text-right">{newer.severityCounts[sev]}</td>
                        <td className="py-2.5 pl-4"><Delta before={older.severityCounts[sev]} after={newer.severityCounts[sev]} invert /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button asChild variant="outline" size="sm"><Link href={`/app/reports/${older.id}`}>Open earlier report</Link></Button>
                <Button asChild size="sm"><Link href={`/app/reports/${newer.id}`}>Open later report</Link></Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading scan history…</div>}>
      <HistoryInner />
    </Suspense>
  );
}
