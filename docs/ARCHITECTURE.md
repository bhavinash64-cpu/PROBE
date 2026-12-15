# Probe — System Architecture

## Architectural Baseline (Locked)
- **Frontend & API:** Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui
- **Execution:** Separate Node.js worker processes (Docker isolated)
- **Browser Engine:** Playwright (shared collector package)
- **Validation:** Zod
- **Database:** Neon PostgreSQL + Drizzle ORM
- **Queue:** Redis + BullMQ (when async multi-worker scaling is required)
- **Object Storage:** Cloudflare R2 (screenshots, JSON traces, lifecycle expiry)
- **AI SDK:** Google Gemini via official `@google/genai`
- **Testing:** Vitest + Playwright
- **Package Manager:** npm workspaces

## Shared Collector Architecture
Both **Probe Web** (cloud worker) and **Probe CLI** (local machine) execute the same TypeScript collector engine (`packages/runner`) and emit the same Zod-validated evidence schema (`packages/schemas`).

### A. Cloud Execution
1. User submits public URL on Probe Web.
2. Next.js API validates protocol/URL, rate limits, and creates a `runs` row.
3. Job enters BullMQ/Redis queue.
4. Isolated Docker Playwright worker executes inside egress-filtered network (SSRF-safe).
5. Evidence (screenshots, logs, metrics, DOM facts) is saved to R2 + normalized.
6. Specialist analysis modules run; Gemini analyzes grounded evidence where AI adds value.
7. Orchestrator merges duplicates, scores 0–100, persists report in Neon PostgreSQL, and streams completion via SSE.

### B. Local Execution (Zero Tunnel)
1. Developer runs `npx probe http://localhost:3000`.
2. CLI launches local Playwright browser against localhost.
3. Shared collectors gather evidence locally.
4. Optional `--repo .` maps errors to local source files (never uploading full repo).
5. Unless `--local-only` is set, sanitized evidence uploads to `/api/cli/telemetry` for report generation & shareable URL.

## Planned Monorepo Layout
```text
probe/
├── apps/
│   ├── web/            # Next.js App Router (UI + API routes)
│   └── worker/         # Isolated Node.js + Playwright worker
├── packages/
│   ├── schemas/        # Zod contracts shared across web, worker, cli, ai
│   ├── runner/         # Shared Playwright collectors
│   ├── scoring/        # Deterministic scoring & deduplication
│   ├── ai/             # @google/genai provider wrapper & prompts
│   ├── database/       # Drizzle schema & migrations (Neon PG)
│   └── cli/            # Localhost CLI & repo-aware context extractor
├── infrastructure/     # Dockerfiles & egress proxy config
└── docs/               # Founding docs & weekly reports
```
