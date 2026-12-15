export interface WorkspaceProject {
  id: string;
  name: string;
  targetUrl: string;
  createdAt: string;
}

export interface WorkspaceRun {
  id: string;
  projectId: string;
  targetUrl: string;
  executionMode: string;
  status: string;
  overallScore: number | null;
  startedAt: string;
  completedAt?: string;
}

export interface WorkspaceHealth {
  database: string;
  estimatedCostUsd: number;
  usage?: {
    totalRunsLogged: number;
    totalComputeMs: number;
    totalInputTokens: number;
    totalOutputTokens: number;
  } | null;
  ai: {
    nvidiaConfigured: boolean;
    openRouterConfigured: boolean;
    primaryProvider: 'nvidia' | 'openrouter' | 'none';
  };
}
