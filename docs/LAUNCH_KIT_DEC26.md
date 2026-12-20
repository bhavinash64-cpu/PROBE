# Probe™ — Dec 26, 2026 Birthday Launch Kit

**Tagline:** *Find what breaks before your users do.*  
**Verified Proof Points:**
- Audited Probe's own workspace (`http://localhost:3000/app` across 7 pages & 18 mouse actions): **`87/100 → 100/100`** (`Issues: 7 → 0`, `Duration: 24.2s → 11.1s`) after batching Neon queries (`GET /api/findings/recent`), removing duplicate DB health pings, and enlarging mobile tap targets (`>= 44px`).
- Earlier landing-page audit: **`96/100 → 100/100`** (`16.4s → 14.2s`) after adding security headers (`CSP`, `XFO`, `XCTO`, `Referrer-Policy`) and `44px` tap targets.

---

## 1. X / Twitter Launch Thread
**Tweet 1:**
> Today is my birthday. So I shipped my own developer-tools company: **Probe™**.
>
> Drop any URL (or run `probe scan http://localhost:3000 --local-only`) → get console/network errors, mobile layout checks, passive security headers, SEO, Copy Fix Prompts & a score / 100 in seconds.
>
> Drop your URL below and I'll reply with your Probe score.

**Tweet 2 (Proof):**
> First app we tested was Probe itself.
>
> Run #1: `96/100` (5 real issues — missing CSP, HSTS/XFO/XCTO/Referrer-Policy + 6 mobile tap targets < 44px)
> Fixed in 2 minutes.
> Run #2: `100/100` (0 issues) in `14.2s`.
>
> Zero tunnels for localhost. Safe Mode by default. Evidence-backed.

**Tweet 3:**
> Built for developers shipping fast with Cursor, Antigravity, Claude Code, Lovable, Bolt, and Replit.
>
> Includes **Windows Desktop (`Probe-Setup-0.1.0.exe`)**, **GitHub Repo / CLI Code Reviewer (`probe review`)**, **Visual Screenshot Diff Slider**, **Copy All Fixes Prompts**, and live **GitHub README SVG Badges**.
>
> Try it → [YOUR_LIVE_URL]

---

## 2. Show HN Draft
**Title:** `Show HN: Probe – 15-second pre-flight QA & Copy Fix Prompts for web apps`
> Hi HN, I built Probe because shipping fast with AI coding tools makes it way too easy to miss silent console errors, 4xx/5xx requests, missing security headers, or tiny mobile tap targets.
>
> It uses a shared Playwright runner (`@probe/runner`) across two modes:
> 1. **Web (Safe Mode):** Paste a public URL. Blocks destructive actions & HTTP DELETE/PUT/PATCH mutations, rejects SSRF/private IPs, respects bot challenges without bypassing.
> 2. **CLI (zero tunnel):** Run `probe scan http://localhost:3000 --local-only` directly on your machine. Nothing leaves localhost unless you choose to upload.
>
> We mark unavailable metrics as `Not Tested` rather than passing, and hard-cap scores at 59 on confirmed uncaught crashes or exposed private secrets. Feedback on false positives is very welcome.

---

## 3. Reddit (`r/SideProject`, `r/nextjs`, `r/webdev`)
**Title:** `I built a pre-flight QA tool that audits localhost or public URLs in ~15 seconds (and outputs Copy Fix Prompts)`
> Body: Short story + our real `96 → 100` self-audit table + link + invite to drop URLs in comments for free audits.

---

## 4. 45-Second Launch Demo Video Shot List
1. `0–5s`: Paste URL on clean Probe™ landing page → click **Run Audit**.
2. `5–18s`: Terminal/Live run hits 100% (`96/100`, 5 real issues caught: 4 security headers + 6 mobile tap targets).
3. `18–30s`: Click **Copy Fix Prompt** → paste into Cursor/Antigravity → apply diff (`next.config.ts` + `min-h-11`).
4. `30–40s`: Re-run `probe scan http://localhost:3100 --local-only` → **`100/100` (0 issues) in `14.2s`**.
5. `40–45s`: Probe™ logo + *"Find what breaks before your users do."*
