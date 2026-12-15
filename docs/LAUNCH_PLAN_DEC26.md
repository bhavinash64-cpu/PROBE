# PROBE — 11-Day Birthday Launch Master Plan (Dec 15 → Dec 26, 2026)

**Official Brand:** Probe™ (`brand/LOGOS.png`)  
**Tagline:** *Find what breaks before your users do.*  
**Flow:** `Scan  |  Analyze  |  Fix  |  Ship Confidently`  
**Launch Date:** **Saturday, December 26, 2026** (Birthday Launch)  
**Target:** Independent, production-ready developer-tools company & Private Beta launch.

---

## Stack Migration Plan (`lovable-v2` → Locked Probe Stack)

We are keeping the entire UI craft from `versions/Probe-windows(lovable-v2)` (landing sections, workbench shell, evidence views, finding inspector, command menu, shadcn/ui kit, dark/light themes) and porting it cleanly off **TanStack Start / Vite** onto our **locked stack**:

| Layer | `lovable-v2` (Prototype) | Probe Production (Locked Stack) |
| :--- | :--- | :--- |
| Framework / Routing | TanStack Start + TanStack Router | **Next.js App Router (`apps/web/app/*`)** |
| Language | TypeScript + React 19 | **TypeScript (strict) + React 19** |
| Styling / UI | Tailwind v4 + shadcn/ui + Lucide + Motion | **Tailwind v4 + shadcn/ui + Lucide + Motion** (reused!) |
| Brand Logo | Lovable SVG (`logo.tsx`) | **Official Probe™ logo (`brand/LOGOS.png` + crisp vector extraction)** |
| API / Backend | Mocked `demo-data.ts` | **Next.js API Routes + Neon PostgreSQL (Drizzle ORM)** |
| Browser Execution | None | **Shared `packages/runner` (Playwright) + Docker `apps/worker`** |
| AI Analysis | None | **`packages/ai` (`@google/genai` Gemini)** |
| Queue / Storage | None | **Redis + BullMQ + Cloudflare R2** |
| Validation / Testing | Zod v4 + Vitest | **Zod (`packages/schemas`) + Vitest + Playwright E2E** |
| Desktop App (Bonus) | Electron wrapper (`v2`/`v3`) | **Keep Electron wrapper optional for post-web CLI launch** |

**Exact Route Mapping:**
* `routes/index.tsx` → `apps/web/app/page.tsx` (Landing)
* `routes/app.index.tsx` → `apps/web/app/app/page.tsx` (Dashboard)
* `routes/app.new-scan.tsx` → `apps/web/app/app/new-scan/page.tsx`
* `routes/app.live.tsx` → `apps/web/app/app/live/page.tsx`
* `routes/app.reports.$scanId.tsx` → `apps/web/app/app/reports/[scanId]/page.tsx`
* `routes/app.history.tsx` → `apps/web/app/app/history/page.tsx`
* `routes/app.projects.tsx` → `apps/web/app/app/projects/page.tsx`
* `routes/app.cli.tsx` → `apps/web/app/app/cli/page.tsx`
* `routes/app.settings.tsx` → `apps/web/app/app/settings/page.tsx`

---

## Daily Sprint Schedule (11 Build Days × 10–12 Phases + Daily Testing)

### Day 1 — Dec 15: Foundation, Node Setup & Next.js Migration Shell
1. **P1.1** Install Node.js 22 LTS & fix `node`/`npm` PATH on Windows.
2. **P1.2** Rename `TESTING` folder → `probe` (with IDE closed) & reopen workspace.
3. **P1.3** Initialize Git (`git init`), create `main` branch + initial commit.
4. **P1.4** Scaffold `apps/web` (Next.js App Router + TS + Tailwind v4).
5. **P1.5** Copy `src/components/ui/*` shadcn components from `lovable-v2` into `apps/web`.
6. **P1.6** Copy `src/styles.css` tokens, `theme-provider.tsx`, `utils.ts`.
7. **P1.7** Integrate official **Probe™** logo (`brand/LOGOS.png`) + vector SVG mark + favicon + app icons.
8. **P1.8** Update `logo.tsx` to support light/dark variants matching `LOGOS.png`.
9. **P1.9** Create `/api/health` route returning `{ ok: true, service: "probe-web" }`.
10. **P1.10** Wire `@probe/schemas` workspace dependency into `apps/web`.
11. **Test Gate:** `npm run typecheck`, `npm run build`, `GET /api/health` returns 200.

---

### Day 2 — Dec 16: Full UI Port from `lovable-v2` → Next.js App Router
1. **P2.1** Port landing page (`page.tsx`) + `bento.tsx`, `check-matrix.tsx`, `scroll-story.tsx`.
2. **P2.2** Port `live-scan-demo.tsx`, `desktop-showcase.tsx`, `terminal-demo.tsx`.
3. **P2.3** Port workbench shell (`app/layout.tsx`, `app-sidebar.tsx`, `status-bar.tsx`, `tab-strip.tsx`).
4. **P2.4** Port `command-menu.tsx`, `agent-panel.tsx`, `mission-composer.tsx`.
5. **P2.5** Port `app/page.tsx` & `app/new-scan/page.tsx` (URL input + mode switch).
6. **P2.6** Port `app/live/page.tsx` (2-column Live Audit view).
7. **P2.7** Port `app/reports/[scanId]/page.tsx` + `finding-inspector.tsx` + `evidence.tsx`.
8. **P2.8** Port `app/history/page.tsx`, `app/projects/page.tsx`, `app/cli/page.tsx`, `app/settings/page.tsx`.
9. **P2.9** Replace TanStack `<Link>` / `useNavigate` with `next/link` / `useRouter`.
10. **P2.10** Verify dark/light themes + responsive 390px mobile layout across all pages.
11. **Test Gate:** Zero TS errors, zero broken imports, all 9 routes render cleanly in Chromium.

---

### Day 3 — Dec 17: Database (`packages/database`) & Core API Layer
1. **P3.1** Create `packages/database` with Drizzle ORM + Neon PostgreSQL client.
2. **P3.2** Define tables: `users`, `projects`, `runs`, `issues`, `artifacts`, `usage`.
3. **P3.3** Generate & run initial Drizzle migration on Neon.
4. **P3.4** Add URL validator + protocol + private-IP blocker helper in `@probe/schemas`.
5. **P3.5** Implement `POST /api/runs` (validate URL, create project/run row).
6. **P3.6** Implement `GET /api/runs/[id]` & `GET /api/runs/[id]/report`.
7. **P3.7** Implement `POST /api/runs/[id]/cancel` & `POST /api/runs/[id]/retry`.
8. **P3.8** Implement `GET /api/projects`, `POST /api/projects`, `GET /api/projects/[id]/runs`.
9. **P3.9** Implement `GET /api/runs/[id]/events` (SSE progress stream endpoint).
10. **P3.10** Add rate limiting & structured API error responses.
11. **Test Gate:** Vitest API contract tests pass + live Neon CRUD smoke test passes.

---

### Day 4 — Dec 18: Playwright Core Scanner (`packages/runner`) — Part 1
1. **P4.1** Scaffold `packages/runner` with Playwright + TypeScript.
2. **P4.2** Build safe browser launcher (fresh context, timeouts, media blocking).
3. **P4.3** Attach `console`, `pageerror`, `requestfailed`, `response` listeners *before* navigation.
4. **P4.4** Implement SPA DOM stability wait helper (avoid hanging on `networkidle`).
5. **P4.5** Implement **Interstitial / CAPTCHA detector** (abort cleanly before AI calls).
6. **P4.6** Implement Desktop (`1440×900`), Tablet (`768×1024`), Mobile (`390×844`) WebP screenshots.
7. **P4.7** Implement deterministic DOM checks (horizontal overflow, broken images, clipping).
8. **P4.8** Detect React/Next/Vue hydration errors from console + DOM signals.
9. **P4.9** Detect slow APIs (`TTFB > 1500ms`), `4xx/5xx`, CORS failures, missing assets.
10. **P4.10** Dump structured JSON matching `@probe/schemas`.
11. **Test Gate:** Run scanner against 3 local fixture apps (broken JS, 500 API, mobile overflow) and verify 100% capture accuracy.

---

### Day 5 — Dec 19: Explorer Safe Mode, Perf, SEO & Passive Security (`packages/runner` — Part 2)
1. **P5.1** Build **Explorer Safe Mode** link/button/tab/modal discovery queue (max 25 actions / 50s).
2. **P5.2** Add destructive-keyword blocklist (`delete`, `pay`, `buy`, `checkout`, `logout`, `reset`).
3. **P5.3** Intercept & block `DELETE`/`PUT`/`PATCH` mutations in Safe Mode.
4. **P5.4** Capture Core Web Vitals (`LCP`, `CLS`, `INP`, `TTFB`) via `PerformanceObserver`.
5. **P5.5** Audit asset weight, oversized images, missing `width`/`height` attributes.
6. **P5.6** Audit SEO & social tags (`title`, `description`, `canonical`, `og:*`, `twitter:*`, `h1`, `alt`).
7. **P5.7** Integrate `@axe-core/playwright` contrast & tap-target (`< 44px`) checks.
8. **P5.8** Build passive Security Auditor: headers (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`).
9. **P5.9** Check cookie flags (`HttpOnly`, `Secure`, `SameSite`), mixed content, `.map` exposure.
10. **P5.10** Secret-like regex/entropy scanner (distinguishing public `pk_`/`anon` keys vs private secrets!).
11. **Test Gate:** Verify zero destructive clicks on test fixture + accurate detection of missing headers & exposed test secret.

---

### Day 6 — Dec 20: Scoring Engine (`packages/scoring`) & Gemini AI (`packages/ai`)
1. **P6.1** Build `packages/scoring` issue normalization pipeline.
2. **P6.2** Implement cross-module duplicate finding consolidation.
3. **P6.3** Implement weighted score formula (`30/25/20/15/10`) + hard caps for Critical load crashes/secrets.
4. **P6.4** Mark unavailable metrics explicitly as `not_tested` (never passing).
5. **P6.5** Build `packages/ai` wrapper around official `@google/genai` SDK (swappable provider interface).
6. **P6.6** Implement grounded **Visual & Mobile Critic** prompt (DOM telemetry + compressed screenshots).
7. **P6.7** Enforce Zod output validation & drop AI claims with `confidence < 0.75`.
8. **P6.8** Implement **Error Clusterer** (plain-English root cause explanation).
9. **P6.9** Implement **Copy Fix Prompt** generator (Cursor / Antigravity / Claude format).
10. **P6.10** Track token usage per run in `usage` table for real COGS measurement.
11. **Test Gate:** Vitest unit tests for scoring/caps/dedup + live Gemini smoke test on 2 real screenshots.

---

### Day 7 — Dec 21: End-to-End Integration (Web + Real Runs + Artifact Storage)
1. **P7.1** Create `apps/worker` standalone Node.js worker service.
2. **P7.2** Wire Redis + BullMQ job queue between `apps/web` and `apps/worker`.
3. **P7.3** Integrate Cloudflare R2 upload (presigned URLs, WebP screenshots, 30-day expiry).
4. **P7.4** Connect worker progress events to Redis Pub/Sub → SSE `/api/runs/[id]/events`.
5. **P7.5** Replace `demo-data.ts` on Dashboard, Live Audit, Report, and History with real DB queries.
6. **P7.6** Wire Issue Inspector to real screenshots + bounding boxes + stack traces.
7. **P7.7** Wire one-click **Copy Fix Prompt** button with toast confirmation.
8. **P7.8** Implement **Re-run & Compare** (Before/After score delta + resolved/regressed lists).
9. **P7.9** Wire Shareable `/reports/[scanId]` link + dynamic OG score card.
10. **P7.10** End-to-end test: paste live URL in browser → watch SSE progress → open real report.
11. **Test Gate:** 3 full real-world URL scans complete in `< 2 min` end-to-end with zero crashes.

---

### Day 8 — Dec 22: Probe CLI (`packages/cli`) — Localhost Zero-Tunnel
1. **P8.1** Scaffold `packages/cli` (`bin: probe` / `@probeqa/cli`).
2. **P8.2** Wire CLI directly to shared `packages/runner` against `http://localhost:3000` / `5173`.
3. **P8.3** Add `--local-only` flag (runs completely offline, zero telemetry uploaded).
4. **P8.4** Add secret redaction filter before any telemetry upload.
5. **P8.5** Build `POST /api/cli/session` device-code pairing + `POST /api/cli/telemetry`.
6. **P8.6** Wire `app/cli/page.tsx` live pairing status screen.
7. **P8.7** Add optional `--repo .` local file/line mapping using `ripgrep` / stack traces (never uploads full repo!).
8. **P8.8** Add proposed unified diff output + explicit developer approval prompt.
9. **P8.9** Add optional `--storage-state auth.json` for authenticated local testing.
10. **P8.10** Add clean terminal output using Probe ASCII header + score summary + report URL.
11. **Test Gate:** Audit a local buggy Next.js app with `npx probe http://localhost:3000` in both uploaded & `--local-only` modes.

---

### Day 9 — Dec 23: Auth, Security Hardening & Worker Isolation
1. **P9.1** Integrate GitHub OAuth sign-in (protect dashboard, history, quotas).
2. **P9.2** Implement usage limits (Free: 5 cloud / 15 CLI; track in `usage` table).
3. **P9.3** Add anonymous landing-page trial guard (1 run + Turnstile bot check).
4. **P9.4** Build Dockerfile for `apps/worker` with strict RAM/CPU limits & orphan Chrome reaper.
5. **P9.5** Configure SSRF egress proxy blocking `127.0.0.1`, RFC1918, `169.254.169.254`, `::1`, DNS rebinding.
6. **P9.6** Verify hard timeouts (`5s/action`, `90s/run`) & queue concurrency caps.
7. **P9.7** Audit private report IDs (unpredictable UUID/nanoid) + visibility toggle.
8. **P9.8** Publish `robots` / transparent User-Agent (`ProbeQA-Bot/1.0`) + opt-out header check.
9. **P9.9** Run security verification tests (attempt SSRF, non-HTTP scheme, oversized payload).
10. **P9.10** Add structured error logging & crash recovery across API + worker.
11. **Test Gate:** All SSRF tests rejected cleanly; 10 concurrent queued jobs complete with zero OOMs.

---

### Day 10 — Dec 24: Production Deploy, Real Beta Gauntlet & Polish
1. **P10.1** Deploy `apps/web` to Vercel (production env vars configured).
2. **P10.2** Deploy `apps/worker` Docker image to isolated worker host (Fly.io / Railway / Hetzner).
3. **P10.3** Verify Redis, Neon PG, R2, and Gemini API keys in production.
4. **P10.4** Run **15 real-world authorized web app audits** (indie SaaS, portfolios, SPAs).
5. **P10.5** Manually review every reported finding → target `≥90%` precision, eliminate false positives.
6. **P10.6** Measure exact real `$/run` COGS (compute + storage + Gemini tokens).
7. **P10.7** Fix top UI/UX rough edges on Desktop & Mobile (390px).
8. **P10.8** Polish official **Probe™** logo usage, favicons, OG images, dark/light contrast.
9. **P10.9** Add 3 real (permission-approved) before/after sample reports to Landing Page.
10. **P10.10** Record a crisp 45-second launch demo video (`URL drop → live scan → fix in Cursor → score jump`).
11. **Test Gate:** Production smoke test passes 100% on real desktop & mobile devices.

---

### Day 11 — Dec 25: Final QA, Docs, Launch Assets & Freeze
1. **P11.1** Code freeze on new features (bug fixes only).
2. **P11.2** Finalize Privacy Policy, Terms of Service, and bot opt-out page.
3. **P11.3** Finalize CLI README, quickstart docs, and web onboarding tooltips.
4. **P11.4** Draft launch posts: X/Twitter thread, LinkedIn post, Show HN, Reddit (`r/SideProject`, `r/nextjs`).
5. **P11.5** Verify email/waitlist/feedback widget captures beta tester reports.
6. **P11.6** Re-verify backups, rate limits, R2 expiry, and spend alerts on Gemini/cloud host.
7. **P11.7** Run full Vitest + Playwright E2E regression suite on production build.
8. **P11.8** Test fresh-user flow end-to-end (sign up → scan → report → Copy Fix Prompt → CLI run).
9. **P11.9** Pre-publish CLI package dry-run (`npm pack`).
10. **P11.10** Final GO / NO-GO founder checklist sign-off.
11. **Test Gate:** Zero critical/blocker bugs open. Ready for launch!

---

### 🎂 LAUNCH DAY — Saturday, December 26, 2026
1. Publish CLI package & announce live URL.
2. Post **X / Twitter launch thread**: *"Built my own QA company by my birthday — drop your URL below and I'll reply with your app's Probe score & top fixes."*
3. Share in Cursor / Lovable / Bolt / Antigravity / Indie Hacker communities.
4. Monitor worker queue, error logs, Gemini token spend, and real user feedback in real time.
5. Celebrate shipping **Probe™** — Day 1 of your independent company!
