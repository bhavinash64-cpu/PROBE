import { useState, type ReactNode } from "react";
import { Check, Eye, Gauge, MousePointerClick, ShieldCheck, Wand2, X, Zap } from "lucide-react";

import { Reveal, Spotlight, useInView } from "@/components/probe/fx";
import { CopyButton } from "@/components/probe/primitives";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

function Card({ icon, title, body, children, className, delay = 0 }: { icon: ReactNode; title: string; body: string; children: ReactNode; className?: string; delay?: number }) {
  return (
    <Reveal delay={delay} className={cn("min-w-0", className)}>
      <Spotlight className="group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lift">
        <div className="p-6 pb-4">
          <span className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-primary transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 [&_svg]:size-4">{icon}</span>
          <h3 className="mt-4 text-base font-semibold">{title}</h3>
          <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
        </div>
        <div className="mt-auto px-6 pb-6">{children}</div>
      </Spotlight>
    </Reveal>
  );
}

const toggle = (on: boolean) =>
  cn(
    "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
    on ? "bg-background text-foreground shadow-soft" : "text-muted-foreground hover:text-foreground",
  );

function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-muted p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={toggle(value === o)}>
          {o}
        </button>
      ))}
    </div>
  );
}

const VITALS = {
  Desktop: [
    { name: "LCP", value: "1.9 s", pct: 38, tone: "bg-success" },
    { name: "CLS", value: "0.04", pct: 16, tone: "bg-success" },
    { name: "INP", value: "140 ms", pct: 28, tone: "bg-success" },
  ],
  Mobile: [
    { name: "LCP", value: "4.8 s", pct: 96, tone: "bg-destructive" },
    { name: "CLS", value: "0.19", pct: 76, tone: "bg-warning" },
    { name: "INP", value: "310 ms", pct: 62, tone: "bg-warning" },
  ],
} as const;

function VitalsDemo() {
  const [device, setDevice] = useState<"Desktop" | "Mobile">("Mobile");
  return (
    <div>
      <Segmented label="Device" options={["Desktop", "Mobile"] as const} value={device} onChange={setDevice} />
      <ul className="mt-4 space-y-3">
        {VITALS[device].map((v) => (
          <li key={v.name} className="grid grid-cols-[2.5rem_minmax(0,1fr)_3.5rem] items-center gap-3 text-xs">
            <span className="font-mono text-muted-foreground">{v.name}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-muted">
              <span className={cn("block h-full rounded-full transition-[width,background-color] duration-700 ease-out", v.tone)} style={{ width: `${v.pct}%` }} />
            </span>
            <span className="tabular text-right font-medium">{v.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function contrastOnWhite(level: number): number {
  const c = level / 255;
  const lum = c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 1.05 / (lum + 0.05);
}

function ContrastDemo() {
  const [level, setLevel] = useState(170);
  const ratio = contrastOnWhite(level);
  const pass = ratio >= 4.5;
  return (
    <div>
      {/* The swatch simulates a customer's page, so its colours are literal on purpose. */}
      <div className="rounded-lg border border-border px-4 py-3" style={{ backgroundColor: "#ffffff" }}>
        <p className="text-sm font-medium" style={{ color: `rgb(${level},${level},${level})` }}>Free shipping on orders over $50</p>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Slider aria-label="Text lightness" min={0} max={230} step={1} value={[level]} onValueChange={(v) => setLevel(v[0] ?? level)} className="flex-1" />
        <span className={cn("tabular inline-flex w-24 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors", pass ? "border-success/30 bg-success/10 text-success" : "border-destructive/30 bg-destructive/10 text-destructive")}>
          {pass ? <Check className="size-3" /> : <X className="size-3" />}
          {ratio.toFixed(1)} : 1
        </span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Drag to fade the text. Below 4.5 : 1 it fails for body copy.</p>
    </div>
  );
}

function OverflowDemo() {
  const [width, setWidth] = useState(300);
  const overflow = width < 344;
  return (
    <div>
      <div className="@container flex h-28 items-center justify-center rounded-lg bg-muted/60 bg-dots">
        <div className={cn("relative h-24 overflow-hidden rounded-lg border-2 bg-background transition-[border-color] duration-200", overflow ? "border-destructive" : "border-border")} style={{ width: `${(width / 520) * 100}%` }}>
          <div className="flex h-full w-max items-center gap-[1.5cqw] px-[1.5cqw]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex h-16 w-[20cqw] flex-col gap-1.5 rounded-md border border-border bg-card p-1.5">
                <span className="flex-1 rounded bg-muted" />
                <span className="h-1 w-2/3 rounded-full bg-muted-foreground/30" />
              </div>
            ))}
          </div>
          {overflow ? <span className="absolute inset-y-0 right-0 w-5 bg-linear-to-l from-destructive/50 to-transparent" /> : null}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Slider aria-label="Viewport width" min={200} max={520} step={1} value={[width]} onValueChange={(v) => setWidth(v[0] ?? width)} className="flex-1" />
        <span className={cn("tabular w-32 shrink-0 whitespace-nowrap rounded-md border px-2 py-1 text-center text-xs font-medium transition-colors", overflow ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-success/30 bg-success/10 text-success")}>
          {overflow ? "Overflows" : "Fits"} · {Math.round(width * 1.25)}px
        </span>
      </div>
    </div>
  );
}

const LOG = [
  { t: "bad", text: "TypeError: Cannot read properties of undefined (reading 'map')" },
  { t: "muted", text: "    at OrderSummary (OrderSummary.tsx:42)" },
  { t: "warn", text: "GET /api/cart 500 · 1.2 s" },
  { t: "ok", text: "GET /api/products 200 · 86 ms" },
  { t: "warn", text: "Image /hero.png is 2.4 MB" },
  { t: "ok", text: "GET /checkout 200 · 530 ms" },
  { t: "bad", text: "404 /assets/logo@2x.png" },
  { t: "muted", text: "Navigated to /products" },
] as const;
const LOG_TONE = { bad: "text-terminal-bad", warn: "text-terminal-warn", ok: "text-terminal-ok", muted: "text-terminal-muted" } as const;

function LogDemo() {
  const [paused, setPaused] = useState(false);
  const rows = (hidden: boolean) => (
    <div aria-hidden={hidden}>
      {LOG.map((l, i) => (
        <p key={i} className={cn("truncate py-0.5", LOG_TONE[l.t])}>{l.text}</p>
      ))}
    </div>
  );
  return (
    <div className="relative h-32 overflow-hidden rounded-lg bg-terminal px-3 py-2 font-mono text-[11px] mask-[linear-gradient(to_bottom,transparent,black_18%,black_82%,transparent)]">
      <div className={cn("animate-log", paused && "[animation-play-state:paused]")}>
        {rows(false)}
        {rows(true)}
      </div>
      <button type="button" onClick={() => setPaused((p) => !p)} className="absolute bottom-5 right-2 cursor-pointer rounded border border-terminal-muted/40 bg-terminal px-1.5 py-0.5 text-[10px] text-terminal-muted hover:text-terminal-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring">
        {paused ? "Resume log" : "Pause log"}
      </button>
    </div>
  );
}

const HEADERS = [
  { name: "Strict-Transport-Security", ok: true },
  { name: "X-Content-Type-Options", ok: true },
  { name: "Content-Security-Policy", ok: false },
  { name: "Referrer-Policy", ok: true },
  { name: "Secret key in main.js", ok: false },
];

function HeadersDemo() {
  const [ref, inView] = useInView<HTMLUListElement>();
  return (
    <ul ref={ref} className="space-y-1.5">
      {HEADERS.map((h, i) => (
        <li key={h.name} className={cn("flex items-center justify-between gap-3 rounded-md border border-border px-2.5 py-1.5 font-mono text-[11px] transition-all duration-500", inView ? "translate-x-0 opacity-100" : "-translate-x-3 opacity-0")} style={{ transitionDelay: `${i * 110}ms` }}>
          <span className="truncate">{h.name}</span>
          <span className={cn("flex shrink-0 items-center gap-1 font-sans font-medium", h.ok ? "text-success" : "text-destructive")}>
            {h.ok ? <Check className="size-3" /> : <X className="size-3" />}
            {h.ok ? "Present" : h.name.startsWith("Secret") ? "Exposed" : "Missing"}
          </span>
        </li>
      ))}
    </ul>
  );
}

const BEFORE = `{order.items.map((item) => (
  <Row key={item.id} item={item} />
))}`;
const AFTER = `{(order?.items ?? []).map((item) => (
  <Row key={item.id} item={item} />
))}`;

function FixDemo() {
  const [view, setView] = useState<"Before" | "After">("Before");
  const code = view === "Before" ? BEFORE : AFTER;
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <Segmented label="Code version" options={["Before", "After"] as const} value={view} onChange={setView} />
        <CopyButton value={AFTER} label="Copy fix" />
      </div>
      <pre key={view} className={cn("mt-3 animate-rise overflow-x-auto rounded-lg border-l-2 bg-terminal p-3 font-mono text-[11.5px] leading-relaxed text-terminal-foreground", view === "Before" ? "border-terminal-bad" : "border-terminal-ok")}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function AltDemo() {
  const [fixed, setFixed] = useState(false);
  return (
    <div>
      <div className="flex items-center gap-3 rounded-lg border border-border p-2.5">
        <span className="size-12 shrink-0 rounded-md bg-linear-to-br from-primary/40 to-aurora-2/40" />
        <code className="min-w-0 flex-1 truncate font-mono text-[11px]">
          {"<img src=\"shoe.jpg\""}
          <span className={cn("transition-colors", fixed ? "text-success" : "text-destructive")}>{fixed ? " alt=\"Red running shoe\"" : " alt=\"\""}</span>
          {" />"}
        </code>
      </div>
      <button type="button" onClick={() => setFixed((f) => !f)} className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring">
        <Wand2 className="size-3" /> {fixed ? "Undo fix" : "Apply suggested fix"}
      </button>
    </div>
  );
}

/** Feature grid where every card is a small working example. */
export function FeatureBento() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      <Card icon={<Zap />} title="Reliability" body="Uncaught errors, failed requests and broken links, captured with the stack trace and the request behind them.">
        <LogDemo />
      </Card>
      <Card delay={80} icon={<Gauge />} title="Performance" body="Core Web Vitals measured per page and per device. Switch device to see how far apart they can be.">
        <VitalsDemo />
      </Card>
      <Card delay={160} icon={<MousePointerClick />} title="UI/UX" body="Overflow and clipped content, checked at desktop and phone sizes. Shrink the screen until it breaks.">
        <OverflowDemo />
      </Card>
      <Card icon={<Eye />} title="Contrast" body="Text that people can't read is flagged with its measured ratio, not a guess.">
        <ContrastDemo />
      </Card>
      <Card delay={80} icon={<ShieldCheck />} title="Security" body="Secrets shipped to the browser and missing headers, observed from the outside.">
        <HeadersDemo />
      </Card>
      <Card delay={160} icon={<Wand2 />} title="Fixes, not just flags" body="Each finding carries a recommendation you can copy straight into your editor.">
        <FixDemo />
      </Card>
      <Card className="md:col-span-2 lg:col-span-3" icon={<Eye />} title="SEO & accessibility" body="Missing alt text, titles and structure that hold back search and assistive technology.">
        <AltDemo />
      </Card>
    </div>
  );
}
