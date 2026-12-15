# Probe — Product Requirements Document (PRD)

**Version:** 1.0  
**Status:** Founding blueprint — approved direction  
**Product:** Independent developer-tools SaaS  
**Tagline:** Find what breaks before your users do.  
**Launch Strategy:** Private beta

## 1. Mission & Vision
- **Mission:** Make reliable application testing accessible to every developer.
- **Vision:** Become the quality assurance layer between AI-assisted application development and production deployment.
- **Core Value Proposition:** Build faster. Discover problems earlier. Fix with evidence. Ship confidently.

## 2. Target Audience
- **Primary:** AI-assisted developers (Cursor, Antigravity, Claude Code, Lovable, Bolt, Replit).
- **Secondary:** Indie hackers, freelancers, small agencies, early-stage startups, small engineering teams.
- **Initial ICP:** An individual developer who builds and deploys multiple web apps and wants a fast, trustworthy pre-flight check before every release.

## 3. Core Product Modules
1. **Explorer:** Safe public exploration (default) & authorized Local Development Mode across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`).
2. **Error & Network Hunter:** Uncaught JS exceptions, unhandled rejections, failed requests, HTTP `4xx/5xx`, hydration errors, CORS failures, slow APIs, missing assets, navigation failures.
3. **Visual & Mobile Critic:** Deterministic checks (overflow, overlap, clipping, broken images, tap targets, contrast) + evidence-grounded AI critique via Gemini.
4. **Security & Privacy Auditor:** Passive checks (secret-like values vs public keys, security headers, cookie flags, source maps, mixed content, unsafe external links). No exploit attempts or brute forcing.
5. **Performance & SEO Auditor:** LCP, CLS, INP (where measurable), TTFB, asset weight, image optimization, titles, metadata, canonical, OG/Twitter tags, headings, alt text.
6. **Code Fixer (CLI Repo Mode):** Local file correlation, limited context extraction, suggested unified diffs, Copy Fix Prompt, verification instructions. Developer approval required.

## 4. Scoring Model & Severity
$$\text{Overall Score} = 0.30\,\text{Reliability} + 0.25\,\text{UI/UX} + 0.20\,\text{Performance} + 0.15\,\text{Security} + 0.10\,\text{SEO/A11y}$$

- **Score caps** apply for confirmed severe issues (e.g., initial load crash or verified exposed private secret).
- **Missing measurements** are marked `Not Tested`, never treated as passing.
- **Severity tiers:** `Critical`, `Warning`, `Polish`.
- **AI observations** carry explicit confidence scores and must cite screenshot or DOM evidence.

## 5. Core Screens
1. Landing Page (`/`): URL input, Web/CLI switch, Safe Mode badge, Run Audit CTA, sample reports.
2. Live Audit (`/runs/[id]`): 2-column split (live viewport/context left, execution timeline right).
3. Audit Report (`/reports/[id]`): Score header, category breakdown, prioritized issues, Copy Fix Prompt, Issue Inspector.
4. History & Comparison (`/dashboard`): Run history, trendline, resolved vs regressed diff, before/after screenshots.
5. CLI Connection (`/cli`): `npx probe` command, device pairing, local-only privacy mode.
6. Settings (`/settings`): Profile, Light/Dark themes, usage limits, privacy controls, credentials.

## 6. MVP Scope Boundaries
- **Must ship:** URL submission, Localhost CLI, Playwright runner, desktop/mobile screenshots, console/network collection, visual checks, AI visual critic, security headers, perf metrics, issue classification, evidence-backed scoring, Copy Fix Prompt, report dashboard, light/dark themes.
- **Deferred (not in initial beta):** Full GitHub PR automation, team workspaces, advanced authenticated cloud scanning, autonomous code modifications, continuous monitoring, native mobile app testing, enterprise compliance certifications.

## 7. Known Gaps Identified During PRD Review
1. **Local Node runtime missing on current dev machine:** `C:\Users\91903\.local\bin\node.cmd` points to a missing binary; must install Node.js LTS before running installs, Vitest, or Playwright locally.
2. **Workspace directory lock:** Folder is still named `TESTING` because Windows locks the active IDE root; rename to `probe` after closing the folder.
3. **Worker hosting choice:** Vercel hosts web/API, while Playwright workers require an isolated Docker host (Fly.io / Railway / Hetzner) — final vendor selection needs founder approval before paid commitment.
4. **Artifact storage:** R2 credentials and lifecycle expiration policy (e.g., 30 days) need to be provisioned in Phase 2/6.
5. **Domain & npm availability:** Confirm `probe` npm package name (or scoped `@probeqa/cli`) before publishing.
