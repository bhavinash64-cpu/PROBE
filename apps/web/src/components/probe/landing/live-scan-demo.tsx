import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Wand2 } from "lucide-react";

import { Tilt, useInView, useReducedMotion } from "@/components/probe/fx";
import { KindBadge, SEV_DOT, SeverityBadge } from "@/components/probe/primitives";
import type { FindingKind, Severity } from "@/lib/probe/types";
import { cn } from "@/lib/utils";

const LOGS = [
  "Opening storefront.example in a desktop browser",
  "GET / · 200 · 412 ms",
  "Measuring Core Web Vitals on /",
  "Captured mobile screenshot of /",
  "GET /products · 200 · 268 ms",
  "Checking layout at 375 px",
  "GET /checkout · 200 · 530 ms",
  "console.error on /checkout",
  "Reading response headers",
  "Reviewing third-party scripts",
  "Scoring 12 pages",
  "Report ready",
];
const LAST = LOGS.length - 1;

interface DemoFinding {
  id: string;
  at: number;
  x: number;
  y: number;
  sev: Severity;
  kind: FindingKind;
  title: string;
  meta: string;
  fix: string;
}
const FINDINGS: DemoFinding[] = [
  { id: "lcp", at: 3, x: 64, y: 31, sev: "high", kind: "confirmed", title: "Largest Contentful Paint is 4.8 s on mobile", meta: "/ · hero.png is 2.4 MB", fix: "Serve the hero image as AVIF at its displayed size and preload it." },
  { id: "overflow", at: 5, x: 27, y: 66, sev: "medium", kind: "confirmed", title: "Product grid overflows at 375 px", meta: "/products · horizontal scroll", fix: "Let the grid wrap: replace the fixed 3 columns with auto-fill, min 160 px." },
  { id: "crash", at: 7, x: 80, y: 86, sev: "critical", kind: "confirmed", title: "Checkout crashes with an unhandled TypeError", meta: "/checkout · OrderSummary.tsx:42", fix: "Guard order.items before mapping; render the empty state when it is undefined." },
  { id: "chat", at: 9, x: 90, y: 11, sev: "medium", kind: "suggestion", title: "Third-party chat script may delay first paint", meta: "All pages · not measured", fix: "Load the widget after the page becomes interactive, then re-measure." },
];
const CATEGORIES = [
  { label: "Reliability", score: 52, at: 7, bar: "bg-destructive" },
  { label: "UI/UX", score: 71, at: 5, bar: "bg-warning" },
  { label: "Performance", score: 58, at: 3, bar: "bg-destructive" },
  { label: "Security", score: 49, at: 9, bar: "bg-destructive" },
];

function Ring({ value, done }: { value: number; done: boolean }) {
  const size = 112;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={done ? "Quality score 68 out of 100" : `Scan ${value}% complete`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className={cn("transition-[stroke-dashoffset,stroke] duration-700 ease-out", done ? "stroke-warning" : "stroke-primary")} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-3xl font-semibold tracking-tight">{done ? 68 : `${value}%`}</span>
        <span className="mt-0.5 text-[10px] text-muted-foreground">{done ? "out of 100" : "scanning"}</span>
      </div>
    </div>
  );
}

/** Self-playing walkthrough of a scan. Sample data only; nothing is contacted. */
export function LiveScanDemo() {
  const [ref, inView] = useInView<HTMLDivElement>();
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const done = step >= LAST;

  useEffect(() => {
    if (!inView) return;
    if (reduced) setStep(LAST);
    else setPlaying(true);
  }, [inView, reduced]);

  useEffect(() => {
    if (!playing || done) return;
    const timer = window.setTimeout(() => setStep((s) => Math.min(LAST, s + 1)), 900);
    return () => window.clearTimeout(timer);
  }, [playing, done, step]);

  const visible = FINDINGS.filter((f) => step >= f.at);
  const active = visible.find((f) => f.id === selected) ?? visible[visible.length - 1] ?? null;
  const replay = () => {
    setSelected(null);
    setStep(0);
    setPlaying(true);
  };

  return (
    <Tilt max={3}>
      <div ref={ref} className="relative rounded-[1.25rem] p-px border-glow shadow-lift">
        <div className="overflow-hidden rounded-[calc(1.25rem-1px)] bg-card" aria-label="Example Probe scan">
          <div className="flex items-center gap-1.5 border-b border-border bg-surface px-4 py-2.5">
            <span className="size-2.5 rounded-full bg-sev-critical/70" />
            <span className="size-2.5 rounded-full bg-sev-medium/70" />
            <span className="size-2.5 rounded-full bg-success/70" />
            <span className="mx-auto flex h-6 w-full max-w-xs items-center justify-center gap-1.5 rounded-md border border-border bg-background font-mono text-[11px] text-muted-foreground">
              <span className={cn("size-1.5 rounded-full", done ? "bg-success" : "animate-pulse bg-primary")} />
              storefront.example
            </span>
            <span className="hidden rounded border border-dashed border-border px-1.5 py-0.5 text-[10px] text-muted-foreground sm:block">Sample scan</span>
          </div>

          <div className="grid grid-cols-1 gap-px bg-border lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            {/* The page being inspected */}
            <div className="relative min-w-0 bg-card p-4 sm:p-5">
              <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-border bg-background bg-dots">
                <div className="flex h-[9%] items-center gap-2 border-b border-border bg-card px-3">
                  <span className="h-2 w-10 rounded-full bg-foreground/25" />
                  <span className="ml-auto h-1.5 w-8 rounded-full bg-muted-foreground/25" />
                  <span className="h-1.5 w-8 rounded-full bg-muted-foreground/25" />
                  <span className="h-4 w-10 rounded bg-primary/70" />
                </div>
                <div className="grid h-[38%] grid-cols-2 gap-3 p-3">
                  <div className="flex flex-col justify-center gap-2">
                    <span className="h-2.5 w-4/5 rounded-full bg-foreground/30" />
                    <span className="h-2.5 w-3/5 rounded-full bg-foreground/30" />
                    <span className="h-1.5 w-full rounded-full bg-muted-foreground/20" />
                    <span className="h-1.5 w-2/3 rounded-full bg-muted-foreground/20" />
                    <span className="mt-1 h-5 w-16 rounded bg-primary/70" />
                  </div>
                  <div className="rounded-lg bg-linear-to-br from-primary/30 via-aurora-3/25 to-aurora-2/30" />
                </div>
                <div className="grid h-[33%] grid-cols-3 gap-2 px-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-2">
                      <span className="flex-1 rounded bg-muted" />
                      <span className="h-1.5 w-3/4 rounded-full bg-muted-foreground/25" />
                      <span className="h-1.5 w-1/3 rounded-full bg-foreground/30" />
                    </div>
                  ))}
                </div>
                <div className="flex h-[20%] items-center justify-between px-3">
                  <span className="h-1.5 w-24 rounded-full bg-muted-foreground/20" />
                  <span className="h-6 w-20 rounded bg-foreground/80" />
                </div>

                {playing && !done ? (
                  <div className="pointer-events-none absolute inset-x-0 h-16 animate-beam border-b border-primary bg-linear-to-b from-transparent to-primary/25" aria-hidden="true" />
                ) : null}

                {visible.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelected(f.id)}
                    aria-label={`Show finding: ${f.title}`}
                    aria-pressed={active?.id === f.id}
                    className="absolute flex size-7 animate-pin cursor-pointer items-center justify-center rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    style={{ left: `${f.x}%`, top: `${f.y}%` }}
                  >
                    <span className={cn("absolute size-3 animate-ping-soft rounded-full", SEV_DOT[f.sev])} />
                    <span className={cn("relative size-3 rounded-full ring-2 ring-background transition-transform", SEV_DOT[f.sev], active?.id === f.id && "scale-150")} />
                  </button>
                ))}
              </div>

              <div className="mt-3 flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground" aria-live="off">
                  <span className="text-primary">›</span> {LOGS[step]}
                  {!done ? <span className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 animate-blink bg-primary" /> : null}
                </p>
                {!done ? (
                  <button type="button" onClick={() => setPlaying((p) => !p)} className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring">
                    {playing ? <Pause className="size-3" /> : <Play className="size-3" />}
                    {playing ? "Pause demo" : "Play demo"}
                  </button>
                ) : null}
                <button type="button" onClick={replay} className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring">
                  <RotateCcw className="size-3" /> Replay
                </button>
              </div>
            </div>

            {/* What Probe has found so far */}
            <div className="flex min-w-0 flex-col bg-card p-4 sm:p-5">
              <div className="flex items-center gap-4">
                <Ring value={done ? 68 : Math.round((step / LAST) * 100)} done={done} />
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-2.5">
                  {CATEGORIES.map((c) => {
                    const ready = step >= c.at;
                    return (
                      <div key={c.label} className="min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[11px] text-muted-foreground">{c.label}</span>
                          <span className="tabular text-xs font-semibold">{ready ? c.score : "…"}</span>
                        </div>
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                          <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", c.bar)} style={{ width: ready ? `${c.score}%` : "0%" }} />
                        </div>
                      </div>
                    );
                  })}
                  <div className="col-span-2 flex items-center justify-between rounded-md border border-dashed border-border px-2 py-1">
                    <span className="text-[11px] text-muted-foreground">Signed-in pages</span>
                    <span className="text-[11px] font-medium text-muted-foreground">Not tested</span>
                  </div>
                </div>
              </div>

              <ul className="mt-4 min-h-44 space-y-1.5">
                {visible.length === 0 ? <li className="py-6 text-center text-xs text-muted-foreground">Findings appear here as Probe explores.</li> : null}
                {visible.map((f) => (
                  <li key={f.id} className="animate-rise">
                    <button
                      type="button"
                      onClick={() => setSelected(f.id)}
                      className={cn(
                        "grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border px-3 py-2 text-left transition-all focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
                        active?.id === f.id ? "border-primary/50 bg-primary/5 shadow-soft" : "border-border hover:border-foreground/25",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium">{f.title}</span>
                        <span className="block truncate font-mono text-[10.5px] text-muted-foreground">{f.meta}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="hidden xl:block"><KindBadge kind={f.kind} /></span>
                        <SeverityBadge severity={f.sev} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex min-h-14 items-start gap-2.5 rounded-lg bg-muted p-3 text-xs">
                <Wand2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <p key={active?.id ?? "none"} className="animate-rise text-muted-foreground">
                  {active ? (
                    <>
                      <span className="font-medium text-foreground">{active.kind === "suggestion" ? "Worth checking: " : "Suggested fix: "}</span>
                      {active.fix}
                    </>
                  ) : (
                    "Select a marker on the page to see its suggested fix."
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Tilt>
  );
}
