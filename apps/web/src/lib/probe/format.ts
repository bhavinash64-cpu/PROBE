// Dates render in UTC so the server and the browser always agree.
const DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const TIME = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso));
}
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${DATE.format(d)} · ${TIME.format(d)} UTC`;
}
export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s.toString().padStart(2, "0")}s` : `${s}s`;
}
export function stripScheme(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

export type Tone = "good" | "warn" | "bad" | "none";
export function scoreTone(score: number | null): Tone {
  if (score === null) return "none";
  if (score >= 85) return "good";
  if (score >= 65) return "warn";
  return "bad";
}
export function scoreLabel(score: number | null): string {
  if (score === null) return "Not tested";
  if (score >= 85) return "Healthy";
  if (score >= 65) return "Needs attention";
  return "At risk";
}
