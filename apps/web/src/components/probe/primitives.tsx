'use client';

import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, FlaskConical, Sparkles, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { trackPointer } from "@/components/probe/fx";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SEVERITY_LABEL } from "@/lib/probe/constants";
import { copyTextReliable } from "@/lib/probe/clipboard";
import { scoreTone, type Tone } from "@/lib/probe/format";
import type { FindingKind, ScanStatus, Severity } from "@/lib/probe/types";
import { cn } from "@/lib/utils";

const SEV_BADGE: Record<Severity, string> = {
  critical: "border-sev-critical/25 bg-sev-critical/10 text-sev-critical",
  high: "border-sev-high/25 bg-sev-high/10 text-sev-high",
  medium: "border-sev-medium/30 bg-sev-medium/10 text-sev-medium",
  low: "border-sev-low/25 bg-sev-low/10 text-sev-low",
  info: "border-border bg-muted text-sev-info",
};
export const SEV_DOT: Record<Severity, string> = {
  critical: "bg-sev-critical",
  high: "bg-sev-high",
  medium: "bg-sev-medium",
  low: "bg-sev-low",
  info: "bg-sev-info",
};
export const TONE_TEXT: Record<Tone, string> = {
  good: "text-success",
  warn: "text-warning",
  bad: "text-destructive",
  none: "text-muted-foreground",
};
export const TONE_BG: Record<Tone, string> = {
  good: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive",
  none: "bg-muted-foreground/30",
};
const TONE_STROKE: Record<Tone, string> = {
  good: "stroke-success",
  warn: "stroke-warning",
  bad: "stroke-destructive",
  none: "stroke-muted-foreground/40",
};

const pill = "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap";

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <span className={cn(pill, SEV_BADGE[severity], className)}>
      <span className={cn("size-1.5 rounded-full", SEV_DOT[severity])} />
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

export function KindBadge({ kind }: { kind: FindingKind }) {
  return kind === "confirmed" ? (
    <span className={cn(pill, "border-border bg-background text-foreground")}>
      <ShieldCheck className="size-3 text-success" />
      Confirmed
    </span>
  ) : (
    <span className={cn(pill, "border-dashed border-primary/40 bg-primary/5 text-primary")}>
      <Sparkles className="size-3" />
      AI suggestion
    </span>
  );
}

const STATUS: Record<ScanStatus | "running", { label: string; dot: string }> = {
  completed: { label: "Completed", dot: "bg-success" },
  partial: { label: "Partially tested", dot: "bg-warning" },
  failed: { label: "Failed", dot: "bg-destructive" },
  running: { label: "Running", dot: "bg-primary animate-pulse" },
};
export function StatusBadge({ status }: { status: ScanStatus | "running" }) {
  const s = STATUS[status];
  return (
    <span className={cn(pill, "border-border bg-background text-foreground")}>
      <span className={cn("size-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

/** Numeric score, or an explicit "Not tested". Never renders a blank or a zero for untested. */
export function ScoreText({ score, className }: { score: number | null; className?: string }) {
  if (score === null) {
    return <span className={cn("text-xs font-medium text-muted-foreground", className)}>Not tested</span>;
  }
  return <span className={cn("tabular font-semibold", TONE_TEXT[scoreTone(score)], className)}>{score}</span>;
}

export function ScoreRing({ score, size = 132, stroke = 9 }: { score: number | null; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(score);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => setDrawn(true), []);
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={score === null ? "Quality score: not tested" : `Quality score ${score} out of 100`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={score === null ? "2 8" : c}
          strokeDashoffset={score === null ? 0 : drawn ? c * (1 - score / 100) : c}
          className={cn("transition-[stroke-dashoffset] duration-[1400ms] ease-out", TONE_STROKE[tone])}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {score === null ? (
          <span className={cn("font-medium text-muted-foreground", size < 72 ? "text-[11px]" : "text-sm")}>
            {size < 72 ? "—" : "Not tested"}
          </span>
        ) : (
          <>
            <span
              className="tabular font-semibold tracking-tight"
              style={{ fontSize: Math.max(11, Math.round(size * (size < 72 ? 0.32 : 0.3))), lineHeight: 1 }}
            >
              {score}
            </span>
            {size >= 72 && <span className="mt-1 text-[11px] text-muted-foreground">out of 100</span>}
          </>
        )}
      </div>
    </div>
  );
}

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return <span className="text-xs text-muted-foreground">One scan so far</span>;
  const w = 96;
  const h = 28;
  const min = Math.min(...values) - 4;
  const max = Math.max(...values) + 4;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / (max - min)) * h}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn("h-7 w-24 overflow-visible", className)} aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" className="stroke-primary" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn(pill, "cursor-help border-dashed border-border bg-muted/60 text-muted-foreground", className)} tabIndex={0}>
          <FlaskConical className="size-3" />
          Demo data
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        Everything shown here is sample data for the prototype. No real site has been scanned.
      </TooltipContent>
    </Tooltip>
  );
}

export function CopyButton({ value, label = "Copy", className, variant = "ghost" }: { value: string; label?: string; className?: string; variant?: "ghost" | "outline" | "default" }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const ok = await copyTextReliable(value);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } else {
      toast.error("Couldn't copy. Select the text and copy it manually.");
    }
  };
  return (
    <Button type="button" size="sm" variant={variant} onClick={copy} className={cn("h-7 gap-1.5 px-2 text-xs", className)} aria-label={label}>
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : label}
    </Button>
  );
}

export function CodeBlock({ code, label, className }: { code: string; label?: string; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-lg border border-border bg-terminal", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5">
        <span className="min-w-0 truncate font-mono text-[11px] text-terminal-muted">{label ?? "Code"}</span>
        <CopyButton value={code} className="text-terminal-muted hover:bg-white/10 hover:text-terminal-foreground" />
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed text-terminal-foreground">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <section onPointerMove={trackPointer} className={cn("spotlight min-w-0 rounded-xl border border-border bg-card shadow-soft transition-[border-color,box-shadow] duration-300 hover:border-primary/30 hover:shadow-lift", className)}>{children}</section>;
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-14 text-center">
      <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground [&_svg]:size-5">{icon}</div>
      <h3 className="mt-4 text-sm font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
