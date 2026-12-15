# PROBE UI PROGRESS — Master Brand & Redesign Tracker

**Last Updated:** December 15, 2026  
**System:** PROBE PRECISION SYSTEM 1.0  
**Core Theme:** AI-Assisted Application QA, Glitch/Error Discovery & Evidence-First Diagnostics (Zero Chat-App Cloning)

---

## Stage A — Design & Repository Audit (Completed)

### What Exists and Works Today
- **Monorepo & Engine (`8` packages/apps):** `@probe/schemas` (Zod + SSRF guard), `@probe/database` (Drizzle + Neon PostgreSQL 6 tables), `@probe/runner` (Playwright console/network/hydration/CWV/SEO/security/viewport collector), `@probe/scoring` (`30/25/20/15/10` weighted scorer + `59` hard cap + `Copy Fix Prompt`), `@probe/ai` (`@google/genai` grounded screenshot analyzer), `@probe/cli` (localhost zero-tunnel scanner), `@probe/worker` + Dockerfile, and `@probe/web` (Next.js `15.5.29`, React `19`, Tailwind CSS v4).
- **Verified Checks:** `17/17` Vitest tests (`schemas` 7/7, `runner` 5/5, `scoring` 5/5), `npx tsc --noEmit` (`0` errors), `npm run build --workspace=@probe/web` (`18/18` routes), live Neon PG persistence (`cli_55bbda005849` `100/100`).
- **46 shadcn/ui components** + `lucide-react` + `recharts` + `cmdk` + `sonner` + `next-themes` already installed in `apps/web`.

### Design Gaps Found vs. Master Brand Identity 1.0
1. **Copied Reference Layout (`r2-shell.tsx` & `/app/page.tsx`):** Currently mimics a chat assistant (`228px` warm-stone sidebar with circular `Pin/Inbox/+` buttons, centered chat bubble `"Hi, I'm Probe"`, `A-F` prompt list, bottom chat composer, and right `312px` `"Probe Browser"` computer drawer) instead of an original QA glitch-finding control center.
2. **Typography Mismatch (`layout.tsx` & `globals.css`):** Currently loads `Inter` (`--font-inter`) and `JetBrains_Mono` (`--font-jetbrains-mono`), whereas Master Brand Identity 1.0 locks **Geist Sans** + **Geist Mono** and fixed scale (`56 / 28 / 22 / 18 / 15 / 14 / 13 / 12 / 11`).
3. **Color Palette Mismatch (`globals.css`):** Currently uses warm-stone (`#F3F2EE`) and obsidian monochrome, missing **Probe Electric Indigo (`#4E5BFF` / `#838BFF`)**, **Probe Signal Lime (`#C9F26F` / `#D6F58B`)**, Light surfaces (`#F7F8FA`, `#FFFFFF`, `#F1F3F6`, `#EAEDF2`), Dark surfaces (`#0B0F17`, `#111827`, `#161E2E`, `#1C2638`), and exact semantic tokens (`#027A48`, `#B54708`, `#D92D20`, `#175CD3`).
4. **Layout & Navigation Drift:** Missing dedicated `Overview` health/glitch dashboard (`/app` is currently a chat box), missing standardized `248px` (`72px` collapsed) left sidebar + `64px` topbar + `1440px` (`32px`/`24px`/`16px` responsive padding) `AppShell`.
5. **Logo Clarification Needed:** `logo.tsx` currently renders the broken-ring aperture mark from `brand/LOGOS.png` (approved in Session 2), while Section 09 specifies four directional scanning brackets + central precision point. Founder decision needed before Stage B lock.

---

## Needed Tabs & Product Screens (10 Core Surfaces)

### Primary Persistent Sidebar Tabs (`248px` expanded / `72px` collapsed)
1. **Overview (`/app`):** QA command deck — recent overall scores, open `Critical` / `Warning` glitches across sites, quick-launch URL bar + Web/Local CLI mode toggle, active scan strip, real Neon KPIs only (zero fake data).
2. **New Scan (`/app/new-scan`):** Target URL input (SSRF-validated), Execution Mode (`Safe Cloud` vs `Localhost CLI`), Depth (`Quick`, `Standard`, `Thorough`), Viewports (`Desktop 1440`, `Tablet 768`, `Mobile 390`), Category toggles, AI Critic toggle.
3. **Projects (`/app/projects`):** Tracked applications & domains backed by Neon `/api/projects`, score trend, latest run status, quick re-scan.
4. **Scan History (`/app/history`):** Filterable Neon `/api/runs` ledger (site, mode, status), 2-run Before/After comparison drawer/modal.
5. **CLI (`/app/cli`):** Localhost zero-tunnel workflow (`npx @probe/cli scan http://localhost:3000 --upload`), `--local-only` privacy mode, flags reference, interactive terminal output.
6. **Settings (`/app/settings`):** General/workspace health (`/api/health`), AI engines status (Gemini + OpenRouter), Appearance (`System` / `Light` / `Dark`), Privacy/Safe Mode rules, workspace export.

### Dedicated Scan & Inspection Flows (Launched from Overview / New Scan / History)
7. **Live Scan (`/app/live`):** Real-time glitch hunt telemetry — step-by-step Explorer/Error/Visual/Security/Performance SSE feed, HTTP/console fault counter, cancel action.
8. **Scan Report & Issue Inspector (`/app/reports/[scanId]`):** Centerpiece of PROBE — Score Ring, 5 category scores (strictly showing `Not Tested` where unmeasured), Confirmed Technical Evidence tab vs Separate AI Suggestions tab, Coverage breakdown, and right-hand Split **Issue Inspector** (Severity pill, Confidence %, Selector/Stack Trace/Network evidence, Screenshot preview when persisted, Suggested Fix, One-Click `Copy Fix Prompt`).

### Public Marketing & Trust Surfaces
9. **Marketing Landing (`/`):** PROBE Precision System hero (`Your application deserves a proper pre-flight check.`), live URL pre-flight launcher, authentic glitch-detection workflow showcase (no copied layouts).
10. **Trust & Bot Policy (`/privacy`, `/terms`, `/bot`):** Safe Mode guarantees, zero-upload privacy rules, `ProbeQA-Bot/1.0` documentation.

---

## Implementation Stages (Checklist)

- [x] **Stage A — Design Audit** (Repository, typography, colors, routes, copied-chrome findings documented)
- [ ] **Stage B — Design Foundation** (`styles/design-tokens.css`, `Geist` Sans & Mono in `layout.tsx`, locked logo decision, `components/ui/*` standardized heights/radii, Light & Dark theme perfection)
- [ ] **Stage C — Application Shell** (`AppShell`: `248px`/`72px` collapsible `Sidebar`, `64px` `Topbar` with quick scan & theme switch, `1440px` main stage, mobile sheet navigation)
- [ ] **Stage D — Product Pages** (1. Overview -> 2. New Scan -> 3. Live Scan -> 4. Scan Report -> 5. Issue Inspector -> 6. Projects -> 7. Scan History -> 8. CLI -> 9. Settings -> 10. Marketing Landing)
- [ ] **Stage E — QA & Sign-Off** (`tsc`, `next build`, `vitest`, 0 console/network errors across Desktop 1440, Tablet 768, Mobile 390 in both Light & Dark themes + real verification screenshots)
