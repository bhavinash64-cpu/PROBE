# Probe — Development Roadmap & Interactive Checklist

> **Interactive HTML Checklist:** `docs/tracker.html`  
> **FigJam Board:** https://www.figma.com/board/cTTNkG8m3jawojCD44dDWS *(Sync blocked on Dec 15 by Figma Starter MCP quota limit; paste blocks below manually or retry after quota reset.)*  
> **UI Redesign Spec:** `docs/PROBE_DESIGN_SYSTEM.md` & `docs/PROBE_UI_PROGRESS.md`

---

## Phase 0 — Foundation (Done)
- [x] Product PRD, architecture, security, and research docs created (`docs/*`)
- [x] Interactive FigJam board (`cTTNkG8m3jawojCD44dDWS`) & HTML tracker (`docs/tracker.html`) created
- [x] Monorepo `package.json` workspaces manifest & `.env.example` scaffolded
- [x] Node.js LTS (`v26.15.0`) installed & `tsc` / `vitest` / `next build` verified
- [x] Next.js 15 App Router shell & `/api/health` (`database`, `geminiConfigured`, `openRouterConfigured`)
- [x] Neon PostgreSQL + Drizzle ORM 6-table schema pushed (`drizzle-kit push --force`)
- [x] Shared Zod report & issue schemas (`packages/schemas`) + 7 SSRF Vitest tests passing

## Phase 1 — Core Scanner (Done)
- [x] Playwright runner (`packages/runner`) for public URLs & localhost
- [x] URL validation + SSRF guard (`url-guard.ts` blocking loopback, RFC1918, metadata, private IPv6)
- [x] Console, `pageerror`, hydration & network `4xx/5xx`/CORS collectors
- [x] Desktop (`1440×900`), Tablet (`768×1024`), Mobile (`390×844`) capture support
- [x] Deterministic DOM checks (overflow, broken images, clipping, tap targets)
- [x] Unified JSON evidence output + 5 Vitest detector tests passing

## Phase 2 — Analysis Engine (Done)
- [x] Issue normalization & cross-module duplicate consolidation (`packages/scoring`)
- [x] Severity classification (`critical`, `warning`, `polish`) + weighted `30/25/20/15/10` scoring engine
- [x] Hard penalty cap (`59`) & explicit `not_tested` integrity rule + 5 Vitest scoring tests passing
- [x] Gemini integration (`@probe/ai` via `@google/genai`) with Zod-validated structured output & `0.75` confidence gate
- [x] Performance (`LCP`, `CLS`, `INP`, `TTFB`) & passive security/privacy collectors

## Phase 3 — Web Application & Backend Wiring (Functional APIs Done; UI Precision Redesign Next)
- [x] 10 REST + SSE API routes wired to Neon PostgreSQL (`POST /api/runs`, `GET /api/runs`, `/report`, `/events`, `/cancel`, `/retry`, `/projects`, `/api/cli/telemetry`, `/api/health`)
- [x] Legacy `demo-data.ts` / `lovable` prototype tags removed from `/app/*` routes
- [x] Marketing landing page (`/`) + trust pages (`/privacy`, `/terms`, `/bot`) built
- [ ] **PROBE PRECISION SYSTEM 1.0 UI Redesign (Stages B–E)** — replace copied `r2` chat-clone shell (`r2-shell.tsx` / greeting bubble) with an original glitch-hunting developer QA identity (`#4E5BFF`, `#C9F26F`, `Geist` Sans & Mono, `248px`/`72px` sidebar, `64px` topbar, clean `Overview` KPI dashboard + evidence-first `Scan Report` + `Issue Inspector`)
- [x] Real background Playwright + Gemini (`gemini-3.5-flash-lite` + OpenRouter fallback) dispatch via `POST /api/runs` → SSE live stream & persisted Neon screenshot artifacts (`/api/runs/[id]/artifacts/[artifactId]`)

## Phase 4 — Probe CLI (Core Built; Pairing & Publish Pending)
- [x] `packages/cli` (`@probe/cli`) runnable against `localhost` with zero tunnel (`96 → 100/100` live self-audit proven)
- [x] `--upload` telemetry round-trip to Neon PostgreSQL (`POST /api/cli/telemetry`)
- [x] `--local-only` privacy mode & secret redaction before upload
- [ ] Publish `@probe/cli` (`npx probe`) to npm registry
- [x] Device-code pairing flow (`POST /api/cli/session`) & optional `--storage-state` auth support
- [x] Local `--stress` mode (double-click, edge inputs, SPA history back/forward checks)

## Phase 5 — Fix & Verify (Partial)
- [x] Copy Fix Prompt generator (`buildCopyFixPrompt`) & button inside `/app/reports/[scanId]`
- [x] Before/After run comparison modal (`/app/history` 2-run score delta)
- [x] Shareable `/app/reports/[scanId]` URLs
- [x] Local repository source mapping (`--repo <dir>` read-only correlation + `.env` exclusion)
- [ ] Reviewable unified diff patch apply UI + developer approval workflow
- [x] Per-issue resolved vs regressed diff (`GET /api/runs/compare` + `/app/history` Compare dialog)
- [ ] Side-by-side screenshot diff comparison slider in UI

## Phase 6 — Hardening & Operations (Scaffolded; Deployment Pending)
- [x] Worker service (`apps/worker`) & isolated Playwright Dockerfile (`Dockerfile.worker`) built
- [x] In-memory rate limiting (`20 req/min` on `POST /api/runs`) & SSRF URL validator tested
- [x] Async DNS rebinding SSRF guard (`resolveAndValidateTargetUrl` on API & Playwright runner)
- [ ] Deploy Redis + BullMQ live dedicated worker container + network egress firewall
- [ ] Object storage (`Cloudflare R2` / cloud bucket) screenshot offloading & TTL cleanup job
- [x] Per-run token/compute logging into Neon `usage` table (`computeUsageMs`, `modelInputTokens`, `modelOutputTokens`)

## Phase 7 — Private Beta (Upcoming)
- [ ] Complete PROBE PRECISION SYSTEM 1.0 (Stages B–E) & verify Desktop / Tablet / Mobile + Light / Dark screenshots
- [ ] Recruit 20–30 invited beta testers & run 100+ authorized audits
- [ ] Manually review findings to hit `>= 90%` precision target
- [ ] Record 45s before/after launch demo video & execute `docs/LAUNCH_KIT_DEC26.md`
