import {
  Compass,
  Eye,
  FileWarning,
  FormInput,
  LayoutTemplate,
  MousePointerClick,
} from 'lucide-react';

export type SwarmAgentId = 'explorer' | 'clicker' | 'forms' | 'layout' | 'network' | 'a11y';

export interface SwarmCursorPoint {
  agentId: SwarmAgentId;
  label: string;
  color: string;
  x: number;
  y: number;
  action: string;
  clicking?: boolean;
  alert?: boolean;
}

export interface AgentFinding {
  agentId: SwarmAgentId;
  severity: 'critical' | 'warning' | 'polish';
  message: string;
  detail?: string;
  x?: number;
  y?: number;
  timestamp: string;
}

export interface LiveCounts {
  pagesVisited: number;
  actionsRun: number;
  consoleErrors: number;
  networkFailures: number;
  deadControls: number;
}

export interface ReplayFrame {
  frameBase64: string;
  cursors: SwarmCursorPoint[];
  viewport: 'desktop' | 'tablet' | 'mobile';
  percent: number;
  message: string;
  agentId: SwarmAgentId | null;
  currentUrl: string;
  severity?: 'critical' | 'warning' | 'polish';
}

export interface WarRoomMessage {
  id: string;
  agentId: SwarmAgentId;
  text: string;
  severity?: 'critical' | 'warning' | 'polish';
  time: string;
}

export interface AgentMeta {
  id: SwarmAgentId;
  label: string;
  title: string;
  color: string;
  textOnColor: string;
  role: string;
  icon: typeof Compass;
}

export interface TrailDot {
  xPct: number;
  yPct: number;
  color: string;
  agentId: SwarmAgentId;
  key: string;
}

export type RunStatus =
  | 'idle'
  | 'queued'
  | 'running'
  | 'completed'
  | 'blocked'
  | 'failed'
  | 'cancelled';

export const SWARM_AGENTS: AgentMeta[] = [
  {
    id: 'explorer',
    label: 'Explorer',
    title: 'Navigation & Routes',
    color: '#4E5BFF',
    textOnColor: '#FFFFFF',
    role: 'Discovers internal links, crawls routes & checks navigation transitions',
    icon: Compass,
  },
  {
    id: 'clicker',
    label: 'Clicker',
    title: 'Buttons & Interactions',
    color: '#84CC16',
    textOnColor: '#0B0F17',
    role: 'Clicks buttons, tabs & modals, flags unresponsive controls & INP',
    icon: MousePointerClick,
  },
  {
    id: 'forms',
    label: 'Forms',
    title: 'Inputs & Search',
    color: '#F59E0B',
    textOnColor: '#0B0F17',
    role: 'Probes search/filter inputs, focus feedback & safe clear/reset',
    icon: FormInput,
  },
  {
    id: 'layout',
    label: 'Layout',
    title: 'Responsive & Overlaps',
    color: '#06B6D4',
    textOnColor: '#0B0F17',
    role: 'Sweeps 1440 / 768 / 390 viewports for overflow, clips & real overlaps',
    icon: LayoutTemplate,
  },
  {
    id: 'network',
    label: 'Errors',
    title: 'Console & Network',
    color: '#F43F5E',
    textOnColor: '#FFFFFF',
    role: 'Catches JS crashes, hydration mismatches & 4xx/5xx/slow APIs',
    icon: FileWarning,
  },
  {
    id: 'a11y',
    label: 'A11y',
    title: 'A11y, SEO & Vitals',
    color: '#A855F7',
    textOnColor: '#FFFFFF',
    role: 'Checks LCP/CLS/TTFB, H1 heading, image alt text & touch targets',
    icon: Eye,
  },
];

export const VP_DIMS: Record<'desktop' | 'tablet' | 'mobile', { w: number; h: number }> = {
  desktop: { w: 1440, h: 900 },
  tablet: { w: 768, h: 1024 },
  mobile: { w: 390, h: 844 },
};
