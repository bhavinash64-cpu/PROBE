import { CATEGORY_LABEL, SEVERITY_LABEL } from "./constants";
import { formatDateTime } from "./format";
import type { ScanReport } from "./types";

export function reportToMarkdown(report: ScanReport): string {
  const lines: string[] = [
    `# Probe report — ${report.url}`,
    "",
    `- Scanned: ${formatDateTime(report.startedAt)}`,
    `- Status: ${report.status}`,
    `- Overall quality score: ${report.score ?? "Not tested"}`,
    "",
    "## Categories",
    ...report.categories.map(
      (c) =>
        `- ${CATEGORY_LABEL[c.key]}: ${c.score ?? `Not tested${c.notTestedReason ? ` (${c.notTestedReason})` : ""}`}`,
    ),
    "",
  ];
  for (const kind of ["confirmed", "suggestion"] as const) {
    const items = report.findings.filter((f) => f.kind === kind);
    lines.push(kind === "confirmed" ? "## Confirmed findings" : "## AI suggestions (unverified)", "");
    if (items.length === 0) lines.push("None.", "");
    for (const f of items) {
      lines.push(
        `### [${SEVERITY_LABEL[f.severity]}] ${f.title}`,
        "",
        `- Category: ${CATEGORY_LABEL[f.category]}`,
        `- Confidence: ${f.confidence}%`,
        `- Affected URL: ${f.affectedUrl}`,
        "",
        f.explanation,
        "",
        `**Evidence:** ${f.evidenceSummary}`,
        "",
        `**Recommended fix:** ${f.recommendation}`,
        "",
      );
    }
  }
  return lines.join("\n");
}

export function downloadFile(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function buildRecommendationText(f: ScanReport["findings"][number]): string {
  return [
    `${f.title} (${SEVERITY_LABEL[f.severity]})`,
    `Affected: ${f.affectedUrl}`,
    "",
    f.recommendation,
    ...(f.fix ? ["", f.fix.code] : []),
  ].join("\n");
}
