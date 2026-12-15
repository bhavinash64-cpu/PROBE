import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";

import { useInView, useReducedMotion } from "@/components/probe/fx";
import { cn } from "@/lib/utils";

const TERMINAL_LINES: { text: string; tone: "cmd" | "muted" | "ok" | "bad" | "warn" | "plain" }[] = [
  { text: "$ probe scan http://localhost:3000", tone: "cmd" },
  { text: "  Connecting to localhost:3000", tone: "muted" },
  { text: "✓ Explored 12 pages", tone: "ok" },
  { text: "✓ Collected console output and network requests", tone: "ok" },
  { text: "✓ Captured desktop and mobile screenshots", tone: "ok" },
  { text: "", tone: "plain" },
  { text: "  Quality score  68 / 100", tone: "plain" },
  { text: "  ✗ 2 critical   ✗ 3 high   ! 3 medium   · 1 low", tone: "bad" },
  { text: "", tone: "plain" },
  { text: "  CRITICAL  Checkout crashes with an unhandled TypeError", tone: "bad" },
  { text: "            /checkout · OrderSummary.tsx:42", tone: "muted" },
  { text: "", tone: "plain" },
  { text: "  Report saved to ./probe-report.json", tone: "muted" },
];

const TONE: Record<(typeof TERMINAL_LINES)[number]["tone"], string> = {
  cmd: "text-terminal-foreground font-medium",
  muted: "text-terminal-muted",
  ok: "text-terminal-ok",
  bad: "text-terminal-bad",
  warn: "text-terminal-warn",
  plain: "text-terminal-foreground",
};

export function TerminalDemo({ className }: { className?: string }) {
  const [shown, setShown] = useState(TERMINAL_LINES.length);
  const [ref, inView] = useInView<HTMLDivElement>();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (inView && !reduced) setShown(1);
  }, [inView, reduced]);
  useEffect(() => {
    if (shown >= TERMINAL_LINES.length) return;
    const timer = window.setTimeout(() => setShown((n) => n + 1), 260);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return (
    <div ref={ref} className={cn("overflow-hidden rounded-xl border border-border bg-terminal shadow-lift", className)}>
      <div className="flex items-center gap-1.5 border-b border-white/10 px-3.5 py-2.5">
        <span className="size-2.5 rounded-full bg-white/15" />
        <span className="size-2.5 rounded-full bg-white/15" />
        <span className="size-2.5 rounded-full bg-white/15" />
        <span className="ml-2 font-mono text-[11px] text-terminal-muted">example output</span>
        <button type="button" onClick={() => setShown(1)} className="ml-auto flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] text-terminal-muted hover:bg-white/10 hover:text-terminal-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring">
          <RotateCcw className="size-3" /> Replay
        </button>
      </div>
      <pre className="min-h-[19rem] overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed" aria-label="Example terminal output of a Probe scan">
        {TERMINAL_LINES.slice(0, shown).map((line, i) => (
          <div key={i} className={TONE[line.tone]}>{line.text || " "}</div>
        ))}
      </pre>
    </div>
  );
}
