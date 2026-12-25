"use client";

import Link from "next/link";
import { ArrowRight, ArrowUp, Check, Download, FolderKanban, Globe, History, LayoutDashboard, Loader2, Plus, Settings, Sparkles, Terminal } from "lucide-react";

import { Reveal } from "@/components/probe/fx";
import { Magnetic, Parallax, ScrollTilt } from "@/components/probe/motion";
import { LogoMark } from "@/components/probe/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const RAIL = [
  { icon: LayoutDashboard, label: "Overview", active: true },
  { icon: FolderKanban, label: "Projects", active: false },
  { icon: History, label: "Scan History", active: false },
  { icon: Terminal, label: "CLI", active: false },
];
const PLAN = [
  { label: "Open every page", done: true },
  { label: "Record console and network", done: true },
  { label: "Measure speed", done: false },
  { label: "Write the report", done: false },
];

function FloatCard({ className, tone, title, meta }: { className?: string; tone: string; title: string; meta: string }) {
  return (
    <div className={cn("glass flex items-center gap-3 rounded-2xl border border-border px-4 py-3 shadow-lift", className)}>
      <span className={cn("size-2.5 shrink-0 rounded-full", tone)} />
      <span>
        <span className="block text-sm font-medium whitespace-nowrap">{title}</span>
        <span className="block text-xs whitespace-nowrap text-muted-foreground">{meta}</span>
      </span>
    </div>
  );
}

/** A picture of the desktop app that tilts into place, with cards drifting past at different speeds. */
export function DesktopShowcase() {
  return (
    <section className="relative overflow-hidden border-t border-border">
      <div className="pointer-events-none absolute inset-0 bg-dots mask-[radial-gradient(ellipse_60%_55%_at_50%_45%,black,transparent)]" aria-hidden="true" />
      <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary">
            <span className="h-px w-6 bg-brand" /> Desktop app
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.08]">
            An agent workspace, <span className="text-gradient">in its own window.</span>
          </h2>
          <p className="mt-4 text-base text-muted-foreground text-pretty sm:text-lg">
            Inspect localhost in our native Windows app, pick any local codebase for instant security &amp; bug review, or open any report in a tab.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Magnetic>
              <Button asChild size="lg" className="active:scale-95 gap-2">
                <a href="/api/download/windows">
                  <Download className="size-4" /> Download for Windows (.exe)
                </a>
              </Button>
            </Magnetic>
            <Button asChild size="lg" variant="outline" className="min-h-11">
              <Link href="/app">
                Open workspace <ArrowRight />
              </Link>
            </Button>
          </div>
        </Reveal>

        <div className="relative mt-16" aria-hidden="true">
          <div className="pointer-events-none absolute inset-x-10 top-10 bottom-0 rounded-[3rem] bg-brand opacity-20 blur-3xl" />
          <ScrollTilt>
            <div className="relative overflow-hidden rounded-2xl border border-border bg-background shadow-lift">
              <div className="flex h-9 items-center gap-3 border-b border-border bg-sidebar px-3">
                <span className="flex gap-1.5">
                  <span className="size-2.5 rounded-full bg-destructive/70" />
                  <span className="size-2.5 rounded-full bg-warning/70" />
                  <span className="size-2.5 rounded-full bg-success/70" />
                </span>
                <span className="mx-auto h-5 w-40 rounded-md border border-border bg-background sm:w-56" />
                <span className="h-5 w-14 rounded-md bg-brand" />
              </div>
              <div className="grid h-[19rem] grid-cols-[3rem_minmax(0,1fr)] sm:h-[26rem] sm:grid-cols-[11rem_minmax(0,1fr)] lg:grid-cols-[11rem_minmax(0,1fr)_15rem]">
                <div className="flex flex-col gap-1 border-r border-border bg-sidebar p-2">
                  <span className="mb-1 flex h-8 items-center justify-center gap-2 rounded-lg border border-border bg-background text-xs font-medium sm:justify-start sm:px-2.5">
                    <Plus className="size-3.5" /> <span className="hidden sm:inline">New scan</span>
                  </span>
                  {RAIL.map((r) => (
                    <span key={r.label} className={cn("flex h-8 items-center justify-center gap-2 rounded-lg text-xs sm:justify-start sm:px-2.5", r.active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground")}>
                      <r.icon className="size-3.5" /> <span className="hidden sm:inline">{r.label}</span>
                    </span>
                  ))}
                  <span className="mt-auto flex h-8 items-center justify-center gap-2 rounded-lg text-xs text-muted-foreground sm:justify-start sm:px-2.5">
                    <Settings className="size-3.5" /> <span className="hidden sm:inline">Settings</span>
                  </span>
                </div>
                <div className="relative flex flex-col items-center justify-center gap-5 overflow-hidden px-4">
                  <LogoMark className="size-9 animate-float" />
                  <p className="text-center text-lg font-medium tracking-tight sm:text-2xl">Good to see you. What&apos;s next?</p>
                  <div className="w-full max-w-md rounded-2xl p-px border-glow">
                    <div className="flex h-11 items-center gap-2 rounded-[calc(1rem-1px)] bg-card px-3">
                      <Globe className="size-4 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">https://your-app.com</span>
                      <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <ArrowUp className="size-3.5" />
                      </span>
                    </div>
                  </div>
                </div>
                <div className="hidden flex-col gap-3 border-l border-border bg-sidebar p-3 lg:flex">
                  <span className="flex items-center gap-2 text-xs font-semibold">
                    <span className="flex size-5 items-center justify-center rounded bg-brand text-primary-foreground">
                      <Sparkles className="size-3" />
                    </span>
                    Agent
                  </span>
                  <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                    {PLAN.map((p, i) => (
                      <span key={p.label} className={cn("flex items-center gap-2 text-xs", p.done ? "text-foreground" : "text-muted-foreground")}>
                        {p.done ? <Check className="size-3.5 text-success" /> : i === 2 ? <Loader2 className="size-3.5 animate-spin text-primary" /> : <span className="size-3.5 rounded-full border border-dashed border-muted-foreground/50" />}
                        {p.label}
                      </span>
                    ))}
                  </div>
                  <div className="flex-1 space-y-1.5 rounded-xl bg-terminal p-3 font-mono text-[10px] text-terminal-muted">
                    <p><span className="text-terminal-ok">Browser</span> opened /checkout</p>
                    <p><span className="text-terminal-bad">Console</span> TypeError on submit</p>
                    <p><span className="text-terminal-warn">Network</span> POST /api/cart 500</p>
                    <p className="animate-blink">▍</p>
                  </div>
                </div>
              </div>
            </div>
          </ScrollTilt>
          <Parallax distance={70} className="absolute -left-2 top-[18%] hidden md:block lg:-left-10">
            <FloatCard tone="bg-sev-critical" title="Checkout throws on submit" meta="Critical · seen on 2 devices" />
          </Parallax>
          <Parallax distance={120} className="absolute -right-2 top-[42%] hidden xl:block xl:-right-20">
            <FloatCard tone="bg-success" title="Fix ready to copy" meta="6 lines changed" />
          </Parallax>
          <Parallax distance={40} className="absolute bottom-[8%] left-[12%] hidden md:block">
            <FloatCard tone="bg-sev-medium" title="Not tested: signed-in pages" meta="Never counted as a pass" />
          </Parallax>
        </div>
      </div>
    </section>
  );
}
