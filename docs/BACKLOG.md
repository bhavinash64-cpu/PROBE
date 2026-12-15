# Probe — Prioritized Backlog

## P0 — Immediate (Unblocks Phase 0 & 1)
- [ ] **P0-1:** Install Node.js LTS on dev machine (fix broken `C:\Users\91903\.local\bin\node.cmd` shim)
- [ ] **P0-2:** Close IDE folder and rename `TESTING` → `probe`
- [ ] **P0-3:** Initialize Git repository (`git init`) and initial commit
- [ ] **P0-4:** Run `npm install`, `typecheck`, and `vitest` baseline
- [ ] **P0-5:** Implement `packages/schemas` (URL validation, Run, Issue, Artifact, Report Zod schemas)
- [ ] **P0-6:** Implement `packages/runner` (Playwright console/network/DOM/screenshot collector)

## P1 — Next (Phase 2 & 3)
- [ ] **P1-1:** Build `packages/scoring` (weighted 0–100 score + caps + dedup)
- [ ] **P1-2:** Build `packages/ai` (`@google/genai` grounded visual & error analysis)
- [ ] **P1-3:** Scaffold `apps/web` (Next.js App Router, Tailwind, Light/Dark themes, `/api/health`)
- [ ] **P1-4:** Build Landing Page, Live Audit SSE view, Audit Report & Issue Inspector
- [ ] **P1-5:** Wire Neon PostgreSQL + Drizzle migrations (`packages/database`)

## P2 — Beta Readiness (Phase 4–6)
- [ ] **P2-1:** Build `packages/cli` (`npx probe http://localhost:3000`, `--local-only`, `--repo`)
- [ ] **P2-2:** Build isolated Docker worker + SSRF egress proxy (`apps/worker`, `infrastructure/`)
- [ ] **P2-3:** Implement Redis + BullMQ concurrency & timeouts
- [ ] **P2-4:** Provision Cloudflare R2 bucket with 30-day artifact expiry
- [ ] **P2-5:** Add Copy Fix Prompt + Before/After comparison slider

## P3 — Post-Beta (Approval Required)
- [ ] GitHub PR check bot & team workspaces
- [ ] Authenticated cloud scanning vault
- [ ] Scheduled monitoring & Slack/Discord alerts
