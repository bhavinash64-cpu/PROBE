import { Camera } from "lucide-react";

import { CodeBlock } from "@/components/probe/primitives";
import type { Evidence } from "@/lib/probe/types";
import { cn } from "@/lib/utils";

function Schematic({ evidence }: { evidence: Extract<Evidence, { type: "screenshot" }> }) {
  const mobile = evidence.viewport === "mobile";
  return (
    <figure className="overflow-hidden rounded-lg border border-border">
      <div className="flex justify-center bg-muted/60 bg-dots p-5">
        <div className={cn("overflow-hidden rounded-md border border-border bg-background shadow-soft", mobile ? "w-40" : "w-full max-w-sm")}>
          <div className="flex h-5 items-center gap-1 border-b border-border px-2">
            <span className="size-1.5 rounded-full bg-border" />
            <span className="size-1.5 rounded-full bg-border" />
            <span className="size-1.5 rounded-full bg-border" />
          </div>
          <div className={cn("relative space-y-2 p-3", mobile ? "h-48" : "h-36")}>
            {evidence.issue === "crash" ? (
              <div className="flex h-full items-center justify-center text-[10px] text-muted-foreground">Blank page · nothing rendered</div>
            ) : evidence.issue === "overflow" ? (
              <>
                <div className="h-2 w-2/3 rounded bg-muted" />
                <div className="h-2 w-1/2 rounded bg-muted" />
                <div className="absolute left-3 top-14 h-20 w-[150%] rounded border border-dashed border-sev-high bg-sev-high/10 p-1.5">
                  <div className="grid grid-cols-4 gap-1">
                    {Array.from({ length: 12 }, (_, i) => <span key={i} className="h-2 rounded-sm bg-sev-high/25" />)}
                  </div>
                </div>
                <span className="absolute bottom-2 right-2 rounded bg-sev-high px-1 text-[9px] font-medium text-background">+250 px</span>
              </>
            ) : evidence.issue === "contrast" ? (
              <>
                <div className="h-2 w-1/2 rounded bg-muted" />
                <div className="h-2 w-3/4 rounded bg-muted" />
                <div className="mt-4 inline-flex rounded-md px-3 py-1.5 text-[11px] font-medium ring-2 ring-sev-medium ring-offset-2 ring-offset-background" style={{ backgroundColor: "#5AA9F0", color: "#FFFFFF" }}>
                  Add to cart
                </div>
                <p className="text-[10px] text-sev-medium">3.1 : 1</p>
              </>
            ) : (
              <div className="h-full rounded bg-muted" />
            )}
          </div>
        </div>
      </div>
      <figcaption className="flex items-center gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        <Camera className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{evidence.caption} · {mobile ? "390 px" : "1440 px"}</span>
        <span className="ml-auto shrink-0 rounded border border-dashed border-border px-1.5 py-0.5 text-[10px]">Illustration, not a real capture</span>
      </figcaption>
    </figure>
  );
}

export function EvidenceBlock({ evidence }: { evidence: Evidence }) {
  switch (evidence.type) {
    case "console":
      return (
        <div className="overflow-hidden rounded-lg border border-border bg-terminal">
          <div className="border-b border-white/10 px-3 py-1.5 font-mono text-[11px] text-terminal-muted">Browser console · {evidence.level}</div>
          <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed">
            {evidence.lines.map((line, i) => (
              <div key={i} className={i === 0 ? (evidence.level === "error" ? "text-terminal-bad" : "text-terminal-warn") : "text-terminal-muted"}>
                {line}
              </div>
            ))}
          </pre>
        </div>
      );
    case "network": {
      const failed = evidence.status >= 400;
      return (
        <div className="rounded-lg border border-border">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 font-mono text-xs">
            <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-medium">{evidence.method}</span>
            <span className="truncate" title={evidence.url}>{evidence.url}</span>
            <span className={cn("rounded px-1.5 py-0.5 font-medium", failed ? "bg-sev-critical/10 text-sev-critical" : "bg-success/10 text-success")}>{evidence.status}</span>
          </div>
          <dl className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border px-3 py-2 text-xs text-muted-foreground">
            <div className="flex gap-1.5"><dt>Time</dt><dd className="tabular font-medium text-foreground">{evidence.durationMs.toLocaleString("en-US")} ms</dd></div>
            {evidence.size ? <div className="flex gap-1.5"><dt>Size</dt><dd className="tabular font-medium text-foreground">{evidence.size}</dd></div> : null}
          </dl>
          {evidence.note ? <p className="border-t border-border px-3 py-2 font-mono text-xs break-words text-muted-foreground">{evidence.note}</p> : null}
        </div>
      );
    }
    case "metric":
      return (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 rounded-lg border border-border px-3 py-2.5 text-sm">
          <span className="min-w-0 truncate text-muted-foreground">{evidence.name}</span>
          <span className="tabular font-semibold text-sev-critical">{evidence.value}</span>
          <span className="tabular text-xs text-muted-foreground">target {evidence.target}</span>
        </div>
      );
    case "code":
      return <CodeBlock code={evidence.code} label={evidence.label} />;
    case "screenshot":
      return <Schematic evidence={evidence} />;
  }
}
