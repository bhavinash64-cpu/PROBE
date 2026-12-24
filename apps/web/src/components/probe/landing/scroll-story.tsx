import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { ArrowRight, FileSearch, Globe, ScanSearch } from "lucide-react";

import { ScoreRing } from "@/components/probe/primitives";
import { cn } from "@/lib/utils";

const STEPS = [
  { icon: Globe, title: "Enter a URL", body: "Paste the address of a deployed site or preview. No SDK, no code changes." },
  { icon: ScanSearch, title: "Probe inspects it", body: "A real browser explores your pages, recording console output, network traffic, screenshots and timings." },
  { icon: FileSearch, title: "Read the report", body: "Findings are ranked by severity with evidence attached, and anything not tested is labelled that way." },
];

const PINS = [
  { x: 22, y: 30, tone: "bg-sev-critical" },
  { x: 68, y: 46, tone: "bg-sev-high" },
  { x: 40, y: 74, tone: "bg-sev-medium" },
];

const FINDINGS = [
  { tone: "bg-sev-critical", title: "Checkout throws on submit", meta: "Console · 100% confident" },
  { tone: "bg-sev-high", title: "Hero image delays first paint", meta: "Speed · 4.8s to draw" },
  { tone: "bg-sev-medium", title: "Menu overflows on phones", meta: "Layout · 390px wide" },
];

function Frame({ children, address }: { children: ReactNode; address: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-lift">
      <div className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="size-2.5 rounded-full bg-destructive/70" />
          <span className="size-2.5 rounded-full bg-warning/70" />
          <span className="size-2.5 rounded-full bg-success/70" />
        </span>
        <span className="mx-auto w-2/3 truncate rounded-md bg-background px-3 py-1 text-center font-mono text-[11px] text-muted-foreground">{address}</span>
      </div>
      <div className="relative h-64 sm:h-80">{children}</div>
    </div>
  );
}

function Visual({ step }: { step: number }) {
  if (step === 0) {
    return (
      <Frame address="probe.app/new">
        <div className="flex h-full flex-col items-center justify-center gap-5 px-6">
          <p className="text-sm text-muted-foreground">What should Probe check?</p>
          <div className="flex w-full max-w-sm items-center gap-2 rounded-xl border border-primary bg-background p-1.5 shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_18%,transparent)]">
            <Globe className="ml-2 size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-mono text-sm">
              {"https://your-app.com".split("").map((ch, i) => (
                <motion.span key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 + i * 0.045, duration: 0.01 }}>
                  {ch}
                </motion.span>
              ))}
              <span className="ml-0.5 inline-block h-4 w-px translate-y-0.5 animate-blink bg-foreground" />
            </span>
            <motion.span initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 1.2, type: "spring", stiffness: 300, damping: 16 }} className="flex h-8 items-center gap-1 rounded-lg bg-brand px-3 text-xs font-medium text-primary-foreground">
              Scan <ArrowRight className="size-3" />
            </motion.span>
          </div>
        </div>
      </Frame>
    );
  }
  if (step === 1) {
    return (
      <Frame address="your-app.com">
        <div className="absolute inset-0 space-y-3 p-5">
          <div className="h-4 w-1/3 rounded bg-muted" />
          <div className="h-20 rounded-lg bg-muted/70" />
          <div className="grid grid-cols-3 gap-3">
            <div className="h-16 rounded-lg bg-muted/70" />
            <div className="h-16 rounded-lg bg-muted/70" />
            <div className="h-16 rounded-lg bg-muted/70" />
          </div>
          <div className="h-3 w-2/3 rounded bg-muted" />
          <div className="h-3 w-1/2 rounded bg-muted" />
        </div>
        <span className="absolute inset-x-0 h-16 animate-beam bg-linear-to-b from-transparent via-primary/25 to-transparent" aria-hidden="true">
          <span className="absolute inset-x-0 bottom-1/2 h-px bg-primary shadow-[0_0_12px_var(--primary)]" />
        </span>
        {PINS.map((pin, i) => (
          <motion.span
            key={i}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.5 + i * 0.45, type: "spring", stiffness: 320, damping: 14 }}
            className={cn("absolute flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[10px] font-semibold text-primary-foreground ring-4 ring-background", pin.tone)}
            style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
          >
            {i + 1}
          </motion.span>
        ))}
      </Frame>
    );
  }
  return (
    <Frame address="probe.app/report">
      <div className="grid h-full grid-cols-[auto_minmax(0,1fr)] items-center gap-5 p-5">
        <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 18 }}>
          <ScoreRing score={72} size={104} stroke={8} />
        </motion.div>
        <ul className="min-w-0 space-y-2">
          {FINDINGS.map((f, i) => (
            <motion.li key={f.title} initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.2 + i * 0.14, type: "spring", stiffness: 240, damping: 22 }} className="flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2">
              <span className={cn("size-2 shrink-0 rounded-full", f.tone)} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{f.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{f.meta}</span>
              </span>
            </motion.li>
          ))}
        </ul>
      </div>
    </Frame>
  );
}

/** Pinned section: scrolling walks through the three steps while the picture changes. */
export function ScrollStory() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [step, setStep] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const bar = useSpring(scrollYProgress, { stiffness: 140, damping: 26 });
  useMotionValueEvent(scrollYProgress, "change", (v) => setStep(Math.min(STEPS.length - 1, Math.floor(v * STEPS.length))));

  const jump = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + ((i + 0.5) / STEPS.length) * (el.offsetHeight - window.innerHeight), behavior: "smooth" });
  };

  return (
    <div ref={ref} className="relative h-[280vh] overflow-x-clip">
      <div className="sticky top-0 flex h-dvh items-center">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-4 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
          <div>
            <p className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-primary">
              <span className="h-px w-6 bg-brand" /> How it works
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.08]">From URL to fix list in three steps.</h2>
            <ol className="relative mt-6 space-y-1 sm:mt-10">
              <span className="absolute bottom-3 left-[1.1875rem] top-3 w-px bg-border" aria-hidden="true" />
              <motion.span className="absolute bottom-3 left-[1.1875rem] top-3 w-px origin-top bg-brand" style={{ scaleY: bar }} aria-hidden="true" />
              {STEPS.map((s, i) => {
                const active = i === step;
                return (
                  <li key={s.title}>
                    <button type="button" onClick={() => jump(i)} aria-current={active ? "step" : undefined} className="group relative flex w-full cursor-pointer items-start gap-4 rounded-xl p-2 text-left focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring">
                      {active ? <motion.span layoutId="story-active" className="absolute inset-0 rounded-xl border border-border bg-card shadow-soft" transition={{ type: "spring", stiffness: 300, damping: 30 }} /> : null}
                      <span className={cn("relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold transition-colors duration-300", i <= step ? "border-transparent bg-brand text-primary-foreground" : "border-border bg-background text-muted-foreground")}>{i + 1}</span>
                      <span className="relative z-10 min-w-0">
                        <span className={cn("block text-base font-semibold transition-colors", active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground")}>{s.title}</span>
                        <span className={cn("grid transition-[grid-template-rows,opacity] duration-500", active ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                          <span className="overflow-hidden text-sm text-muted-foreground">
                            <span className="block pt-1">{s.body}</span>
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="relative" aria-hidden="true">
            <div className="pointer-events-none absolute -inset-6 rounded-[2rem] bg-brand opacity-20 blur-3xl" />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={step} initial={{ opacity: 0, y: 24, scale: 0.97, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, y: -24, scale: 0.97, filter: "blur(8px)" }} transition={{ duration: 0.35, ease: [0.2, 0.7, 0.2, 1] }} className="relative">
                <Visual step={step} />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
