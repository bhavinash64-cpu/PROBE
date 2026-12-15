/**
 * Probe domain types. These mirror the shapes the production Probe backend
 * (Next.js API routes + workers) is expected to return, so the UI can switch
 * from demo data to live data without changing components.
 */
export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type CategoryKey = "reliability" | "uiux" | "performance" | "security" | "seo_a11y";
export type FindingKind = "confirmed" | "suggestion";
export type ScanStatus = "completed" | "partial" | "failed";
export type Device = "desktop" | "tablet" | "mobile";
export type ScanDepth = "quick" | "standard" | "deep";
export type CheckStatus = "passed" | "issues" | "review" | "not_tested";

export type Evidence =
  | { type: "console"; level: "error" | "warning"; lines: string[] }
  | {
      type: "network";
      method: string;
      url: string;
      status: number;
      durationMs: number;
      size?: string;
      note?: string;
    }
  | {
      type: "screenshot";
      caption: string;
      viewport: Device;
      issue: "overflow" | "contrast" | "crash" | "slow-image";
    }
  | { type: "code"; label: string; code: string }
  | { type: "metric"; name: string; value: string; target: string };

export interface Finding {
  id: string;
  title: string;
  severity: Severity;
  /** 0–100. How sure Probe is that this is a real problem. */
  confidence: number;
  kind: FindingKind;
  category: CategoryKey;
  /** Devices this finding was observed on. */
  devices: Device[];
  summary: string;
  explanation: string;
  plainLanguage: string;
  impact: string;
  route: string;
  affectedUrl: string;
  evidenceSummary: string;
  evidence: Evidence[];
  recommendation: string;
  fix?: { label: string; code: string };
}

export interface CoverageCheck {
  label: string;
  status: CheckStatus;
  note?: string;
}

export interface CategoryResult {
  key: CategoryKey;
  /** null means the category was not tested. It never means "passed". */
  score: number | null;
  notTestedReason?: string;
  checks: CoverageCheck[];
}

export type SeverityCounts = Record<Severity, number>;

export interface ScanSummary {
  id: string;
  projectId: string | null;
  projectName: string;
  url: string;
  startedAt: string;
  durationSec: number;
  status: ScanStatus;
  failureReason?: string;
  devices: Device[];
  pagesExplored: number;
  /** null when the scan failed or nothing could be tested. */
  score: number | null;
  categoryScores: Record<CategoryKey, number | null>;
  severityCounts: SeverityCounts;
  issueCount: number;
}

export interface ScanReport extends ScanSummary {
  categories: CategoryResult[];
  findings: Finding[];
}

export interface Project {
  id: string;
  name: string;
  url: string;
  lastScanId: string | null;
  lastScannedAt: string | null;
  lastStatus: ScanStatus | null;
  score: number | null;
  issueCount: number;
  /** Quality scores of past scans, oldest first. */
  trend: number[];
  scanCount: number;
}

export interface Overview {
  totalScans: number;
  issuesDiscovered: number;
  averageScore: number | null;
  projectsMonitored: number;
  severityTotals: SeverityCounts;
  scoreTrend: { label: string; score: number }[];
  recentScans: ScanSummary[];
  projects: Project[];
}

export type AgentTool = "browser" | "console" | "network" | "vitals" | "report";
export type AgentTone = "info" | "ok" | "warn" | "bad";

export interface AgentStep {
  id: string;
  label: string;
  /** The step is complete once this many log lines have been written. */
  doneAt: number;
}

export interface AgentLogLine {
  id: string;
  tool: AgentTool;
  text: string;
  tone: AgentTone;
}

export interface AgentArtifact {
  id: string;
  kind: "report" | "fixes";
  title: string;
  meta: string;
  scanId: string;
}

/** One agent run: the request, its plan, what the agent did and what it produced. */
export interface AgentSession {
  scanId: string;
  target: string;
  mission: string;
  steps: AgentStep[];
  log: AgentLogLine[];
  artifacts: AgentArtifact[];
}
