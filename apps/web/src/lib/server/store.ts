import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { getDb, projects, runs } from '@probe/database';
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

interface MemoryStore {
  projects: Map<string, StoredProject>;
  runs: Map<string, StoredRun>;
  rateHits: Map<string, number[]>;
}

const g = globalThis as unknown as { __probeStore?: MemoryStore };
function getMem(): MemoryStore {
  if (!g.__probeStore) {
    g.__probeStore = { projects: new Map(), runs: new Map(), rateHits: new Map() };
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
  const hits = (mem.rateHits.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxRequests) {
    mem.rateHits.set(key, hits);
    return false;
  }
  hits.push(now);
  mem.rateHits.set(key, hits);
  return true;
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
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    targetUrl: r.targetUrl,
    createdAt: r.createdAt.toISOString(),
  }));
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
  const db = getDb();
  const rows = await db
    .select()
    .from(runs)
    .orderBy(desc(runs.startedAt))
    .limit(100);
  return rows.map(mapRunRow);
}

export async function listProjectRuns(projectId: string): Promise<StoredRun[]> {
  if (!isDbConfigured()) {
    return Array.from(getMem().runs.values())
      .filter((r) => r.projectId === projectId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
  const db = getDb();
  const rows = await db
    .select()
    .from(runs)
    .where(eq(runs.projectId, projectId))
    .orderBy(desc(runs.startedAt))
    .limit(100);
  return rows.map(mapRunRow);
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
  return mapRunRow(inserted[0]!);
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
  return updated[0] ? mapRunRow(updated[0]) : undefined;
}
