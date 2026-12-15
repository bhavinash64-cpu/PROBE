/**
 * Probe data access — the single integration point for the frontend.
 *
 * PROTOTYPE: every function below resolves with demonstration data from
 * `demo-data.ts`. To connect the real Probe backend, replace each body with a
 * request to its endpoint (noted per function) and keep the return types.
 * Components and routes only ever import from this file and `queries.ts`.
 */
import { notFound } from "next/navigation";
import { SEVERITIES } from "./constants";
import {
  DEMO_SCORE_TREND,
  demoProjects,
  demoReportForUrl,
  demoReports,
  demoScans,
  emptySeverityCounts,
} from "./demo-data";
import type { AgentLogLine, AgentSession, AgentTool, AgentTone, CategoryKey, Overview, Project, ScanReport, ScanSummary, Severity } from "./types";

/** True while the app is served by demonstration data. */
export const IS_DEMO_DATA = true;

/** GET /api/projects */
export async function listProjects(): Promise<Project[]> {
  return demoProjects();
}

/** GET /api/scans */
export async function listScans(): Promise<ScanSummary[]> {
  return demoScans();
}

/** GET /api/scans/:id/report */
export async function getReport(id: string): Promise<ScanReport> {
  const simulated = /^demo\.([a-z]+)\.([0-9a-z]+)\.(.+)$/.exec(id);
  if (simulated) {
    const [, flags = "", stamp = "0", target = ""] = simulated;
    const time = parseInt(stamp, 36);
    const startedAt = new Date(Number.isFinite(time) ? time : 0).toISOString();
    return demoReportForUrl(id, flags, startedAt, decodeURIComponent(target));
  }
  const report = demoReports().find((r) => r.id === id && r.status !== "failed");
  if (!report) throw notFound();
  return report;
}

/** GET /api/overview */
export async function getOverview(): Promise<Overview> {
  const scans = demoScans();
  const projects = demoProjects();
  const severityTotals = emptySeverityCounts();
  for (const scan of scans) for (const sev of SEVERITIES) severityTotals[sev] += scan.severityCounts[sev];
  const scored = projects.map((p) => p.score).filter((v): v is number => v !== null);
  return {
    totalScans: scans.length,
    issuesDiscovered: scans.reduce((sum, scan) => sum + scan.issueCount, 0),
    averageScore: scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null,
    projectsMonitored: projects.length,
    severityTotals,
    scoreTrend: DEMO_SCORE_TREND,
    recentScans: scans.slice(0, 5),
    projects,
  };
}

/** Builds the report id for a simulated scan. Replaced by POST /api/scans. */
export function simulatedScanId(url: string, flags: string): string {
  return `demo.${flags}.${Date.now().toString(36)}.${encodeURIComponent(url)}`;
}

const CATEGORY_TOOL: Record<CategoryKey, AgentTool> = {
  reliability: "console",
  uiux: "browser",
  performance: "vitals",
  security: "network",
  seo_a11y: "browser",
};
const SEVERITY_TONE: Record<Severity, AgentTone> = { critical: "bad", high: "bad", medium: "warn", low: "info", info: "info" };

/** GET /api/agent/sessions/latest — the most recent agent run, or null before the first one. */
export async function getAgentSession(): Promise<AgentSession | null> {
  const report = demoReports().find((r) => r.status === "completed");
  if (!report) return null;
  const host = report.url.replace(/^https?:\/\//, "");
  const checks: AgentLogLine[] = report.findings.slice(0, 8).map((f) => ({
    id: f.id,
    tool: CATEGORY_TOOL[f.category],
    text: `${f.route} — ${f.title}`,
    tone: SEVERITY_TONE[f.severity],
  }));
  const log: AgentLogLine[] = [
    { id: "open", tool: "browser", text: `Opened ${host}`, tone: "info" },
    { id: "map", tool: "browser", text: `Mapped ${report.pagesExplored} pages on ${report.devices.join(" and ")}`, tone: "ok" },
    ...checks,
    { id: "write", tool: "report", text: `Wrote the report: ${report.issueCount} issues, score ${report.score ?? "not available"}`, tone: "ok" },
  ];
  const confirmed = report.findings.filter((f) => f.kind === "confirmed").length;
  return {
    scanId: report.id,
    target: host,
    mission: `Check ${host} on ${report.devices.join(" and ")} and tell me what to fix first.`,
    steps: [
      { id: "open", label: "Open the site in a real browser", doneAt: 1 },
      { id: "map", label: "Map the pages worth testing", doneAt: 2 },
      { id: "checks", label: "Run the checks on every page", doneAt: 2 + checks.length },
      { id: "write", label: "Write up findings and fixes", doneAt: log.length },
    ],
    log,
    artifacts: [
      { id: "report", kind: "report", title: "Quality report", meta: `Score ${report.score ?? "—"} · ${report.issueCount} issues`, scanId: report.id },
      { id: "fixes", kind: "fixes", title: "Fix plan", meta: `${confirmed} confirmed · ${report.findings.length - confirmed} AI suggestions`, scanId: report.id },
    ],
  };
}
