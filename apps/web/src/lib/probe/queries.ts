import { queryOptions } from "@tanstack/react-query";
import { getAgentSession, getOverview, getReport, listProjects, listScans } from "./api";

export const overviewQuery = queryOptions({ queryKey: ["overview"], queryFn: getOverview });
export const projectsQuery = queryOptions({ queryKey: ["projects"], queryFn: listProjects });
export const scansQuery = queryOptions({ queryKey: ["scans"], queryFn: listScans });
export const reportQuery = (scanId: string) =>
  queryOptions({ queryKey: ["report", scanId], queryFn: () => getReport(scanId) });
export const agentSessionQuery = queryOptions({ queryKey: ["agent-session"], queryFn: getAgentSession });
