# Probe — Progress Log

## 2026-12-14 — Session 2 (Official Logo, `versions/lovable-v2` Audit & 11-Day Launch Plan)
### Completed
- Verified uploaded official **Probe™** logo at `brand/LOGOS.png` (broken-ring aperture + light-beam core mark, dark & light app icons, tagline *"Find what breaks before your users do."*, flow bar `Scan | Analyze | Fix | Ship Confidently`).
- Inspected `versions/`:
  - `Probe-windows(lovable-v1)` (earlier TanStack Start prototype)
  - `Probe-windows(lovable-v2)` (full React 19 + TypeScript + Tailwind v4 + shadcn/ui + Electron UI prototype — **selected as our UI source to migrate to Next.js App Router**)
  - `Probe-windows(lovable-v3)` (compiled Electron Windows build)
- Created complete **11-Day Birthday Launch Plan (Dec 15 → Dec 26, 2026)** in [LAUNCH_PLAN_DEC26.md](./LAUNCH_PLAN_DEC26.md) with 10–11 phases + daily test gates per day.

### Blockers Remaining Before Day 1 Execution
1. Install Node.js 22 LTS on this machine (`node.cmd` points to missing runtime).
2. Rename `TESTING` → `probe` after closing IDE folder.

## 2026-12-14 — Session 1 (Foundation & Visual Planning)
- Created interactive **FigJam Board** at https://www.figma.com/board/cTTNkG8m3jawojCD44dDWS.
- Created founding documentation suite under `docs/` (`PRD.md`, `ROADMAP.md`, `ARCHITECTURE.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `BACKLOG.md`, `PROGRESS.md`, `WEEKLY_REPORT.md`, `RESEARCH.md`).
- Scaffolded Phase 0 monorepo config (`package.json`, `tsconfig.base.json`, `.env.example`, `.gitignore`) and `packages/schemas`.
- Completed Brand Identity exploration & vector SVG contact sheet under `brand/`.

### Day 1 Test Gate — PASSED (2026-12-14)
- Installed **Node.js `v26.15.0`** (LTS) via `winget` (`OpenJS.NodeJS.LTS`).
- Ran `git init` in workspace.
- Scaffolded `apps/web` (`@probe/web`) on **Next.js 15.5.29 App Router + React 19 + TypeScript + Tailwind v4**.
- Copied all **46 `shadcn/ui` components**, `use-mobile.tsx`, `utils.ts`, and `public/*` assets from `versions/Probe-windows(lovable-v2)`.
- Integrated official **Probe™** logo (`brand/LOGOS.png` → `apps/web/public/brand/logo.png` + `src/components/probe/logo.tsx`).
- Installed 6 missing `shadcn/ui` peer packages and fixed `react-day-picker` v9 `month_grid` key in `calendar.tsx`.
- **Verified Green:**
  - `npm.cmd run build --workspace=@probe/schemas` → exit 0
  - `npm.cmd run typecheck` → exit 0 (0 errors in `@probe/web` and `@probe/schemas`)
  - `npm.cmd run build --workspace=@probe/web` → exit 0 (`✓ Compiled successfully in 3.4s`: `/`, `/_not-found`, `/api/health`)

### Day 2 Test Gate — PASSED (2026-12-15)
- Removed **all** `lovable` references (skipped `lovable-error-reporting.ts` & `__root.tsx`; verified 0 matches inside `apps/web`).
- Ported full `versions/Probe-windows(lovable-v2)` UI onto **Next.js 15.5.29 App Router + TypeScript + Tailwind v4 (`oklch` design system)**:
  - All `lib/probe/*` helpers & `queries.ts` (`@tanstack/react-query`)
  - All `components/probe/*`, `landing/*`, and `workbench/*` (keeping custom official **Probe™** `logo.tsx`!)
  - Replaced all `@tanstack/react-router` usage with `next/link` & `next/navigation`
  - Built all **9 routes** + workbench `app/layout.tsx` (`/`, `/app`, `/app/new-scan`, `/app/live`, `/app/reports/[scanId]`, `/app/history`, `/app/projects`, `/app/cli`, `/app/settings`)
- **Verified Green:**
  - `npm.cmd run typecheck` → exit 0 (0 errors in `@probe/web` and `@probe/schemas`)
  - `npm.cmd run build --workspace=@probe/web` → exit 0 (`✓ Generating static pages (12/12)`)

### Day 3 Test Gate — PASSED (2026-12-15)
- Added SSRF-safe URL validator `packages/schemas/src/url-guard.ts` (blocks non-HTTP(S), credentials, loopback, RFC1918, link-local/metadata, CGNAT, IPv6 private ranges) + Vitest suite (`url-guard.test.ts`).
- Scaffolded `packages/database` (`@probe/database`) with **Drizzle ORM + Neon Serverless PostgreSQL** covering all 6 PRD tables (`users`, `projects`, `runs`, `issues`, `artifacts`, `usage`) + `drizzle.config.ts`.
- Implemented all core REST + SSE API routes in `apps/web/src/app/api/*`:
  - `POST /api/runs` (rate-limited + Zod + SSRF-guarded)
  - `GET /api/runs/[id]` • `GET /api/runs/[id]/report` • `POST /api/runs/[id]/cancel` • `POST /api/runs/[id]/retry`
  - `GET /api/runs/[id]/events` (live `text/event-stream` SSE endpoint)
  - `GET /api/projects` • `POST /api/projects` • `GET /api/projects/[id]/runs`
- **Verified Green:**
  - `npm.cmd run build --workspace=@probe/schemas` & `@probe/database` → exit 0
  - `npm.cmd run test --workspace=@probe/schemas` → **7/7 Vitest tests passed (17ms)**
  - `npm.cmd run typecheck` (all 3 workspaces) → exit 0 (0 errors)
  - `npm.cmd run build --workspace=@probe/web` → exit 0 (`14/14` pages + 9 API routes)

### Day 4 (+ Day 5 Core Detectors) Test Gate — PASSED (2026-12-15)
- Built `packages/runner` (`@probe/runner`) — shared Playwright testing engine for both Cloud Workers and Localhost CLI:
  - `src/types.ts` — full strongly typed `ScanOptions`, `RawScanEvidence`, `NetworkRecord`, `ViewportMetrics`, `SeoMetrics`, `PerformanceMetrics`, `HeaderFinding`, `SecretFinding`.
  - `src/detectors.ts` — Safe Mode destructive-action blocklist, React/Next hydration error detector, anti-bot/CAPTCHA interstitial early-exit detector, passive security header auditor, redacted client-secret scanner (distinguishing `private_secret` vs `public_client_key`).
  - `src/scanner.ts` — real Playwright runner (`runProbeScan`) with pre-navigation listeners, SPA DOM stability helper, `DELETE`/`PUT`/`PATCH` blocking in Safe Mode, multi-viewport metrics/screenshots (`1440×900`, `768×1024`, `390×844`), Core Web Vitals (`LCP`/`CLS`/`TTFB`), SEO audit, cookie flags, mixed content, source maps, and bounded Safe Mode exploration.
  - `src/detectors.test.ts` — Vitest unit test suite.
- **Verified Green:**
  - `npm.cmd run build --workspace=@probe/runner` → exit 0
  - `npm.cmd run test --workspace=@probe/runner` → **5/5 Vitest tests passed (26ms)**
  - `npm.cmd run typecheck` (all 4 workspaces: `@probe/web`, `@probe/database`, `@probe/runner`, `@probe/schemas`) → exit 0 (0 errors)

### Day 6 Test Gate — PASSED (2026-12-15)
- Built `packages/scoring` (`@probe/scoring`):
  - Evidence-backed normalization from `RawScanEvidence` → `AuditReport`.
  - Cross-module deduplication, `buildCopyFixPrompt()` (Cursor/Antigravity/Claude ready), weighted scoring (`30/25/20/15/10`), `not_tested` integrity rule, hard penalty cap (`59`) for critical security exposures / uncaught crashes / `5xx`, and `confidence >= 0.75` AI gate.
  - `src/scoring.test.ts` — Vitest suite.
- Built `packages/ai` (`@probe/ai`):
  - Official `@google/genai` SDK wrapper (`analyzeScreenshotWithGemini`) with DOM-grounded prompting, strict Zod JSON validation, `>= 0.75` confidence filtering, token usage accounting, and safe skip when `GEMINI_API_KEY` is unset.
- **Verified Green:**
  - `npm.cmd run build --workspace=@probe/scoring` & `@probe/ai` → exit 0
  - `npm.cmd run test` → **17/17 Vitest tests passed** (`@probe/runner` 5/5, `@probe/schemas` 7/7, `@probe/scoring` 5/5)
  - `npm.cmd run typecheck` (all 6 workspaces) → exit 0 (0 errors)

### Day 7 & Day 8 Test Gate — PASSED (2026-12-15)
- Built `packages/cli` (`@probe/cli`):
  - `bin: probe` running shared `@probe/runner` + `@probe/scoring` locally with zero tunnels.
  - Flags: `--local-only` (zero telemetry), `--output <file.json>`, `--fail-on <critical|warning|none>`.
- Built `apps/worker` (`@probe/worker`) + `infrastructure/docker/Dockerfile.worker`:
  - Full `executeProbeJob()` pipeline wiring `@probe/runner` + `@probe/ai` (`@google/genai`) + `@probe/scoring`.
  - Isolated Playwright Docker image (`USER pwuser`).
- **Verified Green:**
  - `npm.cmd run build --workspace=@probe/cli` & `@probe/worker` → exit 0
  - `node packages/cli/dist/index.js --help` → exit 0
  - `node apps/worker/dist/index.js` → `{"service":"probe-worker","status":"ready","redisConfigured":false,"geminiConfigured":false}`
  - `npm.cmd run typecheck` (all **8 workspaces**) → exit 0 (0 errors)

### First Real End-to-End Dogfood Audit — PASSED (2026-12-15)
- Downloaded Playwright Chromium `160.0.8195.19` + headless shell.
- Started live production `@probe/web` on `http://localhost:3100` (`/api/health` → `{"ok":true,"service":"probe-web"}`).
- Executed **`node packages/cli/dist/index.js scan http://localhost:3100 --local-only --output probe-self-audit.json`**.
- **Real Results (`CLI_EXIT=0`, `16.4s`):**
  - **Overall Score: `96 / 100`** (`reliability 100`, `ui_ux 97`, `performance 100`, `security 81`, `seo_a11y 100`)
  - **5 real issues caught:** 6 small tap targets (`<44px`) on mobile, missing `Content-Security-Policy`, missing `X-Frame-Options`, missing `X-Content-Type-Options`, missing `Referrer-Policy`.
  - Saved full JSON report to `probe-self-audit.json`.

### First Real Before/After Fix Verification — `96 → 100` (2026-12-15)
- Added `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin` in `apps/web/next.config.ts`.
- Enlarged mobile tap targets (`min-h-11` / `44px`) in `apps/web/src/app/page.tsx`.
- Rebuilt `@probe/web` (`14/14` pages clean) and re-ran `probe scan http://localhost:3100 --local-only --output probe-self-audit-after.json`.
- **Verified Jump (`14.2s`):**
  - Overall: **`96 → 100 / 100`**
  - Issues: **`5 → 0`**
  - Security: **`81 → 100`** • UI/UX: **`97 → 100`** • Reliability: `100` • Performance: `100` • SEO/A11y: `100`

### Launch Readiness Pack — PASSED (2026-12-15)
- Added trust & compliance pages in `@probe/web`: `/privacy`, `/terms`, `/bot` (`ProbeQA-Bot/1.0` transparency + opt-out) and linked them in the landing footer.
- Created `docs/LAUNCH_KIT_DEC26.md` (X/Twitter launch thread, Show HN draft, Reddit draft, 45s demo shot list anchored on verified `96 → 100` self-audit).
- **Verified Green:**
  - `npm.cmd run typecheck` (all **8 workspaces**) → exit 0 (0 errors)
  - `npm.cmd run build --workspace=@probe/web` → exit 0 (**17/17 pages + 9 API/SSE routes**)

### Neon PostgreSQL Live Wiring & E2E Proof — PASSED (2026-12-15)
- Stored pooled `DATABASE_URL`, direct `DATABASE_URL_UNPOOLED`, `NEON_REST_URL`, `GEMINI_API_KEY`, and `OPENROUTER_API_KEY` inside git-ignored `.env.local` and `apps/web/.env.local`.
- Updated `packages/database/drizzle.config.ts` to use `DATABASE_URL_UNPOOLED` for migrations (per `neon-postgres` skill).
- Pushed schema live to Neon (`drizzle-kit push --force` → `[✓] Changes applied`).
- Wired `@probe/database` into `@probe/web` (`store.ts`, `/api/health`, `/api/runs`, `/api/runs/[id]`, `/api/runs/[id]/report`, `/api/runs/[id]/cancel`, `/api/runs/[id]/retry`, `/api/runs/[id]/events`, `/api/projects`, `/api/projects/[id]/runs`).
- **Verified Green End-to-End:**
  - `typecheck` (0 errors) + `next build` (`17/17` pages)
  - `GET /api/health` → `database: "connected"`, `geminiConfigured: true`, `openRouterConfigured: true`
  - `POST /api/runs` → `storage: "neon_postgres"` (`run_f1d9c774783d2c2f`)
  - `GET /api/runs/[id]` → read back live from Neon
  - `POST /api/runs/[id]/cancel` → persisted `status: "cancelled"` in Neon
  - `GET /api/projects` → `example.com` persisted in Neon
  - `POST /api/runs` (`169.254.169.254`) → `SSRF_CHECK: BLOCKED (400)`

### CLI Telemetry → Neon PostgreSQL Round-Trip — PASSED (2026-12-15)
- Added `GET /api/runs` (`listAllRuns`) and `POST /api/cli/telemetry` (`saveCompletedReport` with strict `AuditReportSchema` validation) backed by Neon PostgreSQL.
- **Verified Green (`10.6s` compile, `18/18` pages):**
  - `TELEMETRY_UPLOAD`: `storage=neon_postgres runId=cli_cd3184b50a47 score=100 reportUrl=/app/reports/cli_cd3184b50a47`
  - `LIST_RUNS`: `storage=neon_postgres count=2`
  - `READ_REPORT`: `score=100 status=completed target=http://localhost:3100/`

### One-Command CLI → Neon → Live Web Report — PASSED (2026-12-15)
- Added `--upload <apiBaseUrl>` to `packages/cli/src/index.ts`.
- Wired `apps/web/src/app/app/reports/[scanId]/page.tsx` to load live `cli_*` / `run_*` reports directly from Neon via `GET /api/runs/[id]/report` with one-click **Copy Fix Prompt**.
- **Verified Green End-to-End:**
  - `typecheck` (all **8 workspaces**) → exit 0 (0 errors)
  - `next build` → exit 0 (`18/18` pages + `10` API/SSE routes)
  - `probe scan http://localhost:3100 --upload http://localhost:3100` → **`Overall Score: 100/100`** → **`Uploaded (neon_postgres) → http://localhost:3100/app/reports/cli_55bbda005849`**

### Engine, CLI Pairing, Fix/Verify & Hardening Complete (PR `feat/engine-hardening-complete` — 2026-12-15)
- **Runner (`@probe/runner`):** Connection-time `page.route` SSRF sub-request & redirect egress firewall (`blockedEgressUrls`), hard `timeoutMs` AbortController watchdog closing Chromium immediately on expiry, real measured `inpMs` click-to-paint interaction latency, and unintentional horizontal `clippedElements` detection.
- **Scoring (`@probe/scoring`):** Added `INP`, `clippedElements`, and `blockedEgressUrls` issue rules + `estimateAuditCostUsd` transparent COGS calculator.
- **CLI (`@probe/cli`):** Implemented `probe login` / `probe logout` persisting credentials (`~/.probe/credentials.json`), automatic Bearer token upload authentication, `--patch-out <file.patch>` unified diff export, and developer-approved `--apply` (`applyProposalsWithApproval` requiring explicit TTY `[y/N]` confirmation + path containment).
- **Worker & Store (`@probe/worker`, `@probe/web`):** Added `BoundedWorkerPool` concurrency limiter (`PROBE_WORKER_CONCURRENCY`, default `3`), graceful `SIGINT`/`SIGTERM` shutdown, Neon `purgeExpiredArtifacts()` TTL cleanup (`expiresAt < NOW()`), `DELETE /api/runs/[id]` route, and `estimatedCostUsd` telemetry on `GET /api/health`.
- **Verified Green:**
  - All 7 library/CLI/worker builds + `@probe/web` `tsc --noEmit` + `next build` (`20/20` pages + `13` API/SSE routes) passed.
  - All 5 Vitest suites passed (**30/30 tests**: `@probe/worker` 3/3, `@probe/cli` 3/3, `@probe/runner` 8/8, `@probe/schemas` 8/8, `@probe/scoring` 8/8).
  - `npm pack --dry-run` on `packages/cli` passed (`probe-cli-0.1.0.tgz`, 10 files, `15.1 kB`).
  - Live E2E against rebuilt localhost + Neon Postgres verified: `/api/health` (`db=connected`), `probe login --approve-local`, live `--stress --repo --patch-out` scan uploaded with Bearer token (`cli_7a2b5964776c`), `DELETE /api/runs/[id]` cleanup, `401` on invalid Bearer token, and `probe logout`.

### PROBE PRECISION SYSTEM 1.0 UI Redesign + NVIDIA/OpenRouter Switch + Principal QA Sign-Off (`feat/precision-ui-redesign` — 2026-12-15)
- **AI Migration (`@probe/ai`, `@probe/worker`, `@probe/cli`, `/api/health`):** Removed Google Gemini runtime dependency (`@google/genai`); switched grounded visual critique strictly to **NVIDIA NIM** (`NVIDIA_API_KEY`) and **OpenRouter** (`OPENROUTER_API_KEY`, verified live via `nvidia/nemotron-3.5-super-vl:free` consuming `5,191` tokens on CLI audit `cli_a59fbed1c639`).
- **Design System & Shell (`PrecisionShell`):** Configured Light-first (`#F7F8FA` / `#FFFFFF` / `#4E5BFF` Indigo / `#C9F26F` Signal Lime) + first-class Dark (`#0B0F17`) theme, `Geist` Sans & Mono typography (`layout.tsx`), geometric 4-bracket `ProbeMark`, `248px`/`72px` collapsible sidebar with collapsed tooltips, workspace target switcher, `64px` topbar with `Cmd/Ctrl+K` Command Palette, real live-scan indicator, theme selector, and `150ms` responsive mobile drawer.
- **All Core App Pages Redesigned:** Overview Command Centre (`/app`), 4-section New Scan (`/app/new-scan`), Multi-Agent Live Browser Workstation supporting up to 7 isolated SSE sessions (`/app/live`), Evidence-First Split-Panel Report (`/app/reports/[scanId]`) with Markdown/JSON export & 3 tabs (`Confirmed Glitches`, `AI Visual Critique`, `Coverage Matrix`), Projects Card/Table + real trend (`/app/projects`), Scan History + Before/After Category Comparison & `DELETE` (`/app/history`), CLI Docs + live `PROBE-XXXX` pairing (`/app/cli`), and 6-tab Settings (`/app/settings`).
- **Principal QA & Verified Bug Fixes:**
  - Fixed `store.ts` `listAllRuns`/`listProjectRuns` column projection + `usage` SQL aggregates + stale queued-run cleanup (reducing `/api/runs` from `5639ms` to `7ms` warm / `1839ms` cold).
  - Fixed mobile Sheet drawer animation duration (`500ms → 150ms`), mobile topbar breadcrumb truncation (`hidden sm:flex`) + icon-only mobile search button, History comparison loading state, mobile tap wrappers, and inline `<code>` formatting across CLI & Settings.
  - Verified cleanly via `typecheck` across all 8 workspaces, `30/30` Vitest tests, `next build` (`20/20` pages + `13` API routes), and `qa_audit.mjs` across all 8 pages × 3 viewports (`1440×900`, `768×1024`, `390×844`) × Light & Dark themes (61 actions logged, 0 console/HTTP/overflow/clipping errors).

### Windows Desktop App (`apps/desktop`), Static + AI Code Reviewer (`@probe/reviewer`), & Instant Cached Navigation (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **Code Review Engine (`packages/reviewer` / `@probe/reviewer`):** Built deterministic static analyzer + optional NVIDIA NIM / OpenRouter deep code reviewer detecting 11 critical/warning/polish bug patterns (XSS `dangerouslySetInnerHTML`, `eval`/`new Function`, hardcoded/client-component secrets, SQL string interpolation, unchecked `fetch().json()`, empty `catch`, missing `<img>` `alt`, no-op handlers, `console.log`, `TODO`/`FIXME`, large component files), weighted 4-category scoring (`Security 35%`, `Reliability 35%`, `Accessibility 15%`, `Maintainability 15%`), critical security cap (`59`), unified diff suggestions, and `buildCodeReviewPrompt()`.
- **Web & API Integration (`@probe/web` + `@probe/cli`):**
  - Added `POST /api/code-review` (supports snippet analysis globally and repository directory analysis strictly on localhost/loopback).
  - Built `/app/code-review` split-panel UI (`Project Directory` + `Code Snippet / Diff` dual mode, `window.probeDesktop.pickFolder()` desktop integration, severity filters, Copy Fix Prompt, JSON report export) and added `Code Review` (`G R`) to `PrecisionShell`.
  - Added `probe review [dir] [--ai] [--json] [--output] [--fail-on]` subcommand to `@probe/cli`.
  - Replaced manual `useEffect` fetch polling across `PrecisionShell`, `/app` Overview, `/app/projects`, `/app/history`, and `/app/settings` with shared `@tanstack/react-query` hooks (`apps/web/src/lib/probe/queries.ts`) for instant cached tab transitions.
- **Native Windows Electron Desktop App (`apps/desktop`):**
  - Implemented Electron 35.7.5 desktop shell (`src/main.ts`, `src/preload.ts`) with frameless Windows `titleBarOverlay` synced dynamically with Light/Dark theme, `ProbeMark` frameless splash screen, System Tray, `probe://` protocol registration, native folder dialog, direct local code review, and local Playwright IPC handlers, bundled cleanly via `esbuild` (`dist/main.cjs`, `dist/preload.cjs`) + `electron-builder`.
- **Verified Green:**
  - `npm.cmd run typecheck` across all **10 workspaces** (`@probe/desktop`, `@probe/web`, `@probe/worker`, `@probe/ai`, `@probe/cli`, `@probe/database`, `@probe/reviewer`, `@probe/runner`, `@probe/schemas`, `@probe/scoring`) → exit 0 (0 errors).
  - `npm.cmd test` across all **6 test suites** → **32/32 Vitest tests passed** (`@probe/worker` 3/3, `@probe/cli` 3/3, `@probe/reviewer` 2/2, `@probe/runner` 8/8, `@probe/schemas` 8/8, `@probe/scoring` 8/8).
  - `npm.cmd run build --workspace=@probe/web` → exit 0 (**22/22 routes** compiled cleanly).
  - `npm.cmd run pack:win --workspace=@probe/desktop` & `npm.cmd run dist:win --workspace=@probe/desktop` → produced verified binaries `apps/desktop/dist-win/win-unpacked/Probe.exe` (`201,233,408` bytes) and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`88,958,202` bytes).
  - Live runtime verification: `node packages/cli/dist/index.js review packages/reviewer --json` (`10ms`, `2` files, `682` lines), `POST /api/code-review` (`200` on snippet & `200` on `apps/web/src/components/probe` directory: `12` files / `2,501` lines), and headless browser check on `http://localhost:3000/app/code-review` + all sidebar routes (`0` console errors, `0` HTTP `>= 400` errors, sample `59/100` + 5 findings + Copy Fix Prompt verified).

### Visual Screenshot Diff Slider, Standalone Desktop Runner & Reviewer Precision Upgrade (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **Visual Screenshot Diff Slider (`/api/runs/compare` + `/app/history`):** Attached matched per-viewport artifact URL pairs (`desktop`, `tablet`, `mobile`) to `GET /api/runs/compare` and built an interactive draggable Before/After overlay slider with viewport switcher inside `/app/history` Comparison Dialog (closing Phase 5 checklist).
- **Standalone Windows Desktop UX (`apps/desktop`, `precision-shell.tsx`, `/app/new-scan`):**
  - Removed CJS `import.meta.url` warning in `apps/desktop/src/main.ts`, persisted configurable server endpoint (`probe-desktop.json`, `probe:get-server-url` / `probe:set-server-url`), and added an interactive Workspace Connection screen when offline.
  - Added shared `apps/web/src/lib/probe/desktop-bridge.ts`, `Desktop v0.1.0` topbar badge in `PrecisionShell`, and direct native `window.probeDesktop.runLocalScan()` execution inside `/app/new-scan` for `Local` & `Local Stress` modes (persisting telemetry automatically into Neon PostgreSQL).
- **Code Reviewer Expansion (`@probe/reviewer` & `probe review --changed`):**
  - Added 6 high-signal static rules (`sec-unvalidated-redirect`, `sec-unsafe-target-blank` with unified diff, `rel-unawaited-fetch-json`, `rel-react-index-key`, `a11y-clickable-div`, `maint-console-leak`), `onlyFiles` filtering, and false-positive hardening skipping `*.test.*` specs and string literals.
  - Added `--changed` / `--diff` flag to `probe review` in `@probe/cli` using `git status --porcelain` so developers can audit only uncommitted work pre-commit.

### Public Viral Scorecards, Dynamic SVG README Badges & Batch Fix Prompts (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **Public Scorecard & Live README Badge (`GET /api/runs/[id]/badge.svg`, `/r/[scanId]`):**
  - Implemented `GET /api/runs/[id]/badge.svg` rendering Shields-style SVG score badges directly from Neon PostgreSQL (`image/svg+xml`, `Cache-Control: public, max-age=300`).
  - Built standalone public scorecard route `/r/[scanId]` outside `PrecisionShell` (displaying ScoreRing, 5 Category cards with explicit `Not Tested` support, severity breakdown, live SVG badge, and free pre-flight audit CTA).
- **Batch Fix Prompts & Landing Tri-Surface CTA (`/app/reports/[scanId]`, `/app/code-review`, `/`, `desktop-showcase.tsx`):**
  - Added **Copy All Fixes** prioritized prompt generation inside both `/app/reports/[scanId]` and `/app/code-review`, plus the **Share & README Badge** dialog in `/app/reports/[scanId]` (`Public Scorecard URL` + `GitHub README Markdown Badge` copy + live preview).
  - Upgraded the Hero toggle on `/` with a **Windows Desktop** tab (`Probe.exe` + Code Reviewer CTA) and updated `DesktopShowcase`.
- **Verified Green:**
  - `npm.cmd run typecheck` across all **10 workspaces** → exit 0.
  - `npm.cmd test` across all **6 test suites** → **34/34 tests passed**.
  - `npm.cmd run build --workspace=@probe/web` → exit 0 (including `/r/[scanId]` & `/api/runs/[id]/badge.svg`).
  - Live verification: `GET /api/runs/cli_a59fbed1c639/badge.svg` returned HTTP `200` (`probe score | 82/100`), plus headless browser check across `/` (`Windows Desktop` tab), `/app/reports/cli_a59fbed1c639` (`Copy All Fixes` + `Share & Badge` modal), and `/r/cli_a59fbed1c639` with `0` console errors and `0` HTTP `>= 400` errors.

### Public GitHub Code Review, Actions CI Gate & Quota Telemetry (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **GitHub Repository Reviewer (`@probe/reviewer`, `POST /api/code-review`, `/app/code-review`):**
  - Added strict `parseGitHubUrl()` + `reviewGitHubTarget()` supporting public `https://github.com/owner/repo`, `/tree/<ref>/<subpath>`, and `/blob/<ref>/<file>` URLs with zero SSRF exposure, 10s timeouts, and shared static + NVIDIA/OpenRouter AI review (`5/5` `@probe/reviewer` Vitest tests).
  - Wired `mode: 'github'` with `15 req/min` rate limiting into `POST /api/code-review` and added the 3rd **GitHub Repo** tab in `/app/code-review`.
- **GitHub Actions CI PR Gate (`/app/cli`) & Beta Quota Envelope (`/app/settings`):**
  - Added ready-to-copy `.github/workflows/probe-qa.yml` (`probe review . --changed --fail-on critical` + preview URL `probe scan --fail-on critical`) in `/app/cli`.
  - Added live **Workspace Beta Envelope** run counter & API rate-limit summary in `/app/settings?tab=account`.

### Standalone Desktop Studio, PR Review Formatting & AI Reviewer Hardening (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **Standalone Offline Windows Workbench (`apps/desktop/assets/offline-studio.html`, `src/main.ts`):**
  - Replaced basic offline error markup with a full frameless standalone Desktop Studio exposing **Local Code Reviewer** (`window.probeDesktop.pickFolder()` + `runCodeReview()`) and **Localhost Browser QA** (`runLocalScan()`) directly inside `Probe.exe` even when no Next.js server is running, plus custom server URL switcher and tray shortcut (`100/100` self-audit via `probe review apps/desktop`).
- **Code Review UX & AI Resilience (`/app/code-review`, `@probe/reviewer`):**
  - Added **Copy GitHub PR Comment** Markdown table export and capped local review history (`probe-code-review-history-v1`) on `/app/code-review`.
  - Hardened `AiFindingSchema` coercion (`line`, `confidence`, case normalization), raised OpenRouter/NVIDIA AI review timeout (`45s`, `max_tokens: 4096`), verified live OpenRouter AI deep review (`2,051` tokens, `59/100`), and fixed `390×844` mobile `min-w-0` container overflow across `/app` Overview and `/app/code-review`.

### Runner Prefetch Precision Fix & Production Container Stack (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **Next.js Prefetch False-Positive Filter (`@probe/runner`):** Added `isBackgroundPrefetch()` (`?_rsc=`, `next-router-prefetch`, `x-nextjs-data`, `purpose: prefetch`) in `detectors.ts` & `scanner.ts` so background link prefetches never trigger false `Slow API request` latency warnings (`9/9` `@probe/runner` tests, verified live `probe scan http://localhost:3000/app`: `reliability 100`, `ui_ux 97`, `security 100`, `seo_a11y 100`, `7` pages crawled, `18` bot actions, `0` RSC false positives).
- **Container Stack & CLI Distribution (`infrastructure/docker/*`, `@probe/cli`):** Added `Dockerfile.web` and `docker-compose.yml` (Redis + Next.js Web + bounded Playwright Worker) and verified `npm pack --dry-run --workspace=@probe/cli` (`probe-cli-0.1.0.tgz`, `16.5 kB`, 10 files).

### Overview Performance Bottleneck & Mobile Tap Fix (`87 → 100/100` — 2026-12-15)
- **Single-Query Findings & Health Cache (`store.ts`, `/api/findings/recent`, `/api/health`, `queries.ts`, `/app`):**
  - Replaced 5 parallel `/api/runs/:id/report` fetches on `/app` Overview with a single batched Drizzle join `listRecentFindings(12)` (`GET /api/findings/recent` + `useRecentFindings()` + 30s read cache).
  - Eliminated redundant sequential `pingDatabase()` round-trip in `/api/health` (using `getUsageSummary()` directly to prove Neon connectivity).
  - Enlarged all `/app` Overview & PrecisionShell tablet/mobile interactive targets to `>= 44px` (`h-11` / `min-h-11` / `size-11`).
- **Verified Before/After Score Jump (`node packages/cli/dist/index.js scan http://localhost:3000/app --local-only --no-ai`):**
  - Overall Score: **`87 → 100 / 100`** (`performance 40 → 100`, `ui_ux 97 → 100`, `reliability 100`, `security 100`, `seo_a11y 100`)
  - Issues: **`7 → 0`** • Audit Duration: **`24.2s → 11.1s`** across `7` crawled pages & `18` bot clicks (`0` dead buttons).
  - `typecheck` passed across all **10 workspaces**, **36/36** Vitest tests passed, `next build` compiled cleanly (**31 routes**).

### Remote Cloud Run / Docker Worker HTTP Microservice (`apps/worker`, `live-runner.ts`, `vercel.json` — 2026-12-15)
- **Isolated HTTP/NDJSON Streaming Worker (`apps/worker`):** Added `startWorkerHttpServer()` exposing `GET /health` & `POST /execute` (timing-safe Bearer `PROBE_WORKER_SECRET`, 256 KB cap, real-time NDJSON progress streaming, `--serve` / `PROBE_WORKER_SERVER=1` activation, graceful `SIGINT`/`SIGTERM` shutdown).
- **Remote Web Dispatch & Hosting Config (`live-runner.ts`, `infrastructure/docker/*`, `apps/web/vercel.json`, `.env.example`):**
  - Updated `dispatchCloudRun()` to stream jobs cleanly from `PROBE_WORKER_URL` when set (falling back to local `BoundedWorkerPool` when unset).
  - Updated `Dockerfile.worker` (`--serve` on `8080`), `docker-compose.yml` (`PROBE_WORKER_URL: http://worker:8080`), and added `apps/web/vercel.json`.
  - Verified: `10/10` workspaces `typecheck`, **37/37** Vitest tests (`@probe/worker` 4/4 including live HTTP `/health` + `401`/`400` checks), `next build` (**31 routes**), and live `node apps/worker/dist/index.js --serve` `/health` returning `200`.

### Google Cloud Run CI/CD, HTTP NDJSON Worker E2E & Documentation (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **GCP Cloud Run Pipeline (`infrastructure/gcp/*`):** Added `cloudbuild.worker.yaml` (Artifact Registry + managed Cloud Run deployment with `2Gi` RAM, `2` vCPU, concurrency `3`, timeout `300s`) and `deploy-worker.md` step-by-step setup guide.
- **Documentation & Launch Kit (`README.md`, `docs/LAUNCH_KIT_DEC26.md`):** Updated `README.md` for all 4 Probe surfaces (`Web`, `Windows Desktop`, `Localhost CLI`, `Code Reviewer`) and refreshed `LAUNCH_KIT_DEC26.md` with verified `87 → 100/100` workspace metrics.
- **Verified Green:** `10/10` workspaces `typecheck` passed, **38/38** Vitest tests passed (`@probe/worker` 5/5 including live Playwright HTTP NDJSON streaming `/execute` E2E in `2782ms`), and live `GET /api/health` returned `ok: true` (`database: connected`).

### Phase 7 Pre-Beta Audits & Launch Tracker Sync (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **Interactive Tracker Sync (`docs/tracker.html`):** Synced Days 1–9 (`probe_dec26_tracker_v3`) to match verified shipped milestones across Web, Engine, CLI, Code Reviewer, Windows Desktop (`Probe-Setup-0.1.0.exe`), Shareable Scorecard + Badges, Visual Diff Slider, and `@probe/worker` Cloud Run microservice; Days 10–12 track remaining PR merge, cloud deployment, `@probe/cli` npm publish, beta testing, and Launch Day actions. Verified inline JS syntax compiles cleanly with `vm.Script`.
- **Live External Safe Mode Beta Audits (`@probe/cli`):**
  - `https://example.com` (`--no-ai`): **95 / 100** (`reliability 100, ui_ux 100, performance 100, security 71, seo_a11y 94`), `10.3s`, `7` verified findings (`100%` precision against raw HTML + response headers).
  - `https://portfoliobhavinash.vercel.app/` (`--no-ai`): **79 / 100** (`reliability 50, ui_ux 87, performance 100, security 81, seo_a11y 100`), `32.3s` initially flagged `7` dead buttons due to scroll-shifted control signatures and navbar links navigating mid-page.

### Explorer Precision Fix & Re-Verification (PR `feat/windows-desktop-and-code-review` — 2026-12-15)
- **Root Cause & Fix (`packages/runner/src/scanner.ts`, `packages/runner/src/scanner.e2e.test.ts`):**
  - Replaced volatile pixel-coordinate click signatures (`r.top / 10`) with normalized `(pathname|tag|label|nth)` signatures so layout shifts and scrolls never trigger duplicate re-clicks on the same control.
  - Added scroll deltas (`window.scrollY`/`scrollX` + inner scroll container `scrollTop` sum), `innerText` FNV-1a `textHash`, stateful `classHash` (`className`, `aria-*`, `data-state`, `hidden`, `open`), and `alreadyActive` guards so smooth-scroll buttons, CSS class toggles, text swaps, and already-selected tabs are not falsely flagged as dead controls.
  - Prioritized in-page interactive controls (`button`, `[role="button"]`, `[role="tab"]`, `summary`) ahead of internal `<a>` links and deduplicated `visitedNavTargets` so shared navbar brand links do not yank the bot off sub-routes.
- **Verified Green:**
  - `10/10` workspaces `typecheck` passed and **38/38** Vitest tests passed (`@probe/runner` E2E explicitly verified `Active Tab`, `Toggle Style`, and `Jump Down` scroll button are not falsely flagged while `Broken Save Button` is still caught).
  - Re-running `node packages/cli/dist/index.js scan https://portfoliobhavinash.vercel.app --no-ai` jumped cleanly from `79/100` (`7` dead-button false positives) to **88 / 100** (`reliability 80`, `30.9s`, zero duplicate section/navbar clicks).

### Cloud Run & Vercel Deployment Build Hardening (PR `feat/windows-desktop-and-code-review` — 2026-12-16)
- **Root `.dockerignore`:** Added `.dockerignore` excluding `node_modules`, `.next`, `dist`, `dist-win` (Windows installer binary), `.git`, and `.env*` files so `gcloud builds submit` never uploads local secrets or ~1GB+ build caches.
- **Multi-stage Worker Image (`infrastructure/docker/Dockerfile.worker`):** Replaced single-stage `npm ci --omit=dev && npm run build` (which lacked `typescript`) with a Node 22 builder stage compiling `@probe/schemas`, `@probe/runner`, `@probe/scoring`, `@probe/ai`, and `@probe/worker` into `dist/`, followed by a lean `mcr.microsoft.com/playwright:v1.51.0-noble` runtime stage scoped via `--workspace` flags and non-root `USER pwuser`.
- **Docker Web & Vercel Monorepo Build (`infrastructure/docker/Dockerfile.web`, `apps/web/vercel.json`):** Scoped `Dockerfile.web` workspace installs (skipping Electron `@probe/desktop`) and added `vercel.json` `buildCommand` to pre-compile the 7 workspace packages before `next build`.
- **Verified Green:** Executed exact `apps/web/vercel.json` monorepo build + `next build` (**31 routes**), `10/10` workspaces `typecheck`, and **38/38** Vitest tests after final edit.

### Phase 7 Multi-Site Precision Audits, Overlap Fix & Desktop Rebuild (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **Live Safe Mode Beta Audits (`@probe/cli`):**
  - `https://httpbin.org/html`: **95 / 100** (`10.7s`, `1` page, `6` accurate security/SEO findings).
  - `https://news.ycombinator.com`: Initially `83 / 100` (`ui_ux 37`) with `5` false-positive inline wrapped-link overlaps and `5` repeated clicks on `past`.
  - `https://orm.drizzle.team`: **59 / 100** (hard score cap, `14.1s`, `6` pages, `12` bot actions) — caught **2 real uncaught JS crashes** (`Identifier 'toggleBurgerMenu'` and `Identifier 'changeNpmTab'` redeclaration errors) plus real mobile/tablet overlapping controls (`"How to upgrade?" & "Talk to creator"`).
- **Scanner Fixes (`packages/runner/src/scanner.ts`, `packages/runner/src/scanner.e2e.test.ts`):**
  - Switched `inspectViewportDom()` overlap detection from coarse `getBoundingClientRect()` to per-line `getClientRects()` so wrapped inline `<a>` links are never falsely flagged while genuinely overlapping controls remain caught (verified in Chromium E2E test + live Drizzle re-audit).
  - Recorded both clicked link `href` destination and final landed `page.url()` in `visitedNavTargets` to stop repeated clicks on navbar links like HN's `past`.
  - Re-audited `https://news.ycombinator.com`: jumped from `83 / 100` to **96 / 100** (`ui_ux 87`, `11` pages crawled, `10.3s`, `5/5` exact findings, zero false-positive overlaps or repeated `past` clicks).
- **Rebuilt Downstream Packages & Windows Installer:** Rebuilt `@probe/cli`, `@probe/worker`, and `@probe/desktop` (`apps/desktop/dist-win/Probe-Setup-0.1.0.exe`, `88,974,309` bytes, `2026-12-20`) bundling the updated `@probe/runner`.

### 6-Agent Colored Cursor Swarm & Paused Security Checks (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **Root Cause Fixed:** Previous `/app/live` multi-agent grid dispatched 7 duplicate full `runProbeScan()` browser runs, so every tab rendered identical progress and defaulted to `Single` view.
- **Shared 6-Agent Swarm Engine (`packages/runner`, `packages/scoring`, `apps/worker`, `apps/web/src/lib/server/live-runner.ts`):**
  - Defined 6 distinct color-coded specialist agents (`explorer` `#4E5BFF`, `clicker` `#84CC16`, `forms` `#F59E0B`, `layout` `#06B6D4`, `network` `#F43F5E`, `a11y` `#A855F7`) running cleanly on **one shared Chromium viewport** with per-agent coordinates (`cursors[]`), `agentLogs`, and `agentFindings` streamed over SSE.
  - Added `skipSecurity` option (defaulting to `true` in `POST /api/runs` per founder direction to pause security checks for now); `@probe/scoring` marks `security` honestly as `not_tested` (`Security checks paused for this run.`).
- **Live Swarm UI (`apps/web/src/app/app/live/page.tsx`):**
  - Hid the `Single` view toggle entirely; `/app/live` always renders the **6-Agent Live Swarm** with all 6 colored SVG pointer cursors, fading coordinate trails, click/alert ripple rings, interactive color legend pills, a `Security paused` badge, and a 3×2 agent card grid wired to a unique per-agent Spotlight Inspector.
- **Verified Green & Visually Checked:**
  - `npm run build` passed across `@probe/schemas`, `@probe/runner`, `@probe/scoring`, `@probe/worker`, `@probe/cli`, and `@probe/web` (**31 routes**).
  - `10/10` workspaces `typecheck` passed and **38/38** Vitest tests passed.
  - Verified live in browser at `http://localhost:3000/app/live?url=https%3A%2F%2Form.drizzle.team&maxPages=2&maxActions=8&skipAi=1`: confirmed `Single` toggle absent, `Security paused` badge visible, all 6 colored cursors live over one viewport, distinct per-agent traces (`Explorer` 1 log, `Clicker` 6 logs, `Forms` 0 logs, `Layout` 4 logs / 2 overlaps, `Errors` 2 logs / 1 crash, `A11y` 2 logs / 1 note), 0 Probe console errors, and `/app/reports/run_870242b5da9ffe90` displaying **Security: Not Tested**.

### Option B Consolidated Sidebar, Live Swarm Upgrades & Desktop Rebuild (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **Option B Slim 4-Link Sidebar (`apps/web/src/components/probe/precision-shell.tsx`):**
  - Shrunk desktop sidebar from `248px` (7 stacked links) to `216px` / `68px` with **4 core destinations**: `Home`, `Swarm`, `Runs`, `Code`, plus a compact **Settings** gear icon in the footer row.
  - Added automatic **segmented hub tabs** inside `PrecisionShell` (`Scan History | Projects` under `Runs`, `Code Review | CLI & Code Fixer` under `Code`), kept all destinations + URL launcher in `⌘K`, removed the redundant active-run sidebar card, and added a bottom-right **Floating Mini-Swarm Pill** with 6 pulsing colored dots.
- **Upgraded 6-Agent Live Swarm UI (`apps/web/src/app/app/live/page.tsx`):**
  - Added **Replay Scrubber** (`Play`/`Pause` + `Slider` over recorded live frames & cursor snapshots), **War Room Live Feed** (color-coded clickable bot ticker), **Heatmap overlay toggle**, **HoverCards** on all 6 agent legend pills, **draggable native vertical split handle** (avoiding `react-resizable-panels` v4 React 19.2 `Activity` import mismatch), **live Sonner bug toasts** with `Inspect` jump, **edge-aware cursor pill flipping** (`right-4` past `62%` X), compact single-row toolbar, and Forms idle clarity.
- **Rebuilt Windows Desktop Installer (`apps/desktop/dist-win/Probe-Setup-0.1.0.exe`):** Rebuilt (`88,983,753` bytes, `2026-12-20 15:50:39`, `dist/main.cjs` `234.6kb`) bundling the latest 6-agent swarm `@probe/runner` and `skipSecurity` scoring.

### Smart Forms Audit, Bug Spotlights & War Room Filtering (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **Engine Upgrades (`packages/runner/src/types.ts`, `packages/runner/src/scanner.ts`):**
  - Extended `AgentFindingEvent` with `detail`, `x`, and `y` coordinates so live findings carry real DOM coordinates and error stack summaries.
  - Upgraded the **Forms** agent to audit all visible form inputs for accessible labels (`label[for]`, `aria-label`, `placeholder`) and detect modal/command search triggers (e.g., Drizzle's `SearchK`), eliminating silent idle `0 probes` states.
  - Attached real `pageerror` / console error details to `Errors` click-crash findings and coordinate deltas to `Clicker` dead-button findings.
- **UI Upgrades (`apps/web/src/app/app/live/page.tsx`, `apps/web/src/app/app/page.tsx`):**
  - Added numbered **Bug Spotlight crosshair reticles** pinned to real `(x, y)` coordinates (`Spotlights` toggle), clickable to focus the owning agent.
  - Displayed live underlying `detail` error text inside the Spotlight Inspector, added one-click **`Copy Summary`** fix brief export, and added **`All | Issues`** filtering on the War Room Feed.
  - Added a compact **6-agent color dot strip** + `Security paused` pill inside the Overview Quick Audit Launcher.
- **Verified Green & Visually Checked:**
  - `npm run build` passed across `@probe/runner`, `@probe/scoring`, `@probe/worker`, `@probe/cli`, and `@probe/web` (**31 routes**).
  - `typecheck` passed across all modified workspaces (`@probe/web` `--incremental false`, `@probe/runner`, `@probe/scoring`, `@probe/worker`, `@probe/cli`, `@probe/desktop`) and **38/38** Vitest tests passed.
  - Visually verified on `http://localhost:3000` (`orm.drizzle.team`): single-row toolbar, zero clipped cursor pills, `Forms` detecting `modal trigger "SearchK"`, `Errors` displaying real `toggleBurgerMenu` redeclaration error detail, `Spotlights 1` crosshair reticle, `Copy Summary`, `War Room Feed` filtered to `Issues`, and **0** browser console errors.

### Multi-Track Bug Timeline, Bug Spotlight Popovers & History Sparkline/Context Menu (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **Live Swarm (`apps/web/src/app/app/live/page.tsx`):**
  - Added **Browserbase/Sentry-style Multi-Track Event Timeline** directly below the Replay slider with clickable color-coded ticks (taller amber/coral ticks on warning/critical bug frames).
  - Upgraded **Bug Spotlight Reticles** into interactive anchored **`Popover`** evidence cards showing severity pill, owning agent, coordinates, full error detail, one-click **`Copy Fix Prompt`**, and **`Inspect`**.
  - Added thin `2px` Vercel-style live top progress micro-bar and dev keyboard shortcuts (`1–6` switch agents, `Space` play/pause replay, `H` heatmap, `S` spotlights, `T` trails).
- **Scan History & Shell (`apps/web/src/app/app/history/page.tsx`, `apps/web/src/components/probe/precision-shell.tsx`):**
  - Added inline SVG **Score Trend Sparkline** to the History toolbar and **Right-Click `ContextMenu`** (`Open Report`, `Re-run 6-Agent Swarm`, `Copy Share Link`, `Select for Compare`, `Delete Run`) on every row.
  - Added Linear-style **`[`** keyboard shortcut to collapse/expand the slim sidebar.
- **Verified Green & Visually Checked:** `next build` (**31 routes**) + `tsc --noEmit --incremental false` passed cleanly; visually verified both Light and Dark mode at `1440×900` on `http://localhost:3000` (`History` sparkline & 5-item context menu, `[` collapse `216px ↔ 68px`, `11` timeline ticks, open Dark-mode Bug Spotlight Popover with `CRITICAL` `toggleBurgerMenu` error + `Copy Fix Prompt`, **0** console errors).

### Code Review Studio Gutters, Report Projected Score Triage & Live Demo CTA (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **Code Review Studio (`apps/web/src/app/app/code-review/page.tsx`):** Added drag-and-drop file loading (max 250KB into snippet mode), **line-numbered inline issue gutters** highlighting flagged lines with clickable inline **`Copy Fix`** cards, and **`J`/`K`/`C`** keyboard triage.
- **Report Inspector (`apps/web/src/app/app/reports/[scanId]/page.tsx`):** Added **`Mark Fixed`** triage toggles persisted in `localStorage` (`probe-triage-<scanId>`) with a **live Projected Score pill** applying real `30/25/20/15/10` category weights and critical score-cap logic, plus **`J`/`K`/`X`/`C`** keyboard triage.
- **Live Swarm (`apps/web/src/app/app/live/page.tsx`):** Added one-click **`Try Drizzle Demo`** button on empty state and **Replay speed (`0.5×` | `1×` | `2×`)** toggle.
- **Verified Green & Visually Checked:** `next build` (**31 routes**) + `tsc --noEmit --incremental false` passed; live browser verification (`1440×900`, **0** console errors) confirmed inline issue gutter (`CheckoutCard.tsx` lines 5, 10, 12, 17, 18) + `j` moving focus to line 10, Report `Mark Fixed` jumping `Projected: 59 → 93/100` (and toggling cleanly back to `0 resolved`), and `Try Drizzle Demo` on `/app/live`.

### Category Filters, Unified .patch Export, Next Bug Jump & Final Desktop Rebuild (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **Code Review Studio (`apps/web/src/app/app/code-review/page.tsx`):** Made all 4 category score cards (`Security`, `Reliability`, `Accessibility`, `Maintainability`) clickable filters and added **`Export .patch`** combining all `unifiedDiff` proposals into a downloadable `.patch` file.
- **Live Swarm (`apps/web/src/app/app/live/page.tsx`):** Added **`Next Bug`** jump button (**`N`** shortcut) to hop directly between warning/critical frames on the Multi-Track Timeline, plus **`Export Replay`** downloading a structured `probe-swarm-replay-v1` JSON trace.
- **Final Windows Desktop Installer (`apps/desktop/dist-win/Probe-Setup-0.1.0.exe`):** Rebuilt (`88,988,810` bytes, `2026-12-20 16:19:09`, `dist/main.cjs` `239.2kb`) bundling the latest smart `Forms`, `Bug Spotlight` coordinates, and `error detail` engine.
- **Verified Green:** `next build` (**31 routes**), `tsc --noEmit --incremental false`, and **38/38** Vitest tests passed after final edit.

### Localhost CLI & Code Fixer Fixes (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **Root Causes Diagnosed & Fixed (`apps/web/src/app/app/cli/page.tsx`, `apps/web/src/app/api/cli/session/route.ts`, `apps/web/src/components/probe/precision-shell.tsx`):**
  - Replaced unpublished `npx @probe/cli ...` defaults across `/app/cli` with a default **`local`** tab using the verified working command `node packages/cli/dist/index.js ...` and added an explicit notice that `@probe/cli` is not yet published on npm.
  - Fixed the `machineName` vs `deviceName` mismatch between `/app/cli` and `POST /api/cli/session` (API now accepts both), and added a **`Copy Token`** button once paired.
  - Fixed a real desktop overlap caught by our localhost CLI self-audit (`orm.drizzle.team` row vs Floating Mini-Swarm Pill) by adding bottom clearance (`pb-20`) when the floating pill is displayed.
- **Verified End-to-End:** `POST /api/cli/session` (`create` + `approve`) succeeded with token generation; `node packages/cli/dist/index.js scan http://localhost:3000/app --no-ai --max-actions 4 --max-pages 1 --upload http://localhost:3000` scored **`93/100`** (`15.5s`) and uploaded to Neon PostgreSQL (`/app/reports/cli_f3143d2623ff`); `next build` (**31 routes**) + `tsc --noEmit --incremental false` passed cleanly.

### New Scan Honesty Sync & Launch Tracker v4 (PR `feat/windows-desktop-and-code-review` — 2026-12-20)
- **New Scan & Overview Consistency (`apps/web/src/app/app/new-scan/page.tsx`, `apps/web/src/app/app/page.tsx`):**
  - Updated Local CLI commands in `/app/new-scan` and `/app` from unpublished `npx @probe/cli` to working `node packages/cli/dist/index.js ...`.
  - Marked the `Security` module card in `/app/new-scan` honestly as **`Paused`** (disabled in `safe_cloud`, matching `/app`, `/app/live`, and `Not Tested` in reports).
- **Dec 26 Launch Tracker (`docs/tracker.html` → `probe_dec26_tracker_v4`):** Synced Day 9 with every Dec 20 milestone (`6-Agent Colored Cursor Swarm`, `Option B` slim 4-link sidebar, `Replay Scrubber` + `Multi-Track Timeline`, `Bug Spotlight Popovers`, `Code Review` gutters/filters/`.patch`, `Report Mark Fixed` Projected Score, `localhost` CLI fix, `.dockerignore`/Cloud Run hardening, and rebuilt `Probe-Setup-0.1.0.exe`). Verified inline JS compiles cleanly with `vm.Script`.
- **Verified Green:** `tracker.html v4` syntax check, `next build` (**31 routes**), and `tsc --noEmit --incremental false` passed.

### Landing Mobile Overflow Fix, Social SEO Metadata & Launch Kit Sync (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **Landing Self-Audit & Fix (`apps/web/src/components/probe/landing/live-scan-demo.tsx`, `bento.tsx`, `scroll-story.tsx`):** Fixed real `+93px` horizontal overflow at `390px` mobile (`scrollWidth 483 → 390`, `overflowX: 0px`) caught by Probe's own CLI self-audit by adding `grid-cols-1` / `min-w-0` in `live-scan-demo.tsx` and `bento.tsx`, and `overflow-x-clip` in `scroll-story.tsx`.
- **OpenGraph & Twitter Metadata (`apps/web/src/app/layout.tsx`):** Added `openGraph` (`title`, `description`, `type`, `siteName`) and `twitter` (`summary_large_image`) tags so links shared on X, LinkedIn, Discord, Reddit, and HN render crisp cards.
- **Docs & Launch Kit (`README.md`, `docs/LAUNCH_KIT_DEC26.md`):** Refreshed both with the **6-Agent Colored Cursor Swarm**, **Option B slim sidebar**, **Multi-Track Bug Timeline**, **Bug Spotlight Popovers**, **Code Review gutters/`.patch`**, **Report Projected Score (`59 → 93/100`)**, working local repo CLI commands, and verified `orm.drizzle.team` / `news.ycombinator.com` proof points.
- **Verified Green:** `next build` (**31 routes**), `tsc --noEmit --incremental false`, live Chromium `390px` check (`overflowX: 0px`), and HTML `og:title` + `twitter:card` assertions passed.

### Whisper-Quiet Desktop UX Redesign, Minimal Splash & Local Auth Flow (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **Minimal Native Splash & Seamless Titlebar (`apps/desktop/src/main.ts`):** Replaced the bulky blue splash badge/pulse/verbose copy with a whisper-quiet card displaying only the geometric Probe mark, lowercase `probe` wordmark, tagline, and hairline reveal bar; updated `titleBarOverlay` height to `40px` synced cleanly to Light (`#FFFFFF`) and Dark (`#111827`).
- **First-Time & Signed-Out Auth Gate (`apps/web/src/lib/probe/session.ts`, `apps/web/src/app/auth/page.tsx`):** Added an honest local operator session store (`localStorage`, zero fake OAuth tokens) with Sign in / Sign up / Continue in Local Mode, `usePinnedSites()`, and explicit sign-out redirect back to `/auth`.
- **Whisper-Quiet App Shell (`apps/web/src/components/probe/precision-shell.tsx`, `apps/web/src/app/app/layout.tsx`):**
  - Redesigned into a `240px`/`56px` tinted left sidebar (`Probe ▾` / `Code ▾` mode switcher, search trigger, borderless nav rows `New audit`, `Swarm`, `Code review`, `CLI & local`, `Library`, `Pinned` sites with hover unpin, collapsible `Projects ▸`, **deduplicated unique `Recents`** with subtle right-aligned scores, and operator profile popover with `Sign out`).
  - Added seamless `40px` topbar (collapse, `< >` back/forward, centered `Web URL | Code Review` pill with snappy `100ms` transitions, `⌘K`, theme switcher, settings gear) and wrapped shell in `<Suspense>` for Next.js 15 `useSearchParams()`.
- **Centered Composer Home Canvas (`apps/web/src/app/app/page.tsx`, `apps/web/src/app/app/code-review/page.tsx`):**
  - **Web URL mode:** Serene centered `Ready when you are.` + ONE rounded pill composer (`+` quick popover, URL auto-detect for `localhost` CLI vs public URLs, `6-Agent`/`CLI` chip, circular send arrow) + 1-line real status strip (`24 completed audits · avg 80/100 · Try Drizzle Demo · Open Library →`).
  - **Code Review mode:** Minimal Probe mark + `What should we review?` + bottom-anchored Codex-style composer with floating inset shelf tabs (`This computer | Choose folder | GitHub URL | Paste snippet`; compact `Local | Folder | GitHub | Snippet` on mobile with zero scrollbar) handing drafts cleanly to `/app/code-review` via `sessionStorage`.
- **Whisper-Quiet Settings (`apps/web/src/app/app/settings/page.tsx`):** Streamlined into calm hairline-separated rows (`General`, `AI engines`, `Appearance`, `Privacy & safety`, `Account`, `Data & export`) with active operator profile card, `Switch profile`, and working **`Sign out`** button redirecting to `/auth`.
- **Verified Green & Visually Checked:**
  - `tsc --noEmit --incremental false` (`@probe/web`), `tsc --noEmit` (`@probe/desktop`), `next build` (**all routes, 24/24 static**), and **38/38** Vitest tests passed.
  - Rebuilt Windows installer `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (**`88,988,649` bytes**, `2026-12-21 18:50:49`, `dist/main.cjs` `239.5kb`).
  - Verified live in headless Chromium across `/auth`, `/app` (Web URL & Code Review), sidebar collapse (`240px ↔ 56px`), Light & Dark themes, `Sign out → /auth → Sign up ("Bhavinash")`, `390×844` mobile drawer spacing & single-row Code Review tabs (zero horizontal overflow), deduplicated `Recents` scores, and **0** console errors.

### Reviewer v2: Real TypeScript AST, Single-Request GitHub Tarball, Cross-File Graph & Brutal Verdict UI (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **Whole-Repo GitHub Tarball Streamer (`packages/reviewer/src/github.ts`):**
  - Replaced the old 16-file GitHub REST tree cap with an in-memory pure Node.js POSIX USTAR / PAX / GNU LongLink `.tar.gz` extractor fetching `codeload.github.com/{owner}/{repo}/tar.gz/{ref}` in **1 HTTP request** (zero manual downloads, zero new npm deps, up to **250 source files**).
  - Supports `/tree/` (including slash-containing branch resolution), `/blob/`, `/commit/<sha>`, and `/pull/<n>` PR diff scoping, with strict `25 MB` compressed / `60 MB` decompressed zip-bomb limits, path-traversal (`..`) rejection, symlink/binary skipping, and `.env*` secret exclusion.
  - Verified live against `https://github.com/bhavinash64-cpu/PROBE`: `sourceMode: github_tarball`, **`128 / 214` files scanned** (`truncated: false`, `1` secret template skipped, `59` findings, `53/100`).
- **True TypeScript Compiler API AST Engine (`packages/reviewer/src/ast-analyzer.ts`, `types.ts`):**
  - Promoted `typescript` to `@probe/reviewer` runtime `dependencies` so AST analysis runs identically in Web, CLI, and standalone Windows Desktop `.exe` (`dist/main.cjs 9.8mb`).
  - Added 30+ AST-accurate checks (exact line/column, zero comment/string false positives, multi-line JSX/catch/fetch support): hardcoded secrets (Stripe/OpenRouter/NVIDIA/GitHub/AWS/Slack/Google/Postgres/PEM), client `process.env`, XSS/eval, SQL interpolation, command injection, open redirect, ReDoS regexes, prototype pollution, TLS disabled, weak hash, multi-line empty `catch {}`, React Rules of Hooks violations, `useEffect` listener/timer leaks, unguarded `JSON.parse`, `parseInt` radix, `if (x = y)`, duplicate `switch` cases, loose equality, SSR storage ancestor check (fixing the old `indexOf` bug), multi-line `<img alt>`, icon-only `<button>` labels, clickable `<div>`, giant functions, high cyclomatic complexity, deep nesting, and `@ts-ignore`/`any` tracking.
- **Cross-File Graph & Verdict Engine (`packages/reviewer/src/cross-file.ts`):**
  - Added DFS circular import cycle detector (ignoring runtime-erased `import type`), normalized 8-line duplicate block fingerprinting, Top 5 Hotspot ranking, complexity metrics, and honest evidence-backed `roastSummary`.
- **Self-Roast Real Bugs Fixed on Probe Monorepo (`134` files, `1,397` functions, `~1s`):**
  - Fixed real unguarded `JSON.parse(line)` in `apps/web/src/lib/server/live-runner.ts:159`.
  - Fixed real non-semantic clickable `<div>` in `apps/web/src/app/app/code-review/page.tsx:647` (added `role="button"`, `tabIndex`, `Enter`/`Space` keyboard handler).
  - Fixed stale `npx @probe/cli review .` error copy in `apps/web/src/app/api/code-review/route.ts:98`.
  - Fixed `@ts-ignore` self-match false positive in `ast-analyzer.ts` and `import type` false cycle in `cross-file.ts` (`cycles: 1 → 0`, `tsIgnore: 3 → 1`, `rel-unguarded-json-parse: 1 → 0`, `a11y-clickable-div: 1 → 0`).
- **UI Upgrades (`apps/web/src/app/app/code-review/page.tsx`, `apps/web/src/app/app/new-scan/page.tsx`, `apps/web/src/app/api/runs/route.ts`):**
  - Added **Probe Verdict** Roast Card, honest **Coverage Badge** (`GitHub Tarball` / `GitHub PR Diff` / `Local Disk` / `Snippet`), **Complexity Strip**, clickable **Hotspot Filter Pills**, **`Copy Roast Brief`**, and whole-repo default URL (`https://github.com/bhavinash64-cpu/PROBE`).
  - Raised `POST /api/runs` limits (`maxPages` `25`, `maxActions` `120`) and added **`Quick (~45s)` | `Standard (~2m)` | `Deep Soak (5–10m)`** depth presets in `/app/new-scan`.
- **Verified Green & Visually Checked:**
  - **40/40** Vitest tests passed (`@probe/reviewer` 7/7 including real `.tar.gz` extraction, traversal blocking, AST traps, and cycle detection), `@probe/web` `tsc --noEmit --incremental false`, `next build` (`24/24` static + dynamic routes).
  - Rebuilt Windows installer `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (**`92,934,372` bytes**, `2026-12-21 19:12:31`, bundling full TS AST engine).
  - Live Chromium QA (`http://localhost:3000`, **0** console errors): verified `/app/code-review` (`109/123 seen`, `65/100`, `1,037 fns`, `Max CC: 75`, clickable Hotspot filtering `43 → 5`) and `/app/new-scan` `Deep Soak (5–10m)` (`20` pages / `100` clicks).

### Complete 68/68 Hardcore Engine Pass: Path Traversal, Weak Random, Cookie AST & Deep Soak Telemetry (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **AST Security Completion (`packages/reviewer/src/ast-analyzer.ts`, `reviewer.test.ts`):**
  - Added `sec-path-traversal` (`fs.readFile/writeFile/unlink/rm` with dynamic `path.join`/`path.resolve` lacking containment guard).
  - Added `sec-weak-random` (`Math.random()` inside token/secret/password/session/otp/nonce/auth/csrf contexts, walking full chained call expressions like `Math.random().toString(36).slice(2)`).
  - Added `sec-insecure-cookie` (`cookies.set` missing `httpOnly: true` / `secure: true`).
- **Deep Soak Browser Engine (`packages/runner/src/types.ts`, `scanner.ts`, `packages/scoring/src/index.ts`, `scoring.test.ts`):**
  - Auto-activates `deepSoak` (`timeoutMs: 600_000` / 10 min) when `maxPages >= 15 || maxActions >= 80`.
  - Captures real `deepSoakMetrics`: Chromium JS heap & DOM node growth deltas (SPA memory leaks), duplicate API polling storms (`>= 6×`), console warning bursts (`>= 15`), read-only SSRF-safe broken internal `<a href>` probes, unlabeled visible form inputs, duplicate DOM `id`s, missing `<main>` landmark, stuck `[aria-busy="true"]`/`[role="progressbar"]` spinners, oversized scripts (`>= 500 KB`), and `assertionsExecuted`.
  - Wired all Deep Soak metrics into scored deterministic `Issue` findings with exact `Copy Fix Prompt` payloads in `@probe/scoring`.
- **Verified Green:** **42/42** Vitest tests passed (`@probe/reviewer` 8/8, `@probe/scoring` 9/9, `@probe/runner` 9/9, `@probe/worker` 5/5, `@probe/cli` 3/3, `@probe/schemas` 8/8) and live Chromium self-scan of `http://localhost:3000/app` scored **`99/100`** in `7.0s` (`0` dead buttons, `0` unlabeled inputs, `0` duplicate IDs, `0` broken links, `0` stuck spinners, `1` polish note for mobile tap targets).

### Deep Telemetry Report Strip & Live Swarm Modularization (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **Persisted Deep Telemetry (`packages/schemas/src/index.ts`, `packages/scoring/src/index.ts`, `apps/web/src/app/app/reports/[scanId]/page.tsx`):**
  - Added optional `DeepSoakMetricsSchema` to `AuditReportSchema` (keeping older Neon PG reports 100% compatible) and attached `evidence.deepSoakMetrics` in `normalizeAndScore()`.
  - Added a clean single-row **Deep Telemetry** strip directly under the 5 weighted category cards inside `/app/reports/[scanId]` displaying `Assertions`, `JS Heap Δ`, `DOM Δ`, `Broken links`, `Polling storms`, `Unlabeled inputs`, `Dup IDs`, `Stuck spinners`, and `Missing <main>`.
- **Hotspot Refactor (`apps/web/src/components/probe/live/*`, `apps/web/src/app/app/live/page.tsx`):**
  - Extracted `types.ts`, `swarm-inspector.tsx`, and `swarm-grid.tsx` out of `live/page.tsx` (`-343` lines total; `LiveScanInner` dropped from **`1,490L / CC 75`** → **`1,271L / CC 66`**, removing it from #1 hotspot in `apps/web`).
  - Converted War Room Feed clickable `<li>` items into semantic keyboard-accessible `<button>` elements.
- **Verified Green & Visually Checked:**
  - Rebuilt `@probe/schemas`, `@probe/scoring`, `@probe/worker`, `@probe/cli`, `@probe/web` (`next build`, `24/24` static + dynamic routes), and `Probe-Setup-0.1.0.exe` (**`92,937,844` bytes**, `2026-12-21 19:28:44`).
  - **42/42** Vitest tests passed.
  - Real CLI scan uploaded to Neon PG (`/app/reports/cli_3299a0001711`, **`95/100`**); verified visually in headless Chromium (`0` console errors): **Deep Telemetry** (`Assertions: 29`, `JS Heap Δ: +0 MB`, `DOM Δ: +49`, `Broken links: 0`, `Polling storms: 0`, `Unlabeled inputs: 0`, `Dup IDs: 0`, `Stuck spinners: 0`) + refactored `/app/live` 6-agent grid.

### r1/r2 Reference Audit, Pricing, Quotas, Spending & `/api/health` Cache (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **Visual Audit of `temp(reference) delete at last/r1` & `r2`:** Directly inspected `10424`–`10431` (`r1`) and `10440`, `10458`–`10468` (`r2`) — extracted the clean `Plan & billing` grouped card (`10459`), `Spending` hero metric + `Spend | Tokens | Runs` + `Export CSV` (`10465`), bottom profile `Plan & billing` entry (`10428`), and compact `% used` meter (`10440`).
- **Central Plans & Real Metering (`apps/web/src/lib/probe/plans.ts`):** Defined `Free ($0)`, `Pro ($19/mo · $15 annual)`, and `Team ($49/mo · $39 annual)` matching `docs/PRD.md`, exact `SYSTEM_RATE_LIMITS` table, `useSelectedPlan()` preview toggle (honestly labeled preview — zero fake charges), and `computeWorkspaceUsage()` reading real Neon PG runs, compute seconds, and AI tokens.
- **Dedicated `/app/billing` Page (`apps/web/src/app/app/billing/page.tsx`):** Added `Monthly | Annual (-21%)` toggle, live `Spend | Tokens | Runs` hero meter + `Export CSV`, 3 real quota progress bars (`Cloud browser runs`, `Local CLI runs`, `AI tokens`), provider/mode breakdown rows, 3-tier comparison cards, hard rate-limit/safety table, and concise FAQ.
- **Settings & Shell Integration (`apps/web/src/app/app/settings/page.tsx`, `precision-shell.tsx`):** Added `Spending & usage` and `Plan & billing` tabs inside Settings, plus a `Plan & billing` row with live mini `% used` quota bar inside the bottom Operator Profile menu and `⌘K` Command Palette.
- **Engine & Quota Performance (`apps/web/src/app/api/health/route.ts`, `apps/web/src/app/api/runs/route.ts`):**
  - Added a 15-second in-memory response cache to `GET /api/health` (eliminating the `1,628ms` Neon round-trip flagged by Probe's own self-audit).
  - Added `X-Probe-RateLimit: 20/min` & `X-Probe-Plan` headers plus optional opt-in `PROBE_ENFORCE_QUOTA=1` + `PROBE_MONTHLY_RUN_LIMIT` enforcement in `POST /api/runs`.
- **Verification note:** Skipped Vitest/browser test runs per user request; verified strictly via `@probe/web` `tsc --noEmit --incremental false` and `next build`.

### Runner DOM Probes Extraction & r2 Settings Completion (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **Engine Modularization (`packages/runner/src/dom-probes.ts`, `packages/runner/src/scanner.ts`):** Extracted `waitForDomStability`, `syncSwarmCursorsDom`, `removeBotCursor`, `captureFrame`, `inspectViewportDom`, and `runDeepDomAudit` out of `scanner.ts` (`-245` lines, zero behavior change, cleaner engine architecture).
- **Remaining r2 Settings Tabs (`apps/web/src/lib/probe/preferences.ts`, `apps/web/src/app/app/settings/page.tsx`):**
  - Added **`Devices & CLI`** tab (detects live `Desktop v0.1.0` vs `Web` runtime, links to CLI pairing, references `Probe-Setup-0.1.0.exe`).
  - Added **`Features`** tab (`Live bug toast notifications`, `Probe Verdict roast summary`, `Generate unified .patch diffs`, `Keyboard shortcut hints` persisted in `localStorage`).
  - Added **`Check again`** refresh action inside **`AI engines`** wired to cached `GET /api/health`.
- **Verification note:** Skipped Vitest/browser tests per user instruction.

### Live Feature Toggle Wiring & Updated Windows Installer (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **Zero Dead Switches (`live/page.tsx`, `code-review/page.tsx`, `reports/[scanId]/page.tsx`):**
  - `prefs.liveBugToasts` now actually gates live Sonner bug toast notifications during 6-agent swarm runs.
  - `prefs.autoExpandRoast` now actually controls visibility of the **Probe Verdict** roast summary card in Code Review.
  - `prefs.includeUnifiedDiffs` now actually toggles the **`Export .patch`** unified diff control in Code Review.
  - `prefs.showShortcutHints` now actually toggles inline `J/K/X/C` keyboard shortcut hints across Code Review and Scan Reports.
- **Rebuilt Windows Desktop Installer (`apps/desktop/dist-win/Probe-Setup-0.1.0.exe`):** Bundled the extracted `@probe/runner` `dom-probes` engine along with `@probe/reviewer` v2 AST + GitHub tarball streaming and persisted `deepSoakMetrics` schema.
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified via `@probe/web` `tsc --noEmit --incremental false`, `next build`, and `electron-builder` packaging.

### Signature Probe Diagnostic Target Bay (PR `feat/windows-desktop-and-code-review` — 2026-12-21)
- **Original Brand Launcher (`apps/web/src/components/probe/target-bay.tsx`, `apps/web/src/app/app/page.tsx`):**
  - Replaced the generic ChatGPT-style input box with **Probe's own Diagnostic Target Bay** — four geometric corner-scanning brackets that lock into Electric Indigo on focus/target acquisition, paired with **`Lock a target. Find what breaks.`**
  - Real-time auto-detection morphs the badge, icon, CTA, and pre-flight checklist strip across 5 target classes: **`WEB TARGET`**, **`LOCALHOST`**, **`GITHUB TARBALL`**, **`PR DIFF`**, and **`CODE SNIPPET`**.
  - Added one-click clipboard **`Paste`**, inline **`Quick (~45s) | Standard (~2m) | Deep Soak (5–10m)`** depth chips, dynamic `[✓]` readiness strip, copyable zero-tunnel CLI drawer for localhost targets, and real Neon PG **Quick aim** target pills with score dots.
- **Original Focused Sidebar (`apps/web/src/components/probe/precision-shell.tsx`):**
  - Hid `Swarm`, `Code review`, and `CLI & local` from the primary left rail (still fully accessible via `Target Bay`, `Probe ▾`, and `⌘K`), replacing them with **`Target Bay`**, **`Compare`** (Before/After diffs), **`Library`**, and **`Plan & quotas`**.
  - Added a real-data **`HEALTH PULSE`** mini-card displaying the workspace average score and color-coded 8-bar trajectory sparkline from Neon PostgreSQL.
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified via `@probe/web` `tsc --noEmit --incremental false` and `next build`.

### True Black Dark Theme, Working Compare Route, Highlighted Nav, Simple Billing & Probe Mode Switcher (PR `feat/windows-desktop-and-code-review` — 2026-12-22)
- **Fixed `Compare` Tab (`apps/web/src/app/app/history/page.tsx`):** Wired `?tab=compare` to auto-select the two latest completed runs (preferring same target URL) and immediately open the Before/After diff comparison dialog.
- **Hidden `Health pulse` & Crisp Active Highlights (`apps/web/src/components/probe/precision-shell.tsx`):**
  - Removed the `Health pulse` card from the sidebar per user direction.
  - Added unmistakable active states across `Target Bay`, `Compare`, `Library`, and `Plan & quotas` (solid `bg-sidebar-accent`, semibold text, `2.5px` Electric Indigo left rail marker, and indigo icon).
  - Replaced the ChatGPT-like top-center gray pill toggle (`Web URL | Code Review`) with Probe's own monospace underline switcher (`TARGET | CODE STUDIO` with a `2px` Electric Indigo bottom bar).
- **Simplified `Plan & quotas` (`apps/web/src/app/app/billing/page.tsx`):** Stripped bloat down to one crisp live usage strip (`Cloud runs`, `CLI runs`, `AI tokens`, `Est. $`, `CSV`), 3 tight plan cards (`Free $0`, `Pro $19`, `Team $49` with 4 bullets each), and a compact 4-row runtime limits list.
- **True Black Dark Theme (`apps/web/src/app/globals.css`, `apps/desktop/src/main.ts`):** Replaced navy-blue dark surfaces (`#0B0F17`/`#111827`) with neutral carbon black (`#000000` bg, `#050505` sidebar, `#0A0A0A` cards/titlebar, `#141414` elevated, `#242424` borders, `#EDEDED` text) — synced to the native Windows `.exe` `titleBarOverlay`.
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified via `@probe/web` `tsc`, `next build`, and `electron-builder` packaging.

### Site Brain & Ultra-Core Visual Depth Engine (PR `feat/windows-desktop-and-code-review` — 2026-12-22)
- **Site Intent Brain & Safe Playbooks (`packages/runner/src/site-brain.ts`):**
  - Classifies targets across **10 archetypes** (`video_search_platform`, `search_directory`, `ecommerce_store`, `docs_knowledge`, `social_community`, `saas_marketing`, `web_app_dashboard`, `portfolio_creative`, `auth_gate`, `generic_web`) with confidence scores, detected DOM cues, `purpose`, tailored `playbookSteps`, and honest `emptyInitialReason` explanations (e.g., explaining why YouTube/search-first sites look sparse in unpersonalized headless sessions).
  - Runs safe, non-destructive pre-plans (`executeSitePlaybook()`) on search-first sites like YouTube by filling a harmless query (`"lofi music"` / `"typescript"` / `"demo"`), pressing Enter, waiting for result hydration, and recording card counts before subsequent visual/layout/error sweeps inspect real results.
- **Ultra-Core Visual Depth Auditor (`packages/runner/src/visual-depth.ts`):**
  - **Logo Verification & Sizing:** Detects brand `<img>`/`<svg>` logos in headers/navs and flags broken loads, tiny marks (`<14px`), oversized headers (`>96px`), blurry low-DPI rasters, and stretched aspect ratios (`>20%` skew).
  - **Typography & Contrast:** Audits font family sprawl (`>=5` families), `H1/H2/body/min` sizing, inverted heading hierarchy, tiny unreadable text (`<10.5px`), cramped line-height (`<1.18`), overlong reading measure (`>62× fs`), exact **WCAG AA relative luminance contrast** (`4.5:1` normal / `3.0:1` large) with samples, and **mobile iOS `<16px` input auto-zoom traps**.
  - **Image Sizing:** Flags distorted aspect ratios (`>25%` skew without `object-fit: cover/contain/scale-down`), blurry upscales, and oversized rasters (`>=1000px` native rendered `<35%` wide).
- **Full-Stack Wiring (`runner` → `schemas` → `scoring` → `reports`):**
  - Exported and wired `siteIntelligence` and `visualDepth` across `packages/runner/src/{types,index,scanner}.ts`, optional backwards-compatible Zod schemas in `packages/schemas/src/index.ts`, deterministic `Issue` + `Copy Fix Prompt` generation in `packages/scoring/src/index.ts`, and a true-black compatible **Site Brain & Visual Depth** panel + Markdown export summary in `apps/web/src/app/app/reports/[scanId]/page.tsx`.
- **Rebuilt & Verified:**
  - All 5 workspace packages (`@probe/schemas`, `@probe/runner`, `@probe/scoring`, `@probe/worker`, `@probe/cli`) built cleanly; `@probe/web` passed `tsc --noEmit --incremental false` and `next build` (`25/25` routes, `/app/reports/[scanId]` `14.6 kB`).
  - Rebuilt Windows installer `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,952,069` bytes, `22-12-2026 18:36:58`).
- **Verification note:** Skipped Vitest/browser tests per user instruction ("better dont run test"); verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Security Hardening, 9 New Deep Detectors & Report UI Upgrade (PR `feat/windows-desktop-and-code-review` — 2026-12-22)
- **Tightened Security Boundaries:**
  - **SSRF & IPv6 guard (`packages/schemas/src/url-guard.ts`):** Stripped trailing dots (`localhost.`, `metadata.google.internal.`), blocked expanded IPv6 loopback/unspecified, `fe80::/10` (`fe[89ab]`), AWS EC2 IMDSv6 (`fd00:ec2::254`), decimal & hex IPv4-mapped IPv6 (`::ffff:7f00:1`, `::ffff:a9fe:a9fe`), and reserved RFC TEST-NET/benchmark ranges (`192.0.2.0/24`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `240.0.0.0/4`).
  - **Electron Desktop IPC & navigation isolation (`apps/desktop/src/main.ts`):** Added `assertTrustedIpcSender()` on privileged IPC handlers (`set-server-url`, `pick-folder`, `code-review`, `local-scan`), exact-origin matching (fixing `.startsWith()` prefix bypass), `will-navigate` confinement, `setPermissionRequestHandler` default-deny, `webSecurity: true`, SSRF validation on saved server URL, and `maxPages`/`maxActions` clamping.
  - **Web & API hardening (`next.config.ts`, `badge.svg/route.ts`, `cli/telemetry/route.ts`, `code-review/route.ts`, `runs/route.ts`):** Added `poweredByHeader: false`, HSTS, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-DNS-Prefetch-Control: off`, removed `'unsafe-eval'` from production CSP, added `nosniff` + script-blocking CSP on `badge.svg`, bounded CLI screenshot uploads (max 6, strict JPEG/PNG/WebP MIME rejecting SVG XSS, `<=3.5MB` base64), rate-limited snippet reviews + rejected proxied/system-root local directory scans, and enabled passive security checks by default (`skipSecurity: false` unless explicitly opted out).
- **Expanded Engine & Scoring (`detectors.ts`, `dom-probes.ts`, `types.ts`, `scanner.ts`, `schemas`, `scoring`):**
  - **Headers & Secrets:** Added `Permissions-Policy`, `Cross-Origin-Opener-Policy`, weak CSP detection (`'unsafe-eval'` / wildcard `*` in `script-src`), and 6 new secret rules (`OpenRouter`, `NVIDIA NIM`, `PEM Private Key`, `SendGrid`, `GitHub Fine-Grained PAT`, and `Google Client API Key` classified as `public_client_key`).
  - **9 New Deep DOM/Security/Perf/A11y Probes:** Reverse tabnabbing (`target="_blank"` missing `rel="noopener"`), plaintext HTTP form actions on HTTPS origins, missing `<html lang>`, missing `<meta name="viewport">`, disabled pinch-to-zoom (`user-scalable=no` / `maximum-scale=1`), `<form> <button>` missing explicit `type`, giant inline SVGs (`>250` primitives), below-the-fold images missing `loading="lazy"`, and oversized sticky/fixed headers (`>22%` viewport height).
- **UI Upgrades (`reports/[scanId]/page.tsx`, `target-bay.tsx`):**
  - Added **Security Posture badge** (`Hardened` / `Needs Hardening` / `At Risk` / `Paused`), proportional **Critical/Warning/Polish severity bar**, and new telemetry pills in Deep Telemetry; updated external report link to `rel="noopener noreferrer"`.
  - Updated Target Bay web readiness pills to reflect `Site Brain`, `Security Audit`, `Visual Depth`, and `SSRF Guard`.
- **Rebuilt & Verified:**
  - All 5 workspace packages (`@probe/schemas`, `@probe/runner`, `@probe/scoring`, `@probe/worker`, `@probe/cli`), `@probe/web` `tsc --noEmit --incremental false`, and `next build` (`25/25` routes, `/app/reports/[scanId]` `15.3 kB`) passed with zero errors.
  - Rebuilt Windows installer `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,960,337` bytes, `22-12-2026 18:43:58`).
- **Verification note:** Skipped Vitest/browser tests per user instruction ("better dont run test"); verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Core Engine Precision, Memory Hygiene & Grounded AI Critic Upgrade (PR `feat/windows-desktop-and-code-review` — 2026-12-22)
- **Scanner Accuracy & Memory Hygiene (`packages/runner/src/scanner.ts`, `packages/runner/src/dom-probes.ts`, `packages/runner/src/site-brain.ts`):**
  - Switched `requestStart` from `Map<string, number>` to `WeakMap<object, number>` keyed by the exact Playwright `Request` instance (eliminating concurrent timestamp collisions and memory retention during Deep Soak runs).
  - Filtered `net::ERR_BLOCKED_BY_CLIENT` so Probe's own SSRF/mutation firewall aborts no longer inflate false-positive network failure counts.
  - Added exact HTTP `redirectHops` chain tracking on entry navigations (`>=3` hops flagged as Performance warning).
  - Added `outlineNoneControls` (inline `outline: none` without shadow fallback — WCAG 2.4.7) and `blockingOverlayDetected` (fixed/modal cookie or promo overlay covering `>28%` viewport area).
  - Added consent-wall recognition (`consent.youtube.com` / `consent.google.com`) and developer-platform classification (`github.com`, `gitlab.com`, `bitbucket.org`, `npmjs.com`) in `site-brain.ts`.
- **Scoring Integrity & Schema (`packages/schemas/src/index.ts`, `packages/scoring/src/index.ts`):**
  - Deduplicated `brokenImages` across all viewports (so 1 broken image across 3 viewports deducts `-10` once instead of `-30`).
  - Capped `heavyAssets` polish deductions at `-15` total to prevent oversized media lists from distorting Performance scores.
  - Added deterministic issues + `Copy Fix Prompt` for excessive `redirectHops`, `outlineNoneControls`, `blockingOverlayDetected`, and relative `og:image` URLs.
- **Worker, Live-Runner & Grounded AI Critic (`packages/ai/src/index.ts`, `apps/worker/src/index.ts`, `apps/web/src/lib/server/live-runner.ts`):**
  - Fixed `skipSecurity` default to `false` across `live-runner.ts` and `apps/worker/src/index.ts` (matching `api/runs/route.ts`).
  - Freed `state.lastFrameBase64 = null` in `live-runner.ts` `finally` right after persisting artifacts, and capped `state.recentActions` at 60 entries.
  - Passed `siteArchetype` and measured `visualSummary` (logo box/issues, H1/body px, low contrast, iOS zoom traps) from `apps/worker` into `analyzeScreenshotWithVision`, clamped worker `maxPages`/`maxActions` bounds, and added an HTTP `400` retry fallback stripping `response_format` for OpenRouter vision models.
- **Report UI (`apps/web/src/app/app/reports/[scanId]/page.tsx`):** Surfaced `Redirects`, `No focus ring`, and `Blocking overlay` pills inside the Deep Telemetry strip.
- **Rebuilt & Verified:**
  - All 6 workspace packages (`@probe/schemas`, `@probe/runner`, `@probe/ai`, `@probe/scoring`, `@probe/worker`, `@probe/cli`), `@probe/web` `tsc --noEmit --incremental false`, and `next build` (`25/25` routes, `/app/reports/[scanId]` `15.4 kB`) passed with zero errors.
  - Rebuilt Windows installer `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,969,488` bytes, `22-12-2026 18:49:58`).
- **Verification note:** Skipped Vitest/browser tests per user instruction ("better dont run test"); verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### 3-Lane Engineering Rail, 6-Tab Grouped Sidebar & Live Fixes / Agents / Automations Tabs (PR `feat/windows-desktop-and-code-review` — 2026-12-22)
- **Probe-Native Navigation Identity (`apps/web/src/components/probe/precision-shell.tsx`):**
  - Replaced `TARGET | CODE STUDIO` with the **3-Lane Engineering Rail (`RUNTIME · STATIC · VERIFY`)** featuring dot reticles (`◉`), `2px` Electric Indigo underline bar, live pulsing status indicator when scans are active, and global **`⌘1` / `⌘2` / `⌘3`** (`Ctrl+1/2/3`) shortcuts.
  - Organized sidebar cleanly into **`DIAGNOSE`** (`Target Bay`, `Fixes`, `Compare`, `Reports`), **`ENGINE`** (`Agents`, `Automations`), and bottom utility (`Plan & quotas`).
- **Shared Persisted Config Store (`apps/web/src/lib/probe/engine-config.ts`):** Added `SWARM_BOT_CATALOG`, `DEPTH_LIMITS`, `CADENCE_SPEC`, `useAgentsConfig()`, and `useAutomations()` persisted in `localStorage`.
- **3 New Fully Functional Pages:**
  - **`/app/fixes` (`5.14 kB`):** Unified bug inbox pulling up to 100 real persisted findings (`GET /api/findings/recent?limit=100` + cache fix in `store.ts`), severity/category/search filters, persistent `Mark Fixed` checkboxes, single & batch `Copy Fix Prompt`, and direct `Report →` links.
  - **`/app/agents` (`6.08 kB`):** 6-bot control room (enable/disable toggles, check lists), Site Brain safe search playbook query defaults, depth/security/AI provider policy (`NVIDIA NIM` / `OpenRouter`), and direct **`Launch Swarm`** runner passing selected flags into `/app/live`.
  - **`/app/automations` (`6.96 kB`):** Local regression watchers with CRUD, enable/pause switches, exact cron specs, score gates, real **`Run Now`** dispatch (`POST /api/runs` → opens Live Swarm), and copyable GitHub Actions **`CI YAML`**. Honest runtime note clarifies local persistence vs hosted cron.
- **Rebuilt & Verified:** `@probe/web` `tsc --noEmit --incremental false`, `next build` (`28/28` routes), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,969,487` bytes, `22-12-2026 19:31:12`).
- **Verification note:** Skipped Vitest/browser tests per user instruction ("better dont run test"); verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Calm 2-Mode Toggle (`Live Scan | Code Review`) & Full Plans / Quotas / Usage Page (PR `feat/windows-desktop-and-code-review` — 2026-12-22)
- **Top Toggle Refined (`apps/web/src/components/probe/precision-shell.tsx`):**
  - Removed `VERIFY` from the top bar (kept in sidebar **`Compare`** / `/app/history?tab=compare`).
  - Replaced uppercase tracked-out `RUNTIME · STATIC · VERIFY` + pulsing dot/keycap noise with a calm, normal-case **`Live Scan` | `Code Review`** hairline underline switcher (`2px` Electric Indigo bar, `Ctrl+1` / `Ctrl+2` in tooltips only).
- **Fixed Real Usage Counting Bug (`apps/web/src/lib/probe/plans.ts`):** Replaced invalid `'local_cli'` check with `executionMode === 'safe_cloud'` so local CLI and desktop runs count accurately instead of all showing as cloud runs.
- **Upgraded `/app/billing` (`5.63 kB`):** Added 4-metric live usage meter (`Cloud browser runs`, `Local CLI & desktop`, `AI tokens`, `Browser compute`), complete 3-tier pricing cards (`Free $0`, `Pro $19`, `Team $49`, Monthly/Annual `-21%`) with all features & key limits, an 11-row quota comparison matrix, and all 6 enforced API/safety rate-limit rows.
- **Rebuilt & Verified:** `@probe/web` `tsc --noEmit --incremental false`, `next build` (`28/28` routes), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,969,410` bytes, `22-12-2026 19:46:10`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Code Review Triage, Deep AST Security Rules & Resilient AI Fallback (PR `feat/windows-desktop-and-code-review` — 2026-12-22)
- **AST Reviewer Rules (`packages/reviewer/src/ast-analyzer.ts`):**
  - Added `sec-jwt-decode-no-verify` (critical: `jwt.decode()` without signature verification).
  - Added `sec-cors-wildcard` (warning: hardcoded `'Access-Control-Allow-Origin': '*'`).
  - Added `rel-await-in-loop` (polish, capped at 2/file: sequential `await` N+1 waterfall inside loops).
  - Added `Anthropic API Key` (`sk-ant-...`) and `SendGrid API Key` (`SG....`) secret patterns.
- **AI Code Review Resilience (`packages/reviewer/src/index.ts`):** Added HTTP `400` retry stripping `response_format` and secondary OpenRouter free model fallback (`meta-llama/llama-3.3-70b-instruct:free`).
- **Code Review UI (`apps/web/src/app/app/code-review/page.tsx`):** Added live findings search input, persistent `Mark Fixed` toggle (`localStorage` + `X` shortcut), and live `X fixed → Projected score Y/100` indicator.
- **Rebuilt & Verified:** `@probe/reviewer`, `@probe/cli`, `@probe/web` (`28/28` routes, `/app/code-review` `14 kB`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,972,339` bytes, `22-12-2026 20:08:27`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Top 20 BYOK Providers + Auto-Fetch Models, Hard Demo Cap (5–10), Cursor Stop Fix & 30-Min Deep Soak (PR `feat/windows-desktop-and-code-review` — 2026-12-22)
- **Top 20 BYOK AI Providers + Custom Endpoint (`byok-providers.ts`, `byok-panel.tsx`, `api/ai/models/route.ts`, `settings/page.tsx`):**
  - Registry of 20 OpenAI-compatible/Anthropic providers (`OpenRouter`, `NVIDIA NIM`, `OpenAI`, `Anthropic Claude`, `DeepSeek`, `Groq`, `Mistral AI`, `Together AI`, `Fireworks AI`, `xAI Grok`, `Cerebras`, `SambaNova`, `Perplexity`, `Cohere`, `SiliconFlow`, `DeepInfra`, `Hyperbolic`, `Nebius`, `Hugging Face`, `Ollama Local`) + `Custom Provider` with `baseUrl`, direct `Get API key ↗` link, default model, and vision capability tags.
  - Added SSRF-safe **`POST /api/ai/models`** auto-fetching live model lists from any provider (keys never saved on Probe's database; kept strictly in browser `localStorage`).
  - Added **`ByokProviderPanel`** inside Settings → **`AI engines`** with live demo allowance meter.
- **Hard Demo Key Protection (`demo-quota.ts`, `api/runs/route.ts`, `api/code-review/route.ts`):** Strictly caps non-BYOK founder demo AI calls at **`5–10` max (default `8`, env `PROBE_DEMO_AI_LIMIT`)**. After exhaustion, `api/runs` skips AI cleanly (deterministic scan still runs 100%) and `api/code-review` returns `429 DEMO_AI_LIMIT_REACHED` prompting users to add their own BYOK key.
- **Live Cursors Stop Cleanly (`scanner.ts`, `live/page.tsx`):** Removed in-page bot cursor overlays, emitted `cursors: []` on completion, cleared `cursors` & `activeAgentId` on `complete` / `blocked` / `failed` / `cancelled` / abort, hid live cursors unless actively running or scrubbing Replay, and fixed stale completion message.
- **30-Min Deep Soak Engine (`scanner.ts`, `api/runs/route.ts`, `apps/worker/src/index.ts`, `apps/desktop/src/main.ts`, `engine-config.ts`, `target-bay.tsx`):**
  - Raised Deep Soak timeout ceiling from 10m to **30 minutes (`1,800,000ms`)**, `maxPages` to **`60`** (`50` preset), and `maxActions` to **`500`** (`400` preset).
  - Added **recursive BFS internal link discovery** on every visited route + **mid/bottom scroll passes** in Deep Soak mode so bots genuinely sustain 10–30 min exploration across complex apps.
- **Rebuilt & Verified:** `@probe/runner`, `@probe/worker`, `@probe/cli`, `@probe/web` (`29/29` routes, `/app/settings` `18.5 kB`, `/api/ai/models` `173 B`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,974,424` bytes, `22-12-2026 20:14:15`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Per-User Browser ↔ Desktop Workspace Sync & Native Windows Tools (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Per-User Workspace Sync (`packages/database/src/schema.ts`, `apps/web/src/app/api/sync/route.ts`):**
  - Added `workspace_sync` table (Drizzle schema + auto-initializing Neon PostgreSQL DDL + memory fallback) isolated strictly per `email` + SHA-256 hashed `syncKey` with `timingSafeEqual` verification.
  - Recursively strips sensitive keys (`apiKey`, `secret`, `password`, `bearerToken`) before storing sync blobs (`<=256 KB`).
  - Supports `GET`/`PUT /api/sync` plus 10-minute **`SYNC-XXXXXX`** device pairing codes via `POST /api/sync` (`action=create` / `redeem`).
- **Automatic Live Client Sync (`workspace-sync.ts`, `precision-shell.tsx`, `target-bay.tsx`, `engine-config.ts`, `sync-panel.tsx`, `settings/page.tsx`):**
  - Syncs `pinned sites`, `Target Bay entered text`, `Fixes checkmarks`, `Agents config`, `Automations`, `Code Review history`, `Preferences`, and `Plan preview` seamlessly between Chrome & `Probe.exe` for the same user (runs & screenshots already shared via Neon PG).
  - Pulls on focus and every 20s; pushes immediately on edits. Added **`WorkspaceSyncPanel`** inside Settings → `Devices & CLI` (`Sync now`, `Set Account`, `Generate link code`, `Link code`, `Open Web`).
- **Native Windows Desktop Upgrades (`apps/desktop/src/main.ts`):**
  - Added global **`Ctrl+Shift+P`** hotkey to summon/hide Probe Desktop from anywhere in Windows.
  - Expanded System Tray menu with direct jumps to `Target Bay`, `Fixes Inbox`, `Compare Runs`, `Code Review Studio`, `Agents & Playbooks`, `Automations`, `Sync & Settings`, and `Open Same Workspace in Browser`.
  - Added native right-click context menu (`Cut` / `Copy` / `Paste` / `Select All`).
- **Rebuilt & Verified:** `@probe/database`, `@probe/web` (`30/30` routes, `/api/sync` `175 B`, `/app/settings` `17.1 kB`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,975,200` bytes, `23-12-2026 18:21:21`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Zero-Code Automatic Account Sync (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- Removed pairing codes (`SYNC-XXXXXX`) and `POST /api/sync` completely (`apps/web/src/lib/probe/workspace-sync.ts`, `apps/web/src/components/probe/sync-panel.tsx`, `apps/web/src/app/api/sync/route.ts`).
- Chrome and `Probe.exe` now automatically derive the exact same workspace identity from the signed-in user's email and sync every run, screenshot, entered draft, pin, fix toggle, agent config, automation, and review history automatically every 15s and on window focus.
- **Rebuilt & Verified:** `@probe/web` (`30/30` routes, `/app/settings` `16.5 kB`) and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,975,201` bytes, `23-12-2026 18:26:49`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Permanent Apple-Clean Code Review Canvas & Minimal Scrollbars (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Global Apple-Thin Scrollbars (`apps/web/src/app/globals.css`):** Replaced clunky 15px Windows scrollbars with arrows (`▲`/`▼`) with sleek `6px` rounded pill scrollbars on transparent tracks (Light & True Black Dark theme aware).
- **Permanent Screenshot 2 Code Review UI (`apps/web/src/app/app/code-review/page.tsx`, `apps/web/src/app/app/page.tsx`, `apps/web/src/components/probe/precision-shell.tsx`):**
  - Removed the old bulky Code Review launch card and the `Code Review | CLI & Code Fixer` hub tab bar completely.
  - Made the calm centered **`What should we review?`** composer permanent on both `/app?mode=code` and `/app/code-review` (with instant `autoRun`, drag-and-drop file support, subtle recent pills, and `← New review` when viewing a report).
  - Routed topbar **`Code Review`** toggle & `Ctrl+2` directly to `/app?mode=code` and stopped `Target Bay` from highlighting while in Code Review mode.
- **Rebuilt & Verified:** `@probe/web` (`30/30` routes, `/app/code-review` `14.3 kB`, `136 kB` First Load JS) and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,975,273` bytes, `23-12-2026 18:34:13`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Vibe-Coder Hidden Mistakes, Better Alternatives & Sequential 30m Hardcore Engine (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Vibe-Coder & Hardcore UI Auditor (`packages/runner/src/vibe-audit.ts`):**
  - Hunts for hidden/embarrassing live bugs developers miss: leaked placeholders (`Lorem ipsum`, `[object Object]`, `NaN`, `undefined`, `TODO`, `FIXME`, placeholder domains) with exact excerpts, dead `<a href="#">` / empty links, missing favicon, missing `autocomplete` on email/password inputs, nested horizontal scroll traps, confusing duplicate button labels, hidden error DOM nodes, non-semantic clickable `<div>`/`<span>`, and production `console.log`/`debug` noise.
  - Generates structured **`betterAlternatives`** (`area`, `current`, `recommended`) explaining *why* an approach is weak and the exact modern upgrade (inline SVG logo, native `<button>`, AVIF/WebP `<Image>`, Geist font system, CSP/HSTS headers, WCAG contrast tokens).
- **Sequential 6-Agent Passes & 30m Hardcore Mode (`scanner.ts`, `target-bay.tsx`, `engine-config.ts`):**
  - Emits explicit sequential specialist stages (`Agent 1/6 Explorer` → `Agent 2/6 Errors` → `Agent 5/6 A11y` → `Agent 3/6 Layout` → `Agent 4/6 Forms` → `Agent 6/6 Clicker`).
  - Renamed top soak preset to **`30m Hardcore`** (`60` pages, `500` actions, `1,800,000ms` budget) with recursive BFS link discovery and scroll passes.
- **Full-Stack Wiring (`schemas`, `scoring`, `reports/[scanId]/page.tsx`):** Added optional backwards-compatible `VibeCoderAuditSchema`, deterministic `Issue` + `Copy Fix Prompt` items, and a clean true-black **`Hidden Mistakes & Better Alternatives`** panel inside Scan Reports.
- **Rebuilt & Verified:** `@probe/schemas`, `@probe/runner`, `@probe/scoring`, `@probe/worker`, `@probe/cli`, `@probe/web` (`30/30` routes, `/app/reports/[scanId]` `15.9 kB`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,992,899` bytes, `23-12-2026 18:39:39`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Real Multi-Round 30-Minute Autonomous Soak Loop & Security Dispatch Fix (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Fixed Silent `skipSecurity: true` Bug (`apps/web/src/app/app/live/page.tsx`):** Live Swarm previously hardcoded `skipSecurity: true` and omitted `deepSoak`/`timeoutMs`. Now reads `skipSecurity` (default **`false`** = full security audit ON) and forwards `deepSoak: true` + `timeoutMs: 1_800_000` cleanly end-to-end (`api/runs/route.ts` → `live-runner.ts` → `apps/worker/src/index.ts` → `scanner.ts`), plus `&deepSoak=1` from Target Bay & Agents.
- **Real Multi-Round 30m Soak Loop (`packages/runner/src/scanner.ts`):** When `isDeepSoak` is active, Probe now continues past Pass 1 across up to **90 autonomous soak rounds** until the full **30-minute budget** (`1,800,000ms`) completes (or user clicks Abort). Each round cycles `desktop`/`tablet`/`mobile`, runs progressive vertical scroll sweeps (`35% → 70% → 100% → 0%`), discovers new SPA routes, samples JS Heap & DOM nodes for slow leaks, checks overlaps/stuck spinners, streams live JPEG frames, and cools down cleanly for 6s between rounds.
- **Rebuilt & Verified:** `@probe/runner`, `@probe/worker`, `@probe/cli`, `@probe/web` (`30/30` routes, `/app/live` `21.1 kB`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,775` bytes, `23-12-2026 18:44:31`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Signature Probe Instrument Canvas on `/app` (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Live Scan Brand Identity (`apps/web/src/app/app/page.tsx`):**
  - Added radial-masked drafting dot-grid backdrop (`bg-dots`, theme-aware in Light & True Black Dark) and subtle corner reticle marks so `/app` reads immediately as Probe's precision engineering instrument instead of a blank screen.
  - Added live **Instrument Telemetry Ribbon**: `6 Bots Armed` colored swarm dot cluster, real `Synced`/`Local` DB status dot, completed audit count & average score — or live `N swarm running · Watch live →` banner when active.
  - Added sharp headline (`Find what breaks before your users do.`), **`TargetBay`**, a 4-card signature capability bento (`Site Brain` → `/app/agents`, `30m Hardcore Mode` → `/app/new-scan`, `Hidden Mistakes` → `/app/fixes`, `Zero-Upload Review` → `/app?mode=code`), and a real **Latest Scorecards** 3-card strip from Neon PostgreSQL.
- **Upgraded Permanent Code Review Canvas (`?mode=code`):** Kept the calm centered **`What should we review?`** composer intact and layered in the `bg-dots` backdrop, `AST v2 Static Studio` status pill, and 4 compact capability chips (`Secret & env leaks`, `JWT / SQLi / CORS`, `Circular imports`, `Unified .patch fixes`).
- **Rebuilt & Verified:** `tsc --noEmit`, `@probe/web` (`30/30` routes, `/app` `13.7 kB`, `172 kB` First Load JS), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,775` bytes, `23-12-2026 18:54:59`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Signature Interactive UI Elements on `/app` (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Pointer-Tracking Spotlight Surface (`apps/web/src/app/globals.css`):** Added restrained `.probe-spotlight` radial hover wash using `--mx`/`--my` and `var(--primary)` (works seamlessly in Light & True Black Dark themes).
- **Mini `ScoreRing` Sizing Fix (`apps/web/src/components/probe/primitives.tsx`):** Automatically hides `"out of 100"` / collapses `"Not tested"` → `"—"` when `size < 72` so compact `34px`/`42px` gauges stay razor-sharp with zero text overflow.
- **Reusable Instrument Elements (`apps/web/src/components/probe/instrument-elements.tsx`):**
  - **`TelemetryDeck`:** 4 real-data cards — Avg Quality Score (`ScoreRing` + letter grade + trend `Sparkline`), Recent Findings (`critical`/`warning`/`polish` segmented bar), Coverage (tracked sites, completed runs, compute time, cloud vs CLI/local bar), and Plan & AI Quota (`useSelectedPlan` + `computeWorkspaceUsage` + active AI provider badge).
  - **`SwarmRosterRail`:** Interactive 6-agent horizontal roster (`01 Explorer` → `06 Clicker`) with real colored indicators linking to `/app/agents`.
  - **`ScorecardsAndFindingsGrid`:** Side-by-side **Latest Scorecards** (mini `ScoreRing`, mode pill, direct report links) and **Recent Findings Feed** (`SeverityBadge` + host + category linking to reports/fixes).
  - **`ShortcutDock`:** Clickable `Ctrl+K` Command Palette pill + `Ctrl+1/2` Mode, `Ctrl+B` Sidebar, and desktop-only `Ctrl+Shift+P` hints.
  - **`CodeReviewQuickBar`:** One-click quick-fill target pills + AST rule coverage tags on `?mode=code`.
- **Rebuilt & Verified:** `tsc --noEmit`, `@probe/web` (`30/30` routes, `/app` `16.7 kB`, `185 kB` First Load JS), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,769` bytes, `23-12-2026 19:01:05`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### High-Contrast Primary Action Hierarchy (`Live Scan | Code Review`, Target Bay, Code Composer) (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Top Mode Switch (`apps/web/src/components/probe/precision-shell.tsx`):** Upgraded the faint underline toggle into an elevated segmented pill switch (`border-border-strong/80 bg-secondary p-0.5`), highlighting the active mode in Electric Indigo (`bg-primary text-primary-foreground shadow-sm font-semibold`) with `Radio` / `FileCode2` icons and clear `text-foreground/75` inactive label contrast.
- **`TargetBay` Focal Anchor (`apps/web/src/components/probe/target-bay.tsx`):** Made the main launch box unmistakable with an always-visible `border-2 border-primary/45` (`border-primary ring-4 ring-primary/15` on focus), always-visible bold `border-primary` corner brackets, tinted top/bottom rails, stronger placeholder/input text (`text-[15px] font-medium`), Electric Indigo active depth presets (`Quick` / `Standard` / `30m Hardcore`), bolder CTA button, and boxed preflight `✓` pills.
- **Code Review Composer (`apps/web/src/app/app/page.tsx`):** Highlighted active source tabs (`bg-primary text-primary-foreground`), strengthened composer border (`border-2 border-primary/45 focus-within:border-primary`), boosted placeholder contrast, pill-framed `Read-only review`, and sharpened the 4 capability chips.
- **Dashboard Contrast (`apps/web/src/components/probe/instrument-elements.tsx`):** Upgraded card borders to `border-border-strong/75`, bolded `text-[24px]` KPI values, tinted panel headers (`bg-secondary/50`), raised section header contrast (`text-foreground/80`), and highlighted primary links and `Ctrl+K` Command trigger in Electric Indigo.
- **Rebuilt & Verified:** `tsc --noEmit`, `@probe/web` (`30/30` routes, `/app` `17 kB`, `186 kB` First Load JS), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,775` bytes, `23-12-2026 19:07:06`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Dedicated `/app/analyse` View & Clean Target Bay (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Topbar `Analyse` Button (`apps/web/src/components/probe/precision-shell.tsx`):** Added a compact **`Analyse`** button (`BarChart3` icon) right next to Settings linking to `/app/analyse`, plus command-palette shortcut (`G Y`) and route label.
- **New `/app/analyse` Page (`apps/web/src/app/app/analyse/page.tsx`):** Moved the full telemetry deck (`Avg Score`, `Recent Findings`, `Coverage`, `Quota`), 6-agent specialist swarm roster, `Latest Scorecards` + `Recent Findings Feed`, 4-card capability bento, and `ShortcutDock` cleanly onto `/app/analyse` with a `← Target Bay` header.
- **Clean Centered `/app` Canvas (`apps/web/src/app/app/page.tsx`):** Restored `/app` to a focused, centered hero + highlighted `TargetBay` (with the `6 Bots Armed` status pill linking straight to `/app/analyse`), leaving `?mode=code` unchanged.
- **Rebuilt & Verified:** `tsc --noEmit`, `@probe/web` (`31/31` routes, `/app` `11.2 kB`, `/app/analyse` `4.93 kB`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,773` bytes, `23-12-2026 20:35:21`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### `r3` Analysis, Probe-Branded Settings Studio, Code Review Fix & Fixed-Time Agents (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Code Review `Failed to fetch` Root Cause & Hardening (`apps/web/src/app/app/code-review/page.tsx`):** Verified `POST /api/code-review` returns `200 OK` (`128 files`, `22,198 lines`, `2.8s`); the `20:31` error occurred while the server restarted mid-build. Added clear network error copy and an inline **`Retry`** button inside the error banner.
- **Merged Redundant `This computer` / `Choose folder` Tabs (`page.tsx`, `code-review/page.tsx`):** Simplified to **3 distinct tabs** (`Local folder` with inline **`Browse`** button in Desktop mode, `GitHub URL`, `Paste snippet`), highlighted in Electric Indigo.
- **100% Probe-Branded Settings Studio (`apps/web/src/app/app/settings/page.tsx`):** Adapted `r3`'s grouped-sidebar ergonomics into Probe's own identity (`Electric Indigo #4E5BFF`, True Black `#000000` dark mode, Geist typography, zero third-party copy/pets/ads):
  - 4 groups: `Workspace` (`General`, `Appearance`, `Workspace UX`, `Keyboard shortcuts`, `Account`), `Engine` (`AI engines`, `Code review`, `Agents & timers`), `Data & Safety` (`Privacy & safety`, `Local storage`, `Data & export`), `Cloud & CLI` (`Devices & sync`, `Spending & usage`, `Plan & billing`).
  - Added live sidebar search, real `localStorage` segmented byte bar with `Clear history` / `Clear drafts`, real Keyboard Shortcuts directory, `Code review` & `Agents & timers` sub-tabs, and removed stale `PROBE-XXXX` pairing-code copy.
- **Fixed Time-Budget Local/Cloud Agents (`engine-config.ts`, `agents/page.tsx`, `live/page.tsx`):** Added `timeBudgetMinutes` (`1–30m`, presets `2m / 5m / 10m / 30m` + custom slider), per-bot share calculation, **Cloud / Local** execution toggle (with copyable zero-tunnel CLI command), and wired `timeoutMs` end-to-end into `/app/live`.
- **Rebuilt & Verified:** `tsc --noEmit`, `@probe/web` (`31/31` routes; `/app/settings` `21.5 kB`, `/app/agents` `7.67 kB`, `/app/code-review` `14.6 kB`, `/app/live` `20.1 kB`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,774` bytes, `23-12-2026 20:48:35`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, live `POST /api/code-review` smoke check, and `electron-builder` packaging.

### Full-Screen Original Probe Settings Control Console (PR `feat/windows-desktop-and-code-review` — 2026-12-23)
- **Removed Double Sidebar (`apps/web/src/components/probe/precision-shell.tsx`):** Added `isFullScreenSettings` check so `/app/settings` renders **edge-to-edge full screen** with zero outer sidebar or nested header (while keeping auth, sync, and `Ctrl+K` command palette mounted).
- **100% Original Probe Control Console (`apps/web/src/app/app/settings/page.tsx`):** Replaced the boxed left-rail clone with Probe's own full-width architecture:
  - Sticky command topbar (`← Target Bay`, Probe mark + `Control Console`, live cross-console filter input, real `Neon PG` dot, `Light | Black` quick toggle, `Done`).
  - Full-width horizontal pill tab strip (`Overview`, `AI Engines`, `Agents & Timers`, `Code Review`, `Appearance`, `Privacy & Storage`, `Sync & CLI`, `Plan & Usage`, `Shortcuts`, `Account`).
  - **`Overview` Control Matrix:** Live 4-metric system readiness strip + spacious 2/3-column interactive bento cards with pointer-tracking `.probe-spotlight` highlights so every key setting is live right on arrival.
- **Rebuilt & Verified:** `tsc --noEmit`, `@probe/web` (`31/31` routes; `/app/settings` `23.2 kB`, `167 kB` First Load JS), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,774` bytes, `23-12-2026 21:03:02`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Calm Full-Screen Settings, Minimal Pricing Tiers, Fast Bounded Deep Scan & Hidden Coming-Soon Engine Pages (PR `feat/windows-desktop-and-code-review` — 2026-12-24)
- **Calm Full-Screen Settings (`apps/web/src/app/app/settings/page.tsx`):** Removed all crowded overview bento cards and top KPI boxes. Full-screen (`h-screen w-screen`) layout now pairs **one calm single left rail** (`← Back to app`, live search, grouped sections: `Account`, `Workspace`, `Engine`, `Data & Privacy`) with a **spacious open right canvas** (`max-w-[700px]`) using clean hairline rows in Probe's Electric Indigo / Light / True Black OLED palette.
- **Minimal SaaS Pricing & Honest Telemetry (`apps/web/src/app/app/billing/page.tsx`):** Replaced the cramped 4-quadrant card sub-boxes and broken red `25 / 5` over-limit bar with clean single-layer pricing tiers (`Free $0`, `Pro $19`, `Team $49` + Monthly/Annual toggle), a clean unmetered preview activity strip, and a clean limit comparison table.
- **Replaced Wasted 30m Soak Loop (`packages/runner/src/scanner.ts`, `target-bay.tsx`, `live/page.tsx`):** Replaced `30m Hardcore` and its 90-round 6s sleep loop with **`Deep (~3m)`** (up to 3 thorough multi-viewport passes bounded within 5 minutes max so scans never waste 30 minutes looping on one page).
- **Hidden `Agents` & `Automations` (`precision-shell.tsx`, `agents/page.tsx`, `automations/page.tsx`, `analyse/page.tsx`):** Removed `Agents` & `Automations` (`Engine` sidebar group) from main navigation and replaced both routes with clean **"Coming Soon"** views.
- **Rebuilt & Verified:** `@probe/runner`, `@probe/worker`, `tsc --noEmit`, `@probe/web` (`31/31` routes; `/app/settings` `17.9 kB`, `/app/billing` `5.54 kB`, `/app/agents` & `/app/automations` `177 B`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,467` bytes, `24-12-2026 18:42:14`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Clean Topbar, Interactive Localhost CLI Builder & Balanced `/app` Canvas (PR `feat/windows-desktop-and-code-review` — 2026-12-24)
- **Topbar & Account Popover Cleanup (`apps/web/src/components/probe/precision-shell.tsx`):**
  - Removed both the top-right Settings gear icon (`⚙`) and top-right `⌘` Command button (`Ctrl+K` and sidebar search icon remain active; Settings remains in the bottom-left account menu).
  - Renamed topbar **`Analyse`** → **`Analytics`** (*Audit scores, trends & findings*) and retitled `/app/analyse` to **Workspace Analytics**.
  - Removed the broken red `25/5 cloud · 100% used` bar from the bottom-left account popover, showing clean preview run totals instead.
- **Interactive Localhost CLI Runner (`apps/web/src/app/app/cli/page.tsx`):** Replaced the obsolete `Device Pairing (PROBE-XXXX DISCONNECTED)` box and clipped terminal block with a live **Localhost Command Builder** (port presets `:3000/:5173/:8080/:4321`, interactive `--repo .`, `--stress`, `--patch-out`, `--local-only` toggles, unclipped wrapped copy block, and recent localhost/CLI run cards).
- **Refined `/app` Canvas (`apps/web/src/app/app/page.tsx`):** Removed the stray `top-6 left-6` / `top-6 right-6` corner L-brackets that looked like an empty box below the sidebar collapse button, and added a sleek 4-tile diagnostic module row + compact 3-card Recent Scorecards strip below `TargetBay`.
- **Rebuilt & Verified:** `tsc --noEmit`, `@probe/web` (`31/31` routes; `/app` `11.6 kB`, `/app/cli` `6.32 kB`), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`92,998,467` bytes, `24-12-2026 18:52:59`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, Next.js production build, and `electron-builder` packaging.

### Maximum Security Hardening, Crash Boundaries & Line-by-Line Inch-by-Inch Code Review (PR `feat/windows-desktop-and-code-review` — 2026-12-24)
- **Hardened SSRF Defense (`packages/schemas/src/url-guard.ts`):** Extended IPv6/IPv4 guards to block NAT64 (`64:ff9b::`), 6to4 tunneling (`2002::/16` embedded IPv4 decode), IPv4-translated (`::ffff:0:`), multicast (`ff00::/8`), and `.local`/`.internal`/`.arpa` hostnames in `safe_cloud`.
- **API Route & DoS Hardening (`apps/web/src/lib/server/request-security.ts`, `api/sync`, `api/runs`, `api/code-review`, `api/ai/models`, `api/cli/telemetry`, `api/runs/[id]/artifacts/[artifactId]`):**
  - Prevented rate-limit/quota bypass via `X-Forwarded-For` header spoofing (`getTrustedClientIp` honors proxy headers only when `PROBE_TRUST_PROXY=1`).
  - Enforced pre-parse `Content-Length` + stream byte limits (`readJsonWithLimit` returning `413` before JSON OOM parsing).
  - Rate-limited `GET /api/sync` against `syncKey` brute force; stripped `__proto__`/`constructor`/`prototype` and credential keys in `sanitizePayload`.
  - Enforced strict image MIME allowlist, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; sandbox` on artifact downloads.
- **Desktop IPC & Crash Hardening (`apps/desktop/src/main.ts`, `app/error.tsx`, `app/app/error.tsx`):**
  - Normalized `fileURLToPath` path checks for offline studio IPC, gated `probe:set-theme` and `probe:open-external` with `assertTrustedIpcSender`, blocked system root dirs in IPC code review, locked `allowRunningInsecureContent: false` & `webviewTag: false`, and added React crash-recovery boundaries (`error.tsx`).
- **Line-by-Line Inch-by-Inch `@probe/reviewer` (`packages/reviewer/src/types.ts`, `ast-analyzer.ts`):** Raised per-file rule caps to `30`, raised file limits (`1,000` local / `400` GitHub), added `.sql`/`.yml`/`.yaml`/`.sh` security scanning (GitHub Actions script injection, `curl | sh`, unbounded SQL `DELETE`), expanded literal secret patterns (JWTs, Stripe webhook/restricted keys, generic secret assignments), and added timing-unsafe comparisons (`===` vs `timingSafeEqual`), unsafe Electron flags, `spawn({ shell: true })`, `Array.forEach(async)`, synchronous infinite `while(true)`, unreachable statements after `return`/`throw`, and chained `!` non-null assertions.
- **Rebuilt & Verified:** `@probe/schemas`, `@probe/reviewer`, `@probe/runner`, `@probe/worker`, `@probe/cli`, `tsc --noEmit`, `@probe/web` (`31/31` routes), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`93,007,758` bytes, `24-12-2026 19:10:14`), plus live `/api/code-review` monorepo relative-path resolution fix.
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified strictly via TypeScript compilation, multi-workspace build, Next.js production build, and `electron-builder` packaging.

### Complete API Route, Runner & Header Lockdown ("Unhackable" Pass) (PR `feat/windows-desktop-and-code-review` — 2026-12-24)
- **Strict Resource ID Allowlist (`apps/web/src/lib/server/request-security.ts`):** Added `isValidResourceId()` (`^[A-Za-z0-9_-]{3,80}$`) across every dynamic endpoint (`runs/[id]`, `cancel`, `retry`, `events`, `report`, `compare`, `projects/[id]/runs`).
- **Rate-Limiter DoS Guard & Endpoint Locks (`store.ts`, `runs/[id]/retry`, `cancel`, `events`, `compare`, `projects`, `cli/session`):**
  - Added bounded eviction on `mem.rateHits` (`> 2,500` buckets) to stop unique-key memory exhaustion.
  - Added DNS-rebinding SSRF check (`resolveAndValidateTargetUrl`) on `POST /api/runs/[id]/retry` and `POST /api/projects`.
  - Upgraded `/api/cli/session` pairing entropy to 32-bit (`PROBE-XXXXXXXX` = 4.29B combinations), rate-limited `GET /api/cli/session`, and capped session map at `500` entries.
- **Chromium Isolation & Strict Response Headers (`packages/runner/src/scanner.ts`, `apps/web/next.config.ts`):**
  - Added Chromium hardening flags (`--disable-extensions`, `--disable-sync`, `--disable-background-networking`, `--mute-audio`, empty `permissions: []`).
  - Added `Cross-Origin-Resource-Policy: same-site`, `X-Permitted-Cross-Domain-Policies: none`, `Origin-Agent-Cluster: ?1`, and CSP `frame-src 'none'`.
- **Verified Zero Top-Right Settings Icon:** Confirmed no topbar header anywhere renders the Settings gear icon (accessible cleanly via bottom-left menu and `Ctrl+K`).
- **Rebuilt & Verified:** `@probe/runner`, `@probe/worker`, `@probe/cli`, `tsc --noEmit`, `@probe/web` (`31/31` routes), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`93,007,946` bytes, `24-12-2026 19:18:35`).

### Launch Readiness: 10-Key NVIDIA Pool, Startup Pricing ($5 / $10), Local Operator Popup & 404 (PR `feat/windows-desktop-and-code-review` — 2026-12-24)
- **Clean Local Operator Popup (`apps/web/src/components/probe/precision-shell.tsx`):** Upgraded to `w-64` popover with avatar, online DB indicator, and single-line `whitespace-nowrap` menu rows (zero awkward badge wrapping).
- **Startup Pricing (`apps/web/src/lib/probe/plans.ts`, `settings/page.tsx`, `billing/page.tsx`):** Set **Pro** to **`$5/mo`** (`$4/mo` annual) and **Team** to **`$10/mo`** (`$8/mo` annual, 3 seats + `+$4/seat`).
- **10-Key NVIDIA NIM Smart Pool & Overcrowded Protection (`packages/ai/src/key-pool.ts`, `packages/ai/src/index.ts`, `packages/reviewer/src/index.ts`, `/api/health`):**
  - Reads `NVIDIA_API_KEYS` (comma/newline/semicolon CSV) plus `NVIDIA_API_KEY` and `NVIDIA_API_KEY_1..20`.
  - Routes parallel traffic evenly across keys using **lowest active requests + least-recently-used**, trips automatic `45s` `429` cooldown circuit breakers with 3-key failover, and returns a clean `OVERCROWDED` status when saturated without crashing deterministic scans.
- **Branded `404` & Docker Launch Hardening (`apps/web/src/app/not-found.tsx`, `infrastructure/docker/Dockerfile.web`, `.env.example`):** Added Probe-branded `404 · Route Not Found` screen, added `NODE_OPTIONS` + non-root `USER node` to `Dockerfile.web`, and documented `NVIDIA_API_KEYS` + `PROBE_TRUST_PROXY` in `.env.example`.
- **Rebuilt & Verified:** `@probe/ai`, `@probe/reviewer`, `@probe/runner`, `@probe/worker`, `@probe/cli`, `tsc --noEmit`, `@probe/web` (`31/31` routes), and `apps/desktop/dist-win/Probe-Setup-0.1.0.exe` (`93,023,893` bytes, `24-12-2026 19:32:17`).
- **Verification note:** Skipped Vitest/browser tests per user instruction; verified via multi-package TypeScript builds, Next.js production build, live `/api/health` + `404` checks, and `electron-builder` packaging.

### Deletable & Archivable Chats, PIN-Protected Locker Folder & Deep Mode Precision (PR `feat/windows-desktop-and-code-review` — 2026-12-24)
- **Unified Synced Archive & Locker Store (`apps/web/src/lib/probe/vault.ts`, `workspace-sync.ts`, `session.ts`):**
  - Stores archived runs/reviews, locked runs/reviews, protected local folders, and a salted SHA-256 Locker passcode hash (`crypto.subtle.digest` — never plaintext) synced per account across Browser & `Probe.exe`. Signing out auto-locks the Locker Folder.
- **Sidebar Delete, Archive & Locker Vault UI (`apps/web/src/components/probe/precision-shell.tsx`, `locker-dialog.tsx`, `history/page.tsx`, `fixes/page.tsx`, `target-bay.tsx`):**
  - Added `...` action menu on every sidebar Recents item (`Pin`, `Move to Locker`, `Archive chat`, `Delete` backed by `DELETE /api/runs/[id]`).
  - Added collapsible **Archived** sidebar section (with Restore & Delete) and **Active / Archived** filter pills in `/app/history`.
  - Added **Locker Folder** modal (PIN setup, unlock, Locked Scans, Locked Code Reviews, Protected Local Folders allowlist/guard) and hid locked items across Recents, Quick Aim, History, Command Palette, and Fixes Inbox.
- **Deep Browser Soak & Multi-Viewport Precision (`packages/runner/src/scanner.ts`, `apps/web/src/app/app/new-scan/page.tsx`, `apps/desktop/src/main.ts`):**
  - Upgraded `isDeepSoak` (`Deep`) to scroll-hydrate lazy elements on entry + sub-routes, evaluate up to `65` controls per page, run up to `12` productive multi-viewport `(route, viewport)` stress rounds (removing the old `soakRound < 4` cap and `1.2s` artificial delay), probe up to `30` internal links, and allow up to `6–10m` max deep budget while finishing early when complete.
- **Deep Code Review & Multi-Key Parallel AI (`packages/reviewer/src/index.ts`, `cross-file.ts`, `api/code-review/route.ts`, `code-review/page.tsx`):**
  - Added `deepMode` (`Deep · 16-file AI`) dividing up to `16` priority/hotspot files into parallel batches across our `10`-key NVIDIA NIM load-balancer pool (with up to `6,500` chars/file, top `12` hotspots, up to `12` duplicate blocks, graceful `OVERCROWDED` handling, and BYOK key header forwarding).
  - Enforced Locker Protected Folder guard, mobile-visible Deep & AI toggles, and Delete/Archive/Lock controls inside Code Review Studio.

### Annotated Mistake-Circling Screenshots, Full Test Suite & UX Polish (PR `feat/windows-desktop-and-code-review` — 2026-12-24)
- **Element `boundingBox` Telemetry (`packages/schemas`, `runner/src/dom-probes.ts`, `runner/src/scanner.ts`, `packages/scoring/src/index.ts`):** Captured exact viewport-normalized coordinates for dead/unresponsive controls, overlapping controls, horizontal overflow offenders, clipped elements, broken images, and small mobile tap targets.
- **Annotated Error-Circle Overlay (`apps/web/src/components/probe/annotated-screenshot.tsx`, `reports/[scanId]/page.tsx`):** Overlaid SVG mistake circles, numbered target callout badges, `Highlight on/off` toggle, interactive Zoom modal, and clamped edge bounds directly on Screenshot Evidence and Coverage Matrix artifacts.
- **QA-Driven UX Fixes (`precision-shell.tsx`, `history/page.tsx`, `providers.tsx`, `code-review/page.tsx`, `detectors.test.ts`):**
  - Moved `<Toaster position="top-center" />` so toasts never collide with the bottom-right Floating Mini-Swarm pill.
  - Made sidebar Recents `...` menu & Code Review chip actions keyboard/touch accessible (`opacity-45` + `group-focus-within:opacity-100`).
  - Compacted Scan History columns so the `Action` column never clips on `1440×900` or `768×1024`.
  - Updated `packages/runner/src/detectors.test.ts` header baseline + weak-CSP assertion (`42/42` Vitest tests green).

### Desktop/Web Parity, Folder Upload (15 MB Cap / Zero ZIPs), Live Re-Attach & Clipboard IPC (PR `feat/windows-desktop-and-code-review` — 2026-12-24)
- **Web Folder Upload & Zero-File Score Fix (`folder-upload.ts`, `packages/reviewer`, `/api/code-review`, `/app?mode=code`, `/app/code-review`):**
  - Wired real browser folder upload (`webkitdirectory`, 15 MB limit, explicit `.zip`/`.rar`/`.7z`/`.tar`/`.gz` archive rejection, nested source spreading) to `+` and `Upload Folder` buttons on both Code Review surfaces (`mode: 'files'`).
  - Expanded supported language/config extensions in `CODE_EXT` (`.vue`, `.svelte`, `.astro`, `.go`, `.rs`, `.java`, `.kt`, `.php`, `.rb`, `.cs`, `.cpp`, `.c`, `.dart`, `.swift`, `.json`, `.prisma`, `.graphql`, `.scss`), fixed zero-file scoring (`overallScore: 0` + explicit finding instead of fake `100/100`), and normalized `owner/repo` / `github.com/owner/repo` inputs.
- **Reliable Clipboard Copy (`apps/desktop/src/main.ts`, `preload.ts`, `apps/web/src/lib/probe/clipboard.ts`):** Added native Electron `probe:write-clipboard` IPC + browser/textarea fallback across every Copy Fix Prompt, PR Comment, Roast Brief, and CLI copy button.
- **Sidebar Menu Anchor & Live Re-Attach (`precision-shell.tsx`, `live/page.tsx`, `scanner.ts`):** Anchored `Recents ...` dropdown cleanly beside rows (`side="right" align="start" sideOffset={8}`), persisted `?runId=` & active-run lookup so leaving/returning to Live re-attaches instead of restarting scans, streamed immediate color-coded errors on crashes/HTTP failures, preserved partial scan evidence on interruption, and reduced Desktop splash delay to `220ms`.
