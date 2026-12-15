import type { CategoryKey, ScanDepth, Severity } from "./types";

export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
export const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Informational",
};
export const SEVERITY_RANK: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export const CATEGORIES: CategoryKey[] = [
  "reliability",
  "uiux",
  "performance",
  "security",
  "seo_a11y",
];
export const CATEGORY_LABEL: Record<CategoryKey, string> = {
  reliability: "Reliability",
  uiux: "UI/UX",
  performance: "Performance",
  security: "Security",
  seo_a11y: "SEO & accessibility",
};
/** One-letter flags used to carry a scan configuration through the URL. */
export const CATEGORY_FLAG: Record<CategoryKey, string> = {
  reliability: "r",
  uiux: "u",
  performance: "p",
  security: "s",
  seo_a11y: "a",
};
export const DEFAULT_FLAGS = "dmrupsa";

export const DEPTHS: { value: ScanDepth; label: string; pages: number; hint: string }[] = [
  { value: "quick", label: "Quick", pages: 5, hint: "Up to 5 pages · about 1 minute" },
  { value: "standard", label: "Standard", pages: 25, hint: "Up to 25 pages · about 3 minutes" },
  { value: "deep", label: "Deep", pages: 100, hint: "Up to 100 pages · about 10 minutes" },
];
