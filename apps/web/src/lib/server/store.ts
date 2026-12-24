import crypto from 'node:crypto';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { artifacts, getDb, issues, projects, runs, usage } from '@probe/database';
import type { AuditReport, ExecutionMode, RunStatus } from '@probe/schemas';

export interface StoredProject {
  id: string;
  name: string;
  targetUrl: string;
  createdAt: string;
}

export interface StoredRun {
  id: string;
  projectId: string;
  targetUrl: string;
  executionMode: ExecutionMode;
  status: RunStatus;
  startedAt: string;
  completedAt?: string;
  overallScore: number | null;
  report?: AuditReport;
}

export interface StoredArtifact {
  id: string;
  runId: string;
  artifactType: string;
  storageKey: string;
  viewport?: string;
  mimeType: string;
  contentBase64: string;
  expiresAt: string;
}

export interface UsageSummary {
  totalRunsLogged: number;
  totalComputeMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
}

interface MemoryStore {
  projects: Map<string, StoredProject>;
  runs: Map<string, StoredRun>;
  artifacts: Map<string, StoredArtifact>;
  usage: Array<{ runId: string; computeUsageMs: number; modelInputTokens: number; modelOutputTokens: number }>;
  rateHits: Map<string, number[]>;
}

const g = globalThis as unknown as { __probeStore?: MemoryStore };
function getMem(): MemoryStore {
  if (!g.__probeStore) {
    g.__probeStore = {
      projects: new Map(),
      runs: new Map(),
      artifacts: new Map(),
      usage: [],
      rateHits: new Map(),
    };
  }
  return g.__probeStore;
}

export function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function checkRateLimit(key: string, maxRequests = 30, windowMs = 60_000): boolean {
  const mem = getMem();
  const now = Date.now();
  // Prune stale buckets periodically so attackers cannot exhaust memory with unique keys
  if (mem.rateHits.size > 2_500) {
    for (const [k, list] of mem.rateHits.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) mem.rateHits.delete(k);
      else mem.rateHits.set(k, fresh);
      if (mem.rateHits.size <= 1_800) break;
    }
    if (mem.rateHits.size > 2_500) mem.rateHits.clear();
  }
  const hits = (mem.rateHits.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxRequests) {
    mem.rateHits.set(key, hits);
    return false;
  }
  hits.push(now);
  mem.rateHits.set(key, hits);
  return true;
}

const CACHE_TTL_MS = 30_000;

export interface RecentFindingRecord {
  runId: string;
  targetUrl: string;
  issue: {
    id: string;
    severity: 'critical' | 'warning' | 'polish';
    category: string;
    title: string;
    description: string;
    timestamp: string;
  };
}

const cacheBag = globalThis as unknown as {
  __probeReadCache?: {
    projects?: { ts: number; data: StoredProject[] };
    runs?: { ts: number; data: StoredRun[] };
    usage?: { ts: number; data: UsageSummary };
    recentFindings?: { ts: number; data: RecentFindingRecord[] };
  };
  __probeLiveHub?: Map<string, unknown>;
};

function getReadCache() {
  if (!cacheBag.__probeReadCache) cacheBag.__probeReadCache = {};
  return cacheBag.__probeReadCache;
}

function invalidateReadCaches(): void {
  const c = getReadCache();
  delete c.projects;
  delete c.runs;
  delete c.usage;
  delete c.recentFindings;
}

function mapRunRow(row: typeof runs.$inferSelect): StoredRun {
  return {
    id: row.id,
    projectId: row.projectId,
    targetUrl: row.targetUrl,
    executionMode: row.executionMode as ExecutionMode,
    status: row.status as RunStatus,
    startedAt: row.startedAt.toISOString(),
    ...(row.completedAt ? { completedAt: row.completedAt.toISOString() } : {}),
    overallScore: row.overallScore,
    ...(row.reportMetadata ? { report: row.reportMetadata as AuditReport } : {}),
  };
}

function mapSummaryRunRow(row: {
  id: string;
  projectId: string;
  targetUrl: string;
  executionMode: string;
  status: string;
  startedAt: Date;
  completedAt: Date | null;
  overallScore: number | null;
}): StoredRun {
  return {
    id: row.id,
    projectId: row.projectId,
    targetUrl: row.targetUrl,
    executionMode: row.executionMode as ExecutionMode,
    status: row.status as RunStatus,
    startedAt: row.startedAt.toISOString(),
    ...(row.completedAt ? { completedAt: row.completedAt.toISOString() } : {}),
    overallScore: row.overallScore,
  };
}

export async function pingDatabase(): Promise<boolean> {
  if (!isDbConfigured()) return false;
  const db = getDb();
  await db.select({ id: projects.id }).from(projects).limit(1);
  return true;
}

export async function listProjects(): Promise<StoredProject[]> {
  if (!isDbConfigured()) {
    return Array.from(getMem().projects.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }
  const cache = getReadCache();
  if (cache.projects && Date.now() - cache.projects.ts < CACHE_TTL_MS) {
    return cache.projects.data;
  }
  const db = getDb();
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      targetUrl: projects.targetUrl,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .orderBy(desc(projects.createdAt))
    .limit(100);
  const data = rows.map((r) => ({
    id: r.id,
    name: r.name,
    targetUrl: r.targetUrl,
    createdAt: r.createdAt.toISOString(),
  }));
  cache.projects = { ts: Date.now(), data };
  return data;
}

export async function findOrCreateProject(
  targetUrl: string,
  name?: string
): Promise<StoredProject> {
  const hostname = new URL(targetUrl).hostname;
  if (!isDbConfigured()) {
    const mem = getMem();
    for (const p of mem.projects.values()) {
      if (p.targetUrl === targetUrl) return p;
    }
    const project: StoredProject = {
      id: newId('proj'),
      name: name?.trim() || hostname,
      targetUrl,
      createdAt: new Date().toISOString(),
    };
    mem.projects.set(project.id, project);
    return project;
  }

  const db = getDb();
  const existing = await db
    .select({
      id: projects.id,
      name: projects.name,
      targetUrl: projects.targetUrl,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .where(eq(projects.targetUrl, targetUrl))
    .limit(1);

  if (existing[0]) {
    return {
      id: existing[0].id,
      name: existing[0].name,
      targetUrl: existing[0].targetUrl,
      createdAt: existing[0].createdAt.toISOString(),
    };
  }

  const id = newId('proj');
  const inserted = await db
    .insert(projects)
    .values({ id, name: name?.trim() || hostname, targetUrl })
    .returning();
  const row = inserted[0]!;
  invalidateReadCaches();
  return {
    id: row.id,
    name: row.name,
    targetUrl: row.targetUrl,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createRun(
  targetUrl: string,
  executionMode: ExecutionMode
): Promise<StoredRun> {
  const project = await findOrCreateProject(targetUrl);
  if (!isDbConfigured()) {
    const run: StoredRun = {
      id: newId('run'),
      projectId: project.id,
      targetUrl,
      executionMode,
      status: 'queued',
      startedAt: new Date().toISOString(),
      overallScore: null,
    };
    getMem().runs.set(run.id, run);
    return run;
  }

  const db = getDb();
  const id = newId('run');
  const inserted = await db
    .insert(runs)
    .values({
      id,
      projectId: project.id,
      targetUrl,
      executionMode,
      status: 'queued',
    })
    .returning();
  invalidateReadCaches();
  return mapRunRow(inserted[0]!);
}

export async function getRun(id: string): Promise<StoredRun | undefined> {
  if (!isDbConfigured()) {
    return getMem().runs.get(id);
  }
  const db = getDb();
  const rows = await db.select().from(runs).where(eq(runs.id, id)).limit(1);
  return rows[0] ? mapRunRow(rows[0]) : undefined;
}

export async function listAllRuns(): Promise<StoredRun[]> {
  if (!isDbConfigured()) {
    return Array.from(getMem().runs.values()).sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt)
    );
  }
  const cache = getReadCache();
  if (cache.runs && Date.now() - cache.runs.ts < CACHE_TTL_MS) {
    return cache.runs.data;
  }
  const db = getDb();
  const rows = await db
    .select({
      id: runs.id,
      projectId: runs.projectId,
      targetUrl: runs.targetUrl,
      executionMode: runs.executionMode,
      status: runs.status,
      startedAt: runs.startedAt,
      completedAt: runs.completedAt,
      overallScore: runs.overallScore,
    })
    .from(runs)
    .orderBy(desc(runs.startedAt))
    .limit(100);

  const staleCutoff = Date.now() - 12 * 60_000;
  const activeHub = cacheBag.__probeLiveHub;
  const staleIds: string[] = [];
  const data = rows.map((r) => {
    const isStuck =
      (r.status === 'queued' || r.status === 'running') &&
      r.startedAt.getTime() < staleCutoff &&
      !activeHub?.has(r.id);
    if (isStuck) staleIds.push(r.id);
    return mapSummaryRunRow(isStuck ? { ...r, status: 'failed' } : r);
  });

  if (staleIds.length > 0) {
    void db
      .update(runs)
      .set({ status: 'failed', completedAt: new Date() })
      .where(inArray(runs.id, staleIds))
      .catch(() => {});
  }

  cache.runs = { ts: Date.now(), data };
  return data;
}

export async function listProjectRuns(projectId: string): Promise<StoredRun[]> {
  if (!isDbConfigured()) {
    return Array.from(getMem().runs.values())
      .filter((r) => r.projectId === projectId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
  const db = getDb();
  const rows = await db
    .select({
      id: runs.id,
      projectId: runs.projectId,
      targetUrl: runs.targetUrl,
      executionMode: runs.executionMode,
      status: runs.status,
      startedAt: runs.startedAt,
      completedAt: runs.completedAt,
      overallScore: runs.overallScore,
    })
    .from(runs)
    .where(eq(runs.projectId, projectId))
    .orderBy(desc(runs.startedAt))
    .limit(100);
  return rows.map(mapSummaryRunRow);
}

export async function saveCompletedReport(report: AuditReport): Promise<StoredRun> {
  const project = await findOrCreateProject(report.targetUrl);
  if (!isDbConfigured()) {
    const run: StoredRun = {
      id: report.runId,
      projectId: project.id,
      targetUrl: report.targetUrl,
      executionMode: report.executionMode,
      status: report.status,
      startedAt: report.startedAt,
      completedAt: report.completedAt ?? new Date().toISOString(),
      overallScore: report.overallScore,
      report,
    };
    getMem().runs.set(run.id, run);
    return run;
  }

  const db = getDb();
  const inserted = await db
    .insert(runs)
    .values({
      id: report.runId,
      projectId: project.id,
      targetUrl: report.targetUrl,
      executionMode: report.executionMode,
      status: report.status,
      startedAt: new Date(report.startedAt),
      completedAt: report.completedAt ? new Date(report.completedAt) : new Date(),
      overallScore: report.overallScore,
      scoreCapApplied: report.scoreCapApplied ?? null,
      reportMetadata: report,
    })
    .onConflictDoUpdate({
      target: runs.id,
      set: {
        status: report.status,
        completedAt: report.completedAt ? new Date(report.completedAt) : new Date(),
        overallScore: report.overallScore,
        scoreCapApplied: report.scoreCapApplied ?? null,
        reportMetadata: report,
      },
    })
    .returning();

  if (report.issues.length > 0) {
    for (const iss of report.issues) {
      await db
        .insert(issues)
        .values({
          id: `${report.runId}_${iss.id}`,
          runId: report.runId,
          category: iss.category,
          severity: iss.severity,
          title: iss.title,
          description: iss.description,
          confidence: iss.confidence,
          source: iss.source,
          evidence: iss.evidence,
          suggestedFix: iss.suggestedFix,
          copyFixPrompt: iss.copyFixPrompt,
          sourceLocation: iss.sourceLocation ?? null,
        })
        .onConflictDoNothing();
    }
  }

  invalidateReadCaches();
  return mapRunRow(inserted[0]!);
}

export async function saveArtifacts(runId: string, items: StoredArtifact[]): Promise<void> {
  if (items.length === 0) return;
  if (!isDbConfigured()) {
    const store = getMem().artifacts;
    for (const item of items) {
      store.set(`${runId}:${item.id}`, item);
    }
    return;
  }
  const db = getDb();
  for (const item of items) {
    await db
      .insert(artifacts)
      .values({
        id: item.id,
        runId,
        artifactType: item.artifactType,
        storageKey: item.storageKey,
        viewport: item.viewport ?? null,
        mimeType: item.mimeType,
        contentBase64: item.contentBase64,
        expiresAt: new Date(item.expiresAt),
      })
      .onConflictDoUpdate({
        target: artifacts.id,
        set: {
          contentBase64: item.contentBase64,
          mimeType: item.mimeType,
          expiresAt: new Date(item.expiresAt),
        },
      });
  }
}

export async function getArtifact(runId: string, artifactId: string): Promise<StoredArtifact | undefined> {
  if (!isDbConfigured()) {
    return getMem().artifacts.get(`${runId}:${artifactId}`);
  }
  const db = getDb();
  const rows = await db
    .select()
    .from(artifacts)
    .where(and(eq(artifacts.id, artifactId), eq(artifacts.runId, runId)))
    .limit(1);
  const row = rows[0];
  if (!row || !row.contentBase64) return undefined;
  return {
    id: row.id,
    runId: row.runId,
    artifactType: row.artifactType,
    storageKey: row.storageKey,
    ...(row.viewport ? { viewport: row.viewport } : {}),
    mimeType: row.mimeType ?? 'image/jpeg',
    contentBase64: row.contentBase64,
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function saveUsageRecord(
  runId: string,
  metrics: { computeUsageMs: number; modelInputTokens: number; modelOutputTokens: number }
): Promise<void> {
  if (!isDbConfigured()) {
    getMem().usage.push({ runId, ...metrics });
    return;
  }
  const db = getDb();
  await db.insert(usage).values({
    id: newId('usg'),
    runId,
    computeUsageMs: Math.round(metrics.computeUsageMs),
    modelInputTokens: Math.round(metrics.modelInputTokens),
    modelOutputTokens: Math.round(metrics.modelOutputTokens),
  });
  invalidateReadCaches();
}

export async function getUsageSummary(): Promise<UsageSummary> {
  if (!isDbConfigured()) {
    const list = getMem().usage;
    return {
      totalRunsLogged: list.length,
      totalComputeMs: list.reduce((s, r) => s + r.computeUsageMs, 0),
      totalInputTokens: list.reduce((s, r) => s + r.modelInputTokens, 0),
      totalOutputTokens: list.reduce((s, r) => s + r.modelOutputTokens, 0),
    };
  }
  const cache = getReadCache();
  if (cache.usage && Date.now() - cache.usage.ts < CACHE_TTL_MS) {
    return cache.usage.data;
  }
  const db = getDb();
  const rows = await db
    .select({
      totalRunsLogged: sql<number>`count(*)::int`,
      totalComputeMs: sql<number>`coalesce(sum(${usage.computeUsageMs}), 0)::int`,
      totalInputTokens: sql<number>`coalesce(sum(${usage.modelInputTokens}), 0)::int`,
      totalOutputTokens: sql<number>`coalesce(sum(${usage.modelOutputTokens}), 0)::int`,
    })
    .from(usage);
  const row = rows[0] ?? {
    totalRunsLogged: 0,
    totalComputeMs: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
  };
  cache.usage = { ts: Date.now(), data: row };
  return row;
}

export async function listRecentFindings(limit = 12): Promise<RecentFindingRecord[]> {
  if (!isDbConfigured()) {
    const out: RecentFindingRecord[] = [];
    for (const r of Array.from(getMem().runs.values()).sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt)
    )) {
      if (r.status !== 'completed' || !r.report) continue;
      for (const iss of r.report.issues) {
        out.push({
          runId: r.id,
          targetUrl: r.targetUrl,
          issue: {
            id: iss.id,
            severity: iss.severity,
            category: iss.category,
            title: iss.title,
            description: iss.description,
            timestamp: iss.timestamp,
          },
        });
      }
      if (out.length >= limit) break;
    }
    return out.slice(0, limit);
  }

  const cache = getReadCache();
  if (
    cache.recentFindings &&
    Date.now() - cache.recentFindings.ts < CACHE_TTL_MS &&
    cache.recentFindings.data.length >= limit
  ) {
    return cache.recentFindings.data.slice(0, limit);
  }

  const db = getDb();
  const rows = await db
    .select({
      runId: issues.runId,
      targetUrl: runs.targetUrl,
      id: issues.id,
      severity: issues.severity,
      category: issues.category,
      title: issues.title,
      description: issues.description,
      createdAt: issues.createdAt,
    })
    .from(issues)
    .innerJoin(runs, eq(issues.runId, runs.id))
    .where(eq(runs.status, 'completed'))
    .orderBy(desc(issues.createdAt))
    .limit(Math.max(limit, 100));

  const order = { critical: 0, warning: 1, polish: 2 } as const;
  const data: RecentFindingRecord[] = rows
    .map((r) => ({
      runId: r.runId,
      targetUrl: r.targetUrl,
      issue: {
        id: r.id,
        severity: (r.severity === 'critical' || r.severity === 'warning' || r.severity === 'polish'
          ? r.severity
          : 'warning') as 'critical' | 'warning' | 'polish',
        category: r.category,
        title: r.title,
        description: r.description,
        timestamp: r.createdAt.toISOString(),
      },
    }))
    .sort((a, b) => order[a.issue.severity] - order[b.issue.severity]);

  cache.recentFindings = { ts: Date.now(), data };
  return data.slice(0, limit);
}

export async function updateRunStatus(
  id: string,
  status: RunStatus
): Promise<StoredRun | undefined> {
  const isTerminal = status === 'completed' || status === 'failed' || status === 'cancelled';
  if (!isDbConfigured()) {
    const run = getMem().runs.get(id);
    if (!run) return undefined;
    run.status = status;
    if (isTerminal) run.completedAt = new Date().toISOString();
    return run;
  }
  const db = getDb();
  const updated = await db
    .update(runs)
    .set({
      status,
      ...(isTerminal ? { completedAt: new Date() } : {}),
    })
    .where(eq(runs.id, id))
    .returning();
  invalidateReadCaches();
  return updated[0] ? mapRunRow(updated[0]) : undefined;
}

let lastPurgeAt = 0;

export async function purgeExpiredArtifacts(force = false): Promise<number> {
  if (!force && Date.now() - lastPurgeAt < 60 * 60 * 1000) return 0;
  lastPurgeAt = Date.now();
  const now = new Date();
  if (!isDbConfigured()) {
    const store = getMem().artifacts;
    let count = 0;
    for (const [k, art] of store.entries()) {
      if (Date.parse(art.expiresAt) <= now.getTime()) {
        store.delete(k);
        count++;
      }
    }
    return count;
  }
  const db = getDb();
  const deleted = await db
    .delete(artifacts)
    .where(lt(artifacts.expiresAt, now))
    .returning({ id: artifacts.id });
  return deleted.length;
}

export async function deleteRun(id: string): Promise<boolean> {
  if (!isDbConfigured()) {
    const mem = getMem();
    const existed = mem.runs.delete(id);
    for (const [k, art] of mem.artifacts.entries()) {
      if (art.runId === id) mem.artifacts.delete(k);
    }
    mem.usage = mem.usage.filter((u) => u.runId !== id);
    return existed;
  }
  const db = getDb();
  const deleted = await db
    .delete(runs)
    .where(eq(runs.id, id))
    .returning({ id: runs.id });
  invalidateReadCaches();
  return deleted.length > 0;
}
