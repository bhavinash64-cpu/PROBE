'use client';

import React from 'react';
import { ClipboardCopy, TerminalSquare } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  SWARM_AGENTS,
  type AgentFinding,
  type AgentMeta,
  type RunStatus,
  type SwarmAgentId,
  type SwarmCursorPoint,
  type WarRoomMessage,
} from './types';

interface SwarmInspectorProps {
  selectedMeta: AgentMeta;
  selectedCursor?: SwarmCursorPoint;
  selectedFindings: AgentFinding[];
  selectedLogs: string[];
  allFindingsCount: number;
  filteredWarRoom: WarRoomMessage[];
  warRoomFilter: 'all' | 'issues';
  status: RunStatus;
  agentStatusLabel: 'active' | 'done' | 'issue' | 'standby';
  agentMetric: string;
  onSetWarRoomFilter: (next: 'all' | 'issues') => void;
  onSelectAgent: (id: SwarmAgentId) => void;
  onCopySummary: () => void;
}

export function SwarmInspector({
  selectedMeta,
  selectedCursor,
  selectedFindings,
  selectedLogs,
  allFindingsCount,
  filteredWarRoom,
  warRoomFilter,
  status,
  agentStatusLabel,
  agentMetric,
  onSetWarRoomFilter,
  onSelectAgent,
  onCopySummary,
}: SwarmInspectorProps) {
  return (
    <aside
      className="flex h-full flex-col overflow-hidden bg-card"
      style={{ borderTopWidth: 4, borderTopColor: selectedMeta.color }}
    >
      <div className="border-b border-border p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: selectedMeta.color, color: selectedMeta.textOnColor }}
            >
              <selectedMeta.icon className="size-4" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-foreground">
                {selectedMeta.label} · {selectedMeta.title}
              </h3>
              <p className="truncate text-[11px] text-muted-foreground">
                {selectedCursor
                  ? `Cursor at (${selectedCursor.x}, ${selectedCursor.y})`
                  : 'Waiting for target coordinates'}
              </p>
            </div>
          </div>
          <span
            className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase"
            style={{ backgroundColor: `${selectedMeta.color}20`, color: selectedMeta.color }}
          >
            {agentStatusLabel}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{selectedMeta.role}</p>
        <div className="flex items-center justify-between rounded-md border border-border bg-secondary/50 px-3 py-1.5 font-mono text-[11px]">
          <span className="text-muted-foreground">Agent metrics</span>
          <span className="font-semibold text-foreground">{agentMetric}</span>
        </div>
      </div>

      {/* Agent-Specific Findings */}
      <div className="border-b border-border p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {selectedMeta.label} Findings ({selectedFindings.length})
          </p>
          {allFindingsCount > 0 && (
            <button
              type="button"
              onClick={onCopySummary}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-border bg-secondary px-2 py-0.5 font-mono text-[10px] font-medium text-foreground hover:bg-secondary/80 transition-colors"
            >
              <ClipboardCopy className="size-3 text-primary" /> Copy Summary
            </button>
          )}
        </div>
        {selectedFindings.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No issues flagged by {selectedMeta.label} yet.
          </p>
        ) : (
          <ul className="max-h-36 space-y-1.5 overflow-y-auto">
            {selectedFindings.map((f) => (
              <li
                key={`${f.timestamp}-${f.message}`}
                className={cn(
                  'rounded-md border px-2.5 py-1.5 text-[11px] space-y-0.5',
                  f.severity === 'critical'
                    ? 'border-destructive/30 bg-destructive/10 text-destructive'
                    : f.severity === 'warning'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-border bg-secondary/60 text-foreground'
                )}
              >
                <div>
                  <span className="mr-1.5 font-mono text-[9.5px] font-bold uppercase">{f.severity}</span>
                  {f.message}
                </div>
                {f.detail && (
                  <p className="font-mono text-[10px] opacity-80 break-words line-clamp-2">
                    {f.detail}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Agent-Specific Real Activity Log */}
      <div className="border-b border-border p-4 space-y-2">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <TerminalSquare className="size-3.5" /> {selectedMeta.label} Trace
          </p>
          <span className="font-mono text-[10.5px] text-muted-foreground">
            {selectedLogs.length} events
          </span>
        </div>
        {selectedLogs.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {selectedMeta.id === 'forms' && status === 'completed'
              ? '0 inline search/filter inputs detected on crawled pages.'
              : `Waiting for ${selectedMeta.label} to inspect this page...`}
          </p>
        ) : (
          <ul className="max-h-36 space-y-1.5 overflow-y-auto font-mono text-[11px]">
            {selectedLogs.map((line, i) => (
              <li key={`${selectedMeta.id}-${i}-${line.slice(0, 16)}`} className="flex items-start gap-2 text-foreground/90">
                <span
                  className="mt-1.5 size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: selectedMeta.color }}
                />
                <span className="break-words">{line}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Live War Room Ticker (All 6 bots chatting in color!) */}
      <div className="flex-1 p-4 space-y-2 overflow-hidden flex flex-col">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            War Room Feed
          </p>
          <div className="inline-flex rounded border border-border bg-secondary p-0.5 font-mono text-[10px]">
            <button
              type="button"
              onClick={() => onSetWarRoomFilter('all')}
              className={cn(
                'cursor-pointer rounded px-1.5 py-0.5 transition-colors',
                warRoomFilter === 'all' ? 'bg-card text-foreground font-semibold' : 'text-muted-foreground'
              )}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => onSetWarRoomFilter('issues')}
              className={cn(
                'cursor-pointer rounded px-1.5 py-0.5 transition-colors',
                warRoomFilter === 'issues' ? 'bg-card text-destructive font-semibold' : 'text-muted-foreground'
              )}
            >
              Issues
            </button>
          </div>
        </div>
        {filteredWarRoom.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {warRoomFilter === 'issues' ? 'No issues reported yet.' : 'Waiting for bots to report in...'}
          </p>
        ) : (
          <ul className="flex-1 max-h-40 space-y-1.5 overflow-y-auto text-[11px]">
            {filteredWarRoom.slice(0, 12).map((msg) => {
              const meta = SWARM_AGENTS.find((a) => a.id === msg.agentId);
              return (
                <li key={msg.id}>
                  <button
                    type="button"
                    onClick={() => onSelectAgent(msg.agentId)}
                    className="flex w-full cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-left hover:bg-secondary/60 transition-colors"
                  >
                    <span
                      className="shrink-0 rounded px-1 py-0.5 font-mono text-[9.5px] font-bold"
                      style={{
                        backgroundColor: meta?.color ?? '#4E5BFF',
                        color: meta?.textOnColor ?? '#FFFFFF',
                      }}
                    >
                      {meta?.label ?? msg.agentId}
                    </span>
                    <span className="flex-1 truncate text-foreground/90">{msg.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
