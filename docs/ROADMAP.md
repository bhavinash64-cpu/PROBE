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
- [x] Shared Zod report & issue schemas (`packages/schemas`) + 8 SSRF Vitest tests passing

## Phase 1 — Core Scanner (Done)
- [x] Playwright runner (`packages/runner`) for public URLs & localhost + hard watchdog `timeoutMs`
- [x] URL validation + SSRF guard (`url-guard.ts` blocking loopback, RFC1918, metadata, private IPv6) + connection-time `page.route` sub-request & redirect egress firewall (`blockedEgressUrls`)
- [x] Console, `pageerror`, hydration & network `4xx/5xx`/CORS collectors
- [x] Desktop (`1440×900`), Tablet (`768×1024`), Mobile (`390×844`) capture support
- [x] Deterministic DOM checks (overflow, broken images, `clippedElements`, tap targets, overlapping controls)
- [x] Unified JSON evidence output + 8 Vitest tests (6 detector unit + 2 live Chromium E2E/SSRF) passing

## Phase 2 — Analysis Engine (Done)
- [x] Issue normalization & cross-module duplicate consolidation (`packages/scoring`)
- [x] Severity classification (`critical`, `warning`, `polish`) + weighted `30/25/20/15/10` scoring engine + `estimateAuditCostUsd` COGS helper
- [x] Hard penalty cap (`59`) & explicit `not_tested` integrity rule + 8 Vitest scoring tests passing
- [x] Gemini replacement completed: `@probe/ai` powered strictly by **NVIDIA NIM + OpenRouter** with Zod-validated structured output & `0.75` confidence gate
- [x] Performance (`LCP`, `CLS`, measured `INP` click-to-paint latency, `TTFB`) & passive security/privacy collectors

## Phase 3 — Web Application & Backend Wiring (Done for Engine; UI Redesign Owned Separately)
- [x] 13 REST + SSE API routes wired to Neon PostgreSQL (`POST /api/runs`, `GET /api/runs`, `DELETE /api/runs/[id]`, `/report`, `/events`, `/cancel`, `/retry`, `/artifacts/[artifactId]`, `/compare`, `/projects`, `/api/cli/session`, `/api/cli/telemetry`, `/api/health`)
- [x] Legacy `demo-data.ts` / `lovable` prototype tags removed from `/app/*` routes
- [x] Marketing landing page (`/`) + trust pages (`/privacy`, `/terms`, `/bot`) built
- [x] **PROBE PRECISION SYSTEM 1.0 UI Redesign (Stages B–E)** — complete replacement of `r2-shell` chat clone with original Light-first + Dark `PrecisionShell` (`248px`/`72px` collapsible sidebar, `Cmd/Ctrl+K` command palette, mobile Sheet drawer), Overview Command Deck, 4-section New Scan, Live Multi-Agent Browser Workstation (up to 7 isolated SSE sessions), 3-tab Split-Panel Report & Inspector, Projects Card/Table views, History Before/After Delta Comparator, CLI Pairing Workbench, and 6-tab Settings
- [x] Real background Playwright + OpenRouter / NVIDIA vision critique dispatch via `POST /api/runs` → SSE live stream & persisted Neon screenshot artifacts (`/api/runs/[id]/artifacts/[artifactId]`)
- [x] Static + AI Code Review engine (`packages/reviewer`, `POST /api/code-review`, `/app/code-review`, CLI `probe review`) & `@tanstack/react-query` cached workspace hooks (`apps/web/src/lib/probe/queries.ts`)
- [x] Native Windows Electron Desktop App (`apps/desktop` → `Probe.exe` + `Probe-Setup-0.1.0.exe` NSIS installer with frameless Light/Dark titleBarOverlay, tray, native folder picker, & local code/browser IPC)

## Phase 4 — Probe CLI (Engine & Pairing Complete; Registry Publish Pending)
- [x] `packages/cli` (`@probe/cli`) runnable against `localhost` with zero tunnel (`96 → 100/100` live self-audit + `npm pack --dry-run` verified)
- [x] `--upload` telemetry round-trip to Neon PostgreSQL (`POST /api/cli/telemetry` with Bearer auth validation)
- [x] `--local-only` privacy mode & secret redaction before upload
- [ ] Publish `@probe/cli` (`npx probe`) to npm registry
- [x] CLI `probe login` / `probe logout` device pairing persisting `~/.probe/credentials.json` + Bearer upload + `--storage-state` auth support
- [x] Local `--stress` mode (double-click, edge inputs, SPA history back/forward checks) + 3 Vitest tests passing

## Phase 5 — Fix & Verify (Engine Complete; UI Diff Viewer Optional)
- [x] Copy Fix Prompt generator (`buildCopyFixPrompt`) & button inside `/app/reports/[scanId]`
- [x] Before/After run comparison modal (`/app/history` 2-run score delta)
- [x] Shareable `/app/reports/[scanId]` URLs
- [x] Public read-only viral scorecard (`/r/[scanId]`) & dynamic Shields-style README badge (`GET /api/runs/[id]/badge.svg`)
- [x] One-click **Copy All Fixes** master prompt in Reports & Code Review (`/app/reports/[scanId]`, `/app/code-review`)
- [x] GitHub public repository/file Code Review (`reviewGitHubTarget`, `POST /api/code-review` `github` mode, `/app/code-review` GitHub tab) & drop-in GitHub Actions PR gate workflow (`/app/cli`)
- [x] Local repository source mapping (`--repo <dir>` read-only correlation + `.env` exclusion)
- [x] CLI `--patch-out <file.patch>` unified diff export & developer-approved `--apply` (`applyProposalsWithApproval` requiring explicit TTY `[y/N]` confirmation)
- [x] Per-issue resolved vs regressed diff (`GET /api/runs/compare` + `/app/history` Compare dialog)
- [x] Side-by-side screenshot diff comparison slider in UI (`GET /api/runs/compare` `screenshotPairs` + draggable Desktop/Tablet/Mobile diff slider in `/app/history`)

## Phase 6 — Hardening & Operations (Application Hardening Complete; External Infra Pending)
- [x] Worker service (`apps/worker`) with `BoundedWorkerPool` concurrency limiting, `SIGINT`/`SIGTERM` shutdown, `estimateAuditCostUsd`, 3 Vitest tests, & `Dockerfile.worker`
- [x] In-memory rate limiting (`20 req/min` on `POST /api/runs`) & SSRF URL validator tested
- [x] Async DNS rebinding SSRF guard (`resolveAndValidateTargetUrl`) + Playwright `page.route` sub-request & redirect egress firewall + hard `timeoutMs` watchdog
- [x] Application-layer bounded worker pool (`dispatchCloudRun` max 3 concurrent browsers) + isolated remote HTTP/NDJSON worker service (`startWorkerHttpServer` + `PROBE_WORKER_URL` dispatch + `vercel.json` + `docker-compose.yml`) & Neon expired-artifact TTL cleanup (`purgeExpiredArtifacts` + `DELETE /api/runs/[id]`)
- [x] Neon screenshot persistence + TTL expiry cleanup (`expiresAt < NOW()`); external Cloudflare R2 bucket swap optional post-beta
- [x] Per-run token/compute logging into Neon `usage` table + `estimatedCostUsd` telemetry on `/api/health`

## Phase 7 — Private Beta (Upcoming)
- [x] Complete PROBE PRECISION SYSTEM 1.0 (Stages B–E) & verify Desktop / Tablet / Mobile + Light / Dark screenshots
- [ ] Recruit 20–30 invited beta testers & run 100+ authorized audits
- [ ] Manually review findings to hit `>= 90%` precision target
- [ ] Record 45s before/after launch demo video & execute `docs/LAUNCH_KIT_DEC26.md`
