'use client';

import React from 'react';
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  SWARM_AGENTS,
  type AgentFinding,
  type RunStatus,
  type SwarmAgentId,
} from './types';

interface SwarmGridProps {
  selectedAgentId: SwarmAgentId;
  agentLogs: Partial<Record<SwarmAgentId, string[]>>;
  agentFindings: Partial<Record<SwarmAgentId, AgentFinding[]>>;
  status: RunStatus;
  getAgentMetric: (id: SwarmAgentId) => string;
  getAgentStatusLabel: (id: SwarmAgentId) => 'active' | 'done' | 'issue' | 'standby';
  onSelectAgent: (id: SwarmAgentId) => void;
}

export function SwarmGrid({
  selectedAgentId,
  agentLogs,
  agentFindings,
  status,
  getAgentMetric,
  getAgentStatusLabel,
  onSelectAgent,
}: SwarmGridProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {SWARM_AGENTS.map((a) => {
        const isSelected = selectedAgentId === a.id;
        const st = getAgentStatusLabel(a.id);
        const logs = agentLogs[a.id] ?? [];
        const finds = agentFindings[a.id] ?? [];
        const lastLine =
          logs[logs.length - 1] ??
          (a.id === 'forms' && status === 'completed'
            ? '0 inline search inputs detected'
            : a.role);
        return (
          <button
            key={a.id}
            type="button"
            onClick={() => onSelectAgent(a.id)}
            className={cn(
              'cursor-pointer rounded-xl border bg-card p-4 text-left shadow-soft transition-all',
              isSelected ? 'ring-2 ring-offset-2 ring-offset-background' : 'border-border hover:bg-secondary/40'
            )}
            style={{
              borderTopWidth: 3,
              borderTopColor: a.color,
              ...(isSelected ? { borderColor: a.color, ['--tw-ring-color' as string]: a.color } : {}),
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-md"
                  style={{ backgroundColor: a.color, color: a.textOnColor }}
                >
                  <a.icon className="size-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{a.label}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{a.title}</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/60 px-2 py-0.5 font-mono text-[10px] capitalize">
                {st === 'active' ? (
                  <Loader2 className="size-2.5 animate-spin" style={{ color: a.color }} />
                ) : st === 'done' ? (
                  <Check className="size-2.5 text-success" />
                ) : st === 'issue' ? (
                  <AlertCircle className="size-2.5 text-destructive" />
                ) : (
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: a.color }} />
                )}
                {st}
              </span>
            </div>

            <p className="mt-2.5 truncate font-mono text-[11px] text-foreground/85">{lastLine}</p>

            <div className="mt-3 flex items-center justify-between border-t border-border pt-2 font-mono text-[10.5px] text-muted-foreground">
              <span>{getAgentMetric(a.id)}</span>
              <span style={{ color: finds.length > 0 ? '#F43F5E' : a.color }}>
                {finds.length > 0
                  ? `${finds.length} issue${finds.length === 1 ? '' : 's'}`
                  : `${logs.length} log${logs.length === 1 ? '' : 's'}`}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
