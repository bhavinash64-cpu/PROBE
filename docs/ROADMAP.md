# Probe — Development Roadmap

> Interactive visual checklist & UI board: https://www.figma.com/board/cTTNkG8m3jawojCD44dDWS

- **Phase 0 — Foundation** (Current — in progress)
  - [x] Product PRD, architecture, security, and research docs created
  - [x] FigJam interactive roadmap, checklist, prompt templates, and UI wireframes created
  - [x] Monorepo `package.json` workspaces manifest & `.env.example` scaffolded
  - [ ] Install Node.js LTS & verify `npm install` + `tsc` + `vitest`
  - [ ] Next.js App Router shell & `/api/health`
  - [ ] Neon PostgreSQL + Drizzle initial migrations
  - [ ] Shared Zod report & issue schemas (`packages/schemas`)

- **Phase 1 — Core Scanner**
  - [ ] Playwright runner (`packages/runner`) for public URLs & localhost
  - [ ] URL validation + SSRF guard
  - [ ] Console, `pageerror`, hydration & network `4xx/5xx`/CORS collectors
  - [ ] Desktop (`1440×900`), Tablet (`768×1024`), Mobile (`390×844`) screenshots
  - [ ] Deterministic DOM checks (overflow, broken images, tap targets)
  - [ ] Automated Vitest + Playwright tests against local fixture pages

- **Phase 2 — Intelligence Layer**
  - [ ] Issue normalization & duplicate consolidation
  - [ ] Severity classification (`Critical`, `Warning`, `Polish`) + weighted scoring engine
  - [ ] Gemini integration (`@google/genai`) with Zod-validated output
  - [ ] Grounded visual critique (evidence-required, confidence threshold)
  - [ ] Performance (LCP/CLS/INP/TTFB) & passive security/privacy collectors

- **Phase 3 — Probe Web Application**
  - [ ] Landing page with URL input & Web/CLI toggle
  - [ ] Live Audit split view with SSE progress stream
  - [ ] Audit Report dashboard + Issue Inspector + Copy Fix Prompt
  - [ ] Light & Dark themes (Linear/Vercel/Claude aesthetic)
  - [ ] Scan history & project view

- **Phase 4 — Probe CLI**
  - [ ] `packages/cli` runnable against `localhost` with zero tunnel
  - [ ] Device-code authentication & pairing
  - [ ] Telemetry sanitization & secret redaction
  - [ ] `--local-only` privacy mode
  - [ ] Optional `--storage-state` auth support

- **Phase 5 — Fix & Verify**
  - [ ] Local repository source mapping (`ripgrep` / stack trace)
  - [ ] Unified diff patch proposals (developer approval required)
  - [ ] Before/after score comparison & side-by-side screenshots
  - [ ] Shareable report links

- **Phase 6 — Hardening & Operations**
  - [ ] Isolated Docker worker containers + egress filtering
  - [ ] SSRF & DNS rebinding verification tests
  - [ ] Redis + BullMQ concurrency, timeouts, resource caps
  - [ ] Usage quotas, rate limits, R2 artifact expiration
  - [ ] Measure real per-run COGS

- **Phase 7 — Private Beta**
  - [ ] 20–30 invited testers, 100+ authorized audits
  - [ ] ≥90% precision on manually reviewed actionable findings
  - [ ] Zero known critical infrastructure vulnerabilities
  - [ ] Docs, onboarding, privacy policy, and real before/after demos
