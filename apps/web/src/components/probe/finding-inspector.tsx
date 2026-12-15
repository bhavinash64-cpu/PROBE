import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Lightbulb, Sparkles } from "lucide-react";

import { EvidenceBlock } from "@/components/probe/evidence";
import { CodeBlock, CopyButton, KindBadge, SeverityBadge } from "@/components/probe/primitives";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CATEGORY_LABEL } from "@/lib/probe/constants";
import { buildRecommendationText } from "@/lib/probe/export";
import type { Finding } from "@/lib/probe/types";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="mt-2.5 space-y-3 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

interface Props {
  finding: Finding | null;
  position: { index: number; total: number } | null;
  onClose: () => void;
  onStep: (delta: 1 | -1) => void;
}

export function FindingInspector({ finding, position, onClose, onStep }: Props) {
  return (
    <Sheet open={finding !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        {finding ? (
          <>
            <SheetHeader className="space-y-3 border-b border-border px-5 py-4 pr-12 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={finding.severity} />
                <KindBadge kind={finding.kind} />
                <span className="text-xs text-muted-foreground">{CATEGORY_LABEL[finding.category]} · {finding.confidence}% confidence</span>
              </div>
              <SheetTitle className="text-lg leading-snug">{finding.title}</SheetTitle>
              <SheetDescription>{finding.summary}</SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-7 overflow-y-auto px-5 py-5">
              {finding.kind === "suggestion" ? (
                <div className="flex gap-2.5 rounded-lg border border-dashed border-primary/40 bg-primary/5 p-3 text-sm">
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
                  <p><span className="font-medium">AI suggestion, not a confirmed defect.</span> Probe inferred this from what it saw but did not verify it. Check it before acting.</p>
                </div>
              ) : null}

              <Section title="What's happening">
                <p>{finding.explanation}</p>
                <div className="flex gap-2.5 rounded-lg bg-muted p-3">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <p><span className="font-medium">In plain terms:</span> {finding.plainLanguage}</p>
                </div>
              </Section>

              <Section title="Impact">
                <p>{finding.impact}</p>
              </Section>

              <Section title="Affected route">
                <div className="rounded-lg border border-border">
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-xs text-muted-foreground">Route</span>
                    <span className="min-w-0 truncate font-mono text-xs">{finding.route}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2">
                    <span className="text-xs text-muted-foreground">URL</span>
                    <a href={finding.affectedUrl} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1.5 font-mono text-xs hover:underline">
                      <span className="truncate">{finding.affectedUrl}</span>
                      <ExternalLink className="size-3 shrink-0" />
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2">
                    <span className="text-xs text-muted-foreground">Observed on</span>
                    <span className="text-xs capitalize">{finding.devices.join(", ")}</span>
                  </div>
                </div>
              </Section>

              <Section title="Technical evidence">
                {finding.evidence.map((e, i) => <EvidenceBlock key={i} evidence={e} />)}
              </Section>

              <Section title="Suggested fix">
                <p>{finding.recommendation}</p>
                {finding.fix ? <CodeBlock code={finding.fix.code} label={finding.fix.label} /> : null}
              </Section>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon" className="size-8" onClick={() => onStep(-1)} disabled={!position || position.index === 0} aria-label="Previous issue">
                  <ChevronLeft />
                </Button>
                <Button variant="outline" size="icon" className="size-8" onClick={() => onStep(1)} disabled={!position || position.index >= position.total - 1} aria-label="Next issue">
                  <ChevronRight />
                </Button>
                {position ? <span className="tabular ml-2 text-xs text-muted-foreground">{position.index + 1} of {position.total}</span> : null}
              </div>
              <CopyButton value={buildRecommendationText(finding)} label="Copy recommendation" variant="default" className="h-8 px-3" />
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
