'use client';

import React, { useMemo, useState } from 'react';
import type { Issue } from '@probe/schemas';
import { Expand, Eye, EyeOff, Target } from 'lucide-react';

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export interface AnnotatedMarker {
  issue: Issue;
  box: {
    x: number;
    y: number;
    width: number;
    height: number;
    viewportWidth?: number;
    viewportHeight?: number;
  };
}

const DEFAULT_DIMS: Record<string, { w: number; h: number }> = {
  desktop: { w: 1440, h: 900 },
  tablet: { w: 768, h: 1024 },
  mobile: { w: 390, h: 844 },
};

function getStrokeColor(sev: Issue['severity']): { stroke: string; fill: string; badge: string } {
  if (sev === 'critical') {
    return { stroke: '#EF4444', fill: 'rgba(239, 68, 68, 0.14)', badge: 'bg-destructive text-white' };
  }
  if (sev === 'warning') {
    return { stroke: '#F59E0B', fill: 'rgba(245, 158, 11, 0.15)', badge: 'bg-warning text-black' };
  }
  return { stroke: '#4E5BFF', fill: 'rgba(78, 91, 255, 0.14)', badge: 'bg-primary text-primary-foreground' };
}

export function AnnotatedScreenshot({
  src,
  viewport = 'desktop',
  selectedIssue,
  allViewportIssues = [],
  onSelectIssue,
}: {
  src: string;
  viewport?: string;
  selectedIssue?: Issue | null;
  allViewportIssues?: Issue[];
  onSelectIssue?: (issueId: string) => void;
}) {
  const [showOverlay, setShowOverlay] = useState(true);
  const [zoomOpen, setZoomOpen] = useState(false);

  const markers = useMemo<AnnotatedMarker[]>(() => {
    const out: AnnotatedMarker[] = [];
    const seen = new Set<string>();
    const list = selectedIssue
      ? [selectedIssue, ...allViewportIssues.filter((i) => i.id !== selectedIssue.id)]
      : allViewportIssues;

    for (const iss of list) {
      const box = iss.evidence.find((e) => e.boundingBox)?.boundingBox;
      if (!box) continue;
      if (seen.has(iss.id)) continue;
      seen.add(iss.id);
      out.push({ issue: iss, box });
      if (out.length >= 8) break;
    }
    return out;
  }, [selectedIssue, allViewportIssues]);

  const dims = useMemo(() => {
    const firstBox = markers[0]?.box;
    const fallback = DEFAULT_DIMS[viewport] ?? DEFAULT_DIMS.desktop!;
    return {
      w: firstBox?.viewportWidth ?? fallback.w,
      h: firstBox?.viewportHeight ?? fallback.h,
    };
  }, [markers, viewport]);

  function renderCanvas(tall = false) {
    return (
      <div
        className={cn(
          'rounded-lg border border-border bg-secondary/40',
          !tall ? 'max-h-72 overflow-y-auto' : 'overflow-hidden'
        )}
      >
        <div className="relative w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={`${viewport} screenshot evidence`}
            className="block w-full h-auto select-none"
          />

          {showOverlay && markers.length > 0 && (
            <svg
              viewBox={`0 0 ${dims.w} ${dims.h}`}
              preserveAspectRatio="none"
              aria-label="Highlighted mistake annotations"
              className="pointer-events-none absolute inset-0 size-full"
            >
              {markers.map((m, idx) => {
                const isActive = selectedIssue ? m.issue.id === selectedIssue.id : idx === 0;
                const palette = getStrokeColor(m.issue.severity);
                const rawCx = m.box.x + m.box.width / 2;
                const rawCy = m.box.y + m.box.height / 2;
                const rx = Math.min(dims.w * 0.42, Math.max(24, m.box.width * 0.65));
                const ry = Math.min(dims.h * 0.25, Math.max(20, m.box.height * 0.8));
                const cx = Math.min(dims.w - rx - 6, Math.max(rx + 6, rawCx));
                const cy = Math.min(dims.h - ry - 6, Math.max(ry + 10, rawCy));
                const ringR = Math.max(rx, ry, 28);
                const badgeX = Math.min(dims.w - 22, Math.max(22, cx + rx * 0.55));
                const badgeY = Math.min(dims.h - 22, Math.max(20, cy - ry * 0.72));

                return (
                  <g key={m.issue.id} opacity={isActive ? 1 : 0.45}>
                    <ellipse
                      cx={cx}
                      cy={cy}
                      rx={rx + 8}
                      ry={ry + 8}
                      fill="none"
                      stroke={palette.stroke}
                      strokeWidth={isActive ? 3 : 1.5}
                      strokeDasharray="8 6"
                      opacity={isActive ? 0.6 : 0.35}
                    />
                    <rect
                      x={Math.max(2, m.box.x - 4)}
                      y={Math.max(2, m.box.y - 4)}
                      width={Math.max(16, m.box.width + 8)}
                      height={Math.max(16, m.box.height + 8)}
                      rx={6}
                      fill={palette.fill}
                      stroke={palette.stroke}
                      strokeWidth={isActive ? 2.5 : 1.5}
                    />
                    <ellipse
                      cx={cx}
                      cy={cy}
                      rx={rx}
                      ry={ry}
                      fill="none"
                      stroke={palette.stroke}
                      strokeWidth={isActive ? 4 : 2}
                    />
                    {ringR < 52 && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={ringR + 10}
                        fill="none"
                        stroke={palette.stroke}
                        strokeWidth={isActive ? 2.5 : 1.5}
                        opacity={0.7}
                      />
                    )}
                    <circle cx={badgeX} cy={badgeY} r={14} fill={palette.stroke} stroke="#FFFFFF" strokeWidth={2.5} />
                    <text
                      x={badgeX}
                      y={badgeY + 4}
                      textAnchor="middle"
                      fill={m.issue.severity === 'warning' ? '#0B0F17' : '#FFFFFF'}
                      fontSize="13"
                      fontWeight="700"
                      fontFamily="ui-monospace, monospace"
                    >
                      {idx + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}

          {showOverlay && onSelectIssue && markers.length > 0 && (
            <div className="pointer-events-none absolute inset-0">
              {markers.map((m, idx) => {
                const leftPct = Math.min(94, Math.max(4, ((m.box.x + m.box.width / 2) / dims.w) * 100));
                const topPct = Math.min(92, Math.max(6, ((m.box.y + m.box.height / 2) / dims.h) * 100));
                const isActive = selectedIssue?.id === m.issue.id;
                return (
                  <button
                    key={m.issue.id}
                    type="button"
                    onClick={() => onSelectIssue(m.issue.id)}
                    title={`#${idx + 1}: ${m.issue.title}`}
                    style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    className={cn(
                      'pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 size-7 cursor-pointer rounded-full border-2 border-transparent transition-transform hover:scale-125 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
                      isActive && 'ring-2 ring-white/80'
                    )}
                    aria-label={`Inspect circled mistake ${idx + 1}: ${m.issue.title}`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Screenshot Evidence ({viewport})
          </p>
          {markers.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-destructive">
              <Target className="size-3" /> {markers.length} mistake{markers.length > 1 ? 's' : ''} circled
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {markers.length > 0 && (
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 font-mono text-[10px] font-medium text-foreground hover:bg-secondary"
            >
              {showOverlay ? <Eye className="size-3 text-primary" /> : <EyeOff className="size-3" />}
              {showOverlay ? 'Highlight on' : 'Hidden'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            aria-label="Expand annotated screenshot"
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 font-mono text-[10px] font-medium text-foreground hover:bg-secondary"
          >
            <Expand className="size-3" /> Zoom
          </button>
        </div>
      </div>

      {renderCanvas(false)}

      {markers.length > 0 && showOverlay && (
        <div className="flex flex-wrap gap-1.5">
          {markers.map((m, idx) => {
            const active = selectedIssue?.id === m.issue.id;
            const pal = getStrokeColor(m.issue.severity);
            return (
              <button
                key={m.issue.id}
                type="button"
                onClick={() => onSelectIssue?.(m.issue.id)}
                className={cn(
                  'inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] transition-colors',
                  active
                    ? 'border-primary bg-primary/10 font-semibold text-foreground'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                )}
              >
                <span className={cn('inline-flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-[9.5px] font-bold', pal.badge)}>
                  {idx + 1}
                </span>
                <span className="truncate max-w-[200px]">{m.issue.title}</span>
              </button>
            );
          })}
        </div>
      )}

      <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto bg-card p-5">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
              <span>Annotated Evidence ({viewport})</span>
              {selectedIssue && (
                <span className="font-normal text-muted-foreground truncate">
                  — {selectedIssue.title}
                </span>
              )}
            </DialogTitle>
          </DialogHeader>
          {renderCanvas(true)}
        </DialogContent>
      </Dialog>
    </div>
  );
}
