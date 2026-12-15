# Probe — Technical Decision Records (TDR)

| ID | Date | Decision | Rationale | Status |
|---|---|---|---|---|
| TDR-001 | 2026-12-14 | **Complete independence from Nimbus** | Probe has its own repo, DB, brand, roadmap, and infra so it can succeed standalone. | Accepted |
| TDR-002 | 2026-12-14 | **npm workspaces monorepo** | Shares Zod schemas, runner, and scoring directly across Web, Worker, and CLI with zero extra tooling. | Accepted |
| TDR-003 | 2026-12-14 | **Separate Playwright workers from Vercel** | Serverless functions cannot reliably run Chromium binaries, long crawls, or egress filtering. | Accepted |
| TDR-004 | 2026-12-14 | **Local Playwright CLI (no localhost tunnels)** | Eliminates ngrok/tunnel failure modes, protects private machines, and slashes cloud browser COGS. | Accepted |
| TDR-005 | 2026-12-14 | **Official `@google/genai` SDK** | Standardizes Gemini calls behind `packages/ai` while keeping providers swappable. | Accepted |
| TDR-006 | 2026-12-14 | **Deterministic-first, AI-second analysis** | Reduces hallucinated bugs, cuts token costs, and guarantees traceable evidence per finding. | Accepted |
| TDR-007 | 2026-12-14 | **SSE for live audit progress (no WS screencast required for v1)** | Simpler, firewall-friendly, and sufficient for real-time beta progress without blocking launch. | Accepted |
| TDR-008 | 2026-12-14 | **FigJam as interactive roadmap/checklist board** | Tracks phases, beta acceptance gates, prompt templates, and wireframe blueprints visually. | Accepted |
