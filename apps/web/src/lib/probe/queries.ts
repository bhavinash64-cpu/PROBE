'use client';

import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuditReport, Severity } from '@probe/schemas';
import type { WorkspaceHealth, WorkspaceProject, WorkspaceRun } from './workspace';

export interface RecentFindingItem {
  runId: string;
  targetUrl: string;
  issue: {
    id: string;
    severity: Severity;
    category: string;
    title: string;
    description: string;
    timestamp: string;
  };
}

export const PROBE_QUERY_KEYS = {
  projects: ['probe', 'projects'] as const,
  runs: ['probe', 'runs'] as const,
  health: ['probe', 'health'] as const,
  recentFindings: ['probe', 'recentFindings'] as const,
  report: (id: string) => ['probe', 'report', id] as const,
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return (await res.json()) as T;
}

export function useWorkspaceProjects() {
  return useQuery({
    queryKey: PROBE_QUERY_KEYS.projects,
    queryFn: async () => {
      const d = await fetchJson<{ projects?: WorkspaceProject[] }>('/api/projects');
      return d.projects ?? [];
    },
    staleTime: 25_000,
  });
}

export function useWorkspaceRuns(options?: { refetchIntervalMs?: number }) {
  return useQuery({
    queryKey: PROBE_QUERY_KEYS.runs,
    queryFn: async () => {
      const d = await fetchJson<{ runs?: WorkspaceRun[] }>('/api/runs');
      return d.runs ?? [];
    },
    staleTime: 15_000,
    ...(options?.refetchIntervalMs ? { refetchInterval: options.refetchIntervalMs } : {}),
  });
}

export function useWorkspaceHealth() {
  return useQuery({
    queryKey: PROBE_QUERY_KEYS.health,
    queryFn: () => fetchJson<WorkspaceHealth>('/api/health'),
    staleTime: 30_000,
  });
}

export function useRecentFindings() {
  return useQuery({
    queryKey: PROBE_QUERY_KEYS.recentFindings,
    queryFn: async () => {
      const d = await fetchJson<{ findings?: RecentFindingItem[] }>('/api/findings/recent');
      return d.findings ?? [];
    },
    staleTime: 25_000,
  });
}

export function useRunReport(scanId: string) {
  return useQuery({
    queryKey: PROBE_QUERY_KEYS.report(scanId),
    queryFn: () => fetchJson<{ report?: AuditReport }>(`/api/runs/${encodeURIComponent(scanId)}/report`),
    enabled: Boolean(scanId),
    staleTime: 60_000,
  });
}

export function useWorkspaceInvalidate() {
  const qc = useQueryClient();
  return useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: PROBE_QUERY_KEYS.projects }),
      qc.invalidateQueries({ queryKey: PROBE_QUERY_KEYS.runs }),
      qc.invalidateQueries({ queryKey: PROBE_QUERY_KEYS.health }),
      qc.invalidateQueries({ queryKey: PROBE_QUERY_KEYS.recentFindings }),
    ]);
  }, [qc]);
}
