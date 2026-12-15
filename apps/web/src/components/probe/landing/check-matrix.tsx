import { memo, useMemo, useState, type CSSProperties, type MouseEvent } from "react";

import { CountUp, useInView } from "@/components/probe/fx";
import { cn } from "@/lib/utils";

const PAGES = ["/", "/products", "/products/[id]", "/cart", "/checkout", "/search", "/about", "/blog", "/blog/[slug]", "/contact", "/account", "/orders"];
const SIGNED_IN = new Set(["/account", "/orders"]);
const GROUPS: { category: string; checks: string[] }[] = [
  { category: "Reliability", checks: ["Uncaught exceptions", "Console errors", "Failed requests", "Broken links", "Missing images", "Unhandled rejections", "Redirect loops", "Form submission", "Hydration warnings"] },
  { category: "UI/UX", checks: ["Horizontal overflow", "Clipped text", "Tap target size", "Overlapping elements", "Colour contrast", "Font loading shift", "Focus visibility", "Empty states", "Viewport meta"] },
  { category: "Performance", checks: ["Largest Contentful Paint", "Cumulative Layout Shift", "Interaction to Next Paint", "Time to first byte", "Image weight", "Unused JavaScript", "Render-blocking CSS", "Cache headers", "Third-party cost"] },
  { category: "Security", checks: ["Exposed secrets", "Content-Security-Policy", "Strict-Transport-Security", "Mixed content", "Cookie flags", "Frame protection", "Source maps exposed", "Referrer policy", "Open redirects"] },
  { category: "SEO & accessibility", checks: ["Page title", "Meta description", "Image alt text", "Heading order", "Form labels", "Landmarks", "Language attribute", "Canonical link"] },
];
const CHECKS = GROUPS.flatMap((g) => g.checks.map((name) => ({ name, category: g.category })));
const COMBOS = PAGES.length * 2;
const TOTAL = CHECKS.length * COMBOS;

type State = "p" | "c" | "h" | "m" | "l" | "n";
const STATE_LABEL: Record<State, string> = { p: "Passed", c: "Critical", h: "High", m: "Medium", l: "Low", n: "Not tested" };
const STATE_TEXT: Record<State, string> = { p: "text-success", c: "text-sev-critical", h: "text-sev-high", m: "text-sev-medium", l: "text-sev-low", n: "text-muted-foreground" };

interface Cell {
  check: string;
  category: string;
  page: string;
  device: string;
  state: State;
}
function cellAt(i: number): Cell {
  const check = CHECKS[Math.floor(i / COMBOS)] ?? { name: "", category: "" };
  const combo = i % COMBOS;
  const page = PAGES[combo >> 1] ?? "/";
  const roll = (Math.imul(i + 11, 2654435761) >>> 0) % 1000;
  const state: State = SIGNED_IN.has(page) ? "n" : roll < 6 ? "c" : roll < 18 ? "h" : roll < 38 ? "m" : roll < 56 ? "l" : "p";
  return { check: check.name, category: check.category, page, device: combo & 1 ? "mobile" : "desktop", state };
}
const CELLS = Array.from({ length: TOTAL }, (_, i) => cellAt(i));

type Status = "all" | "issues" | "untested" | "passed";
const STATUS: { id: Status; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "issues", label: "Issues" },
  { id: "untested", label: "Not tested" },
  { id: "passed", label: "Passed" },
];
function matches(cell: Cell, status: Status, category: string | null) {
  if (category && cell.category !== category) return false;
  if (status === "issues") return cell.state !== "p" && cell.state !== "n";
  if (status === "untested") return cell.state === "n";
  if (status === "passed") return cell.state === "p";
  return true;
}

const Grid = memo(function Grid({ status, category, inView, onPick }: { status: Status; category: string | null; inView: boolean; onPick: (i: number) => void }) {
  const pick = (e: MouseEvent<HTMLDivElement>) => {
    const raw = (e.target as HTMLElement).dataset["i"];
    if (raw !== undefined) onPick(Number(raw));
  };
  return (
    <div
      onMouseOver={pick}
      onClick={pick}
      role="img"
      aria-label={`Grid of ${TOTAL} check results from a sample scan`}
      className={cn("matrix grid grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px] sm:gap-1 lg:grid-cols-[repeat(48,minmax(0,1fr))]", inView && "is-in")}
    >
      {CELLS.map((cell, i) => (
        <div
          key={i}
          data-i={i}
          data-s={cell.state}
          {...(matches(cell, status, category) ? {} : { "data-dim": "" })}
          className="matrix-cell cursor-crosshair"
          style={{ "--d": `${((i % 48) + Math.floor(i / 48)) * 14}ms` } as CSSProperties}
        />
      ))}
    </div>
  );
});

/** Every square is one check on one page and device, from the sample scan. */
export function CheckMatrix() {
  const [ref, inView] = useInView<HTMLDivElement>();
  const [status, setStatus] = useState<Status>("all");
  const [category, setCategory] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const counts = useMemo(() => {
    let passed = 0;
    let untested = 0;
    for (const c of CELLS) {
      if (c.state === "p") passed++;
      else if (c.state === "n") untested++;
    }
    return { passed, untested, issues: TOTAL - passed - untested };
  }, []);
  const cell = picked === null ? null : (CELLS[picked] ?? null);
  const chip = (on: boolean) =>
    cn(
      "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-all focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
      on ? "border-primary bg-primary text-primary-foreground shadow-soft" : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground",
    );

  return (
    <div ref={ref}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Checks run", value: TOTAL, tone: "text-foreground" },
          { label: "Passed", value: counts.passed, tone: "text-success" },
          { label: "Issues found", value: counts.issues, tone: "text-sev-critical" },
          { label: "Not tested", value: counts.untested, tone: "text-muted-foreground" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-card p-4 shadow-soft">
            <CountUp value={s.value} className={cn("text-3xl font-semibold tracking-tight", s.tone)} />
            <p className="mt-1 text-xs text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filter checks by result">
        {STATUS.map((s) => (
          <button key={s.id} type="button" aria-pressed={status === s.id} onClick={() => setStatus(s.id)} className={chip(status === s.id)}>
            {s.label}
          </button>
        ))}
        <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
        {GROUPS.map((g) => (
          <button key={g.category} type="button" aria-pressed={category === g.category} onClick={() => setCategory((c) => (c === g.category ? null : g.category))} className={chip(category === g.category)}>
            {g.category}
          </button>
        ))}
      </div>

      <div className="mt-5 rounded-2xl border border-border bg-card p-3 shadow-lift sm:p-5">
        <Grid status={status} category={category} inView={inView} onPick={setPicked} />
        <div className="mt-4 flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-sm">
          {cell ? (
            <>
              <span className={cn("font-semibold", STATE_TEXT[cell.state])}>{STATE_LABEL[cell.state]}</span>
              <span className="font-medium">{cell.check}</span>
              <span className="text-muted-foreground">{cell.category}</span>
              <span className="font-mono text-xs text-muted-foreground">{cell.page} · {cell.device}</span>
              {cell.state === "n" ? <span className="text-xs text-muted-foreground">Needs sign-in details, so Probe did not guess.</span> : null}
            </>
          ) : (
            <span className="text-muted-foreground">Point at any square to see which check it is, on which page and device.</span>
          )}
        </div>
      </div>
    </div>
  );
}
