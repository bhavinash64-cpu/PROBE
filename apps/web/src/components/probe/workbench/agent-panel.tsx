"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowUpRight, Check, CircleDashed, FileText, Gauge, Globe, ListChecks, Loader2, Network, Pause, Play, RotateCcw, Sparkles, TerminalSquare, Wrench, X } from "lucide-react";

import { useReducedMotion } from "@/components/probe/fx";
import { MissionComposer } from "@/components/probe/workbench/mission-composer";
import { agentSessionQuery } from "@/lib/probe/queries";
import type { AgentTone, AgentTool } from "@/lib/probe/types";
import { cn } from "@/lib/utils";

const TOOL_ICON: Record<AgentTool, typeof Globe> = { browser: Globe, console: TerminalSquare, network: Network, vitals: Gauge, report: FileText };
const TOOL_LABEL: Record<AgentTool, string> = { browser: "Browser", console: "Console", network: "Network", vitals: "Speed", report: "Report" };
const TONE: Record<AgentTone, string> = { info: "text-muted-foreground", ok: "text-success", warn: "text-warning", bad: "text-destructive" };

const iconButton =
  "flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-3.5";

/** Side panel that replays the agent's latest run: its plan, each action, and what it produced. */
export function AgentPanel({ onClose, className }: { onClose?: () => void; className?: string }) {
  const { data: session } = useSuspenseQuery(agentSessionQuery);
  const reduced = useReducedMotion();
  const total = session?.log.length ?? 0;
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(true);
  const logRef = useRef<HTMLOListElement | null>(null);
  const done = cursor >= total;

  // With reduced motion the run is shown finished instead of replayed.
  useEffect(() => {
    if (reduced) setCursor(total);
  }, [reduced, total]);

  useEffect(() => {
    if (!playing || reduced || done) return;
    const timer = window.setTimeout(() => setCursor((c) => c + 1), cursor === 0 ? 700 : 1100);
    return () => window.clearTimeout(timer);
  }, [playing, reduced, done, cursor]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [cursor]);

  const state = done ? "Done" : playing ? "Working" : "Paused";

  return (
    <aside className={cn("flex min-h-0 w-full flex-col bg-sidebar", className)} aria-label="Probe agent">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
        <span className="flex size-6 items-center justify-center rounded-md bg-brand text-primary-foreground">
          <Sparkles className="size-3.5" />
        </span>
        <span className="text-sm font-semibold">Agent</span>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[11px] font-medium", done ? "text-success" : "text-muted-foreground")} role="status">
          <span className={cn("size-1.5 rounded-full", done ? "bg-success" : playing ? "animate-pulse bg-primary" : "bg-warning")} />
          {state}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          {session && !done ? (
            <button type="button" className={iconButton} onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause the replay" : "Resume the replay"}>
              {playing ? <Pause /> : <Play />}
            </button>
          ) : null}
          {session && done ? (
            <button
              type="button"
              className={iconButton}
              onClick={() => {
                setCursor(0);
                setPlaying(true);
              }}
              aria-label="Replay this run"
            >
              <RotateCcw />
            </button>
          ) : null}
          {onClose ? (
            <button type="button" className={iconButton} onClick={onClose} aria-label="Hide the agent panel">
              <X />
            </button>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {session ? (
          <>
            <p className="text-center text-[11px] text-muted-foreground">Replay of the latest sample run</p>
            <div className="ml-8 rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-sm text-primary-foreground shadow-soft">{session.mission}</div>

            <section className="overflow-hidden rounded-xl border border-border bg-card">
              <header className="flex items-center gap-2 border-b border-border px-3 py-2">
                <ListChecks className="size-3.5 text-primary" />
                <h3 className="text-xs font-semibold">Plan</h3>
                <span className="tabular ml-auto text-[11px] text-muted-foreground">
                  {session.steps.filter((s) => cursor >= s.doneAt).length}/{session.steps.length}
                </span>
              </header>
              <div className="h-0.5 bg-muted">
                <div className="h-full bg-brand transition-[width] duration-700 ease-out" style={{ width: `${total ? (Math.min(cursor, total) / total) * 100 : 0}%` }} />
              </div>
              <ol className="space-y-2 p-3">
                {session.steps.map((step, i) => {
                  const complete = cursor >= step.doneAt;
                  const active = !complete && cursor >= (session.steps[i - 1]?.doneAt ?? 0);
                  return (
                    <li key={step.id} className={cn("flex items-start gap-2 text-[13px] transition-colors", complete ? "text-foreground" : active ? "text-foreground" : "text-muted-foreground")}>
                      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
                        {complete ? (
                          <span className="flex size-4 items-center justify-center rounded-full bg-success/15 text-success">
                            <Check className="size-3" />
                          </span>
                        ) : active ? (
                          <Loader2 className={cn("size-3.5 text-primary", playing && "animate-spin")} />
                        ) : (
                          <CircleDashed className="size-3.5" />
                        )}
                      </span>
                      <span className={cn(complete && "line-through decoration-muted-foreground/40")}>{step.label}</span>
                    </li>
                  );
                })}
              </ol>
            </section>

            <section className="overflow-hidden rounded-xl border border-border bg-terminal">
              <header className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
                <TerminalSquare className="size-3.5 text-terminal-muted" />
                <h3 className="text-xs font-semibold text-terminal-foreground">Activity</h3>
                {!done ? <span className="ml-auto size-1.5 animate-blink rounded-full bg-terminal-ok" aria-hidden="true" /> : null}
              </header>
              <ol ref={logRef} className="max-h-60 min-h-24 space-y-1.5 overflow-y-auto p-3 font-mono text-[11.5px] leading-relaxed" aria-live="off">
                {session.log.slice(0, cursor).map((line) => {
                  const Icon = TOOL_ICON[line.tool];
                  return (
                    <li key={line.id} className="flex animate-rise items-start gap-2 text-terminal-foreground">
                      <Icon className={cn("mt-0.5 size-3.5 shrink-0", line.tone === "bad" ? "text-terminal-bad" : line.tone === "warn" ? "text-terminal-warn" : line.tone === "ok" ? "text-terminal-ok" : "text-terminal-muted")} />
                      <span className="min-w-0 break-words">
                        <span className="text-terminal-muted">{TOOL_LABEL[line.tool]} </span>
                        {line.text}
                      </span>
                    </li>
                  );
                })}
                {cursor === 0 ? <li className="text-terminal-muted">Starting…</li> : null}
              </ol>
            </section>

            {done ? (
              <section className="animate-rise space-y-2">
                <h3 className="px-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Produced</h3>
                {session.artifacts.map((a) => (
                  <Link
                    key={a.id}
                    href={`/app/reports/${a.scanId}`}
                    className="group flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lift focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{a.kind === "report" ? <FileText className="size-4" /> : <Wrench className="size-4" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{a.title}</span>
                      <span className={cn("block truncate text-xs", TONE.info)}>{a.meta}</span>
                    </span>
                    <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </Link>
                ))}
              </section>
            ) : null}
          </>
        ) : (
          <p className="px-2 py-10 text-center text-sm text-muted-foreground">No runs yet. Paste a site address below to start the first one.</p>
        )}
      </div>

      <div className="shrink-0 border-t border-border p-3">
        <MissionComposer />
        <p className="mt-2 text-center text-[11px] text-muted-foreground">Runs here are simulated with sample data.</p>
      </div>
    </aside>
  );
}
