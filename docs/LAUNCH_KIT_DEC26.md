# Probe™ — Dec 26, 2026 Birthday Launch Kit

**Tagline:** *Find what breaks before your users do.*  
**Verified Live Proof Points:**
- **Real production bugs caught on `orm.drizzle.team`:** Probe's 6-Agent Colored Cursor Swarm caught **2 uncaught JS crashes** (`toggleBurgerMenu` & `changeNpmTab` redeclaration errors) plus real tablet/mobile overlapping controls (`"How to upgrade?" & "Talk to creator"`) in `14.1s` (`59/100` hard score cap).
- **Hacker News (`news.ycombinator.com`):** **`96/100`** (`11` pages crawled in `10.3s`, `5/5` exact deterministic findings, zero false-positive inline wrapped-link overlaps).
- **Probe self-audit (`/app` & `/`):** **`93/100`** on `/app` (`15.5s`) and **`87 → 100/100`** optimization loop (`7` pages, `18` actions).

---

## 1. X / Twitter Launch Thread
**Tweet 1:**
> Today is my birthday. So I shipped my own developer-tools company: **Probe™**.
>
> Drop any URL → watch **6 color-coded AI QA agents** (`Explorer`, `Clicker`, `Forms`, `Layout`, `Errors`, `A11y`) test your app live on one viewport, scrub the **Multi-Track Bug Timeline**, inspect **Bug Spotlight Popovers**, and copy exact fix prompts in ~15 seconds.
>
> Drop your URL below and I'll reply with your Probe score.

**Tweet 2 (Live Demo Proof):**
> First external docs site we tested: `orm.drizzle.team`.
>
> In 14 seconds our 6-agent swarm clicked `Get Started` & `Studio` and caught **2 real uncaught JS crashes** (`toggleBurgerMenu` and `changeNpmTab` redeclaration errors) + real mobile overlapping controls — with clickable crosshair reticles and targeted Copy Fix Prompts.
>
> On Hacker News (`news.ycombinator.com`): `96/100`, 5/5 exact findings, zero false-positive wrapped-link overlaps.

**Tweet 3:**
> Built for indie devs shipping fast with Cursor, Antigravity, Claude Code, Lovable, Bolt, and Replit.
>
> Includes:
> - **6-Agent Colored Cursor Swarm** (Replay `0.5×/1×/2×`, Heatmap, War Room Feed, `Next Bug`)
> - **Code Review Studio** (drag-and-drop, inline issue gutters, `.patch` export, GitHub PR comments)
> - **Windows Desktop (`Probe-Setup-0.1.0.exe`)** + **Zero-Tunnel Localhost CLI**
> - **Report `Mark Fixed` Projected Score (`59 → 93/100`)** & live SVG README Badges
>
> Try it → [YOUR_LIVE_URL]

---

## 2. Show HN Draft
**Title:** `Show HN: Probe – 6-agent live browser QA swarm & Copy Fix Prompts in ~15s`
> Hi HN, I built Probe because shipping fast with AI coding tools makes it way too easy to miss silent console errors, 4xx/5xx requests, overlapping controls, or broken buttons.
>
> Probe runs 6 distinct color-coded agents (`Explorer`, `Clicker`, `Forms`, `Layout`, `Errors`, `A11y`) over a single Playwright viewport with:
> - Live vector cursors, click heatmap, Multi-Track Bug Timeline, and anchored Bug Spotlight Popovers
> - `getClientRects()` overlap checks (eliminating multi-line wrapped inline-link false positives) and route-order click deduplication
> - Report triage with live Projected Score calculation (`Mark Fixed`) and targeted Copy Fix Prompts
> - Zero-tunnel local CLI mode (`--local-only`) and a native Windows Desktop app (`Probe-Setup-0.1.0.exe`)
>
> Unavailable checks are marked `Not Tested` rather than passing, and scores cap at 59 on confirmed uncaught crashes. Feedback on false positives or edge cases is very welcome.

---

## 3. Reddit (`r/SideProject`, `r/nextjs`, `r/webdev`)
**Title:** `I built a 6-agent browser QA swarm that tests URLs or localhost in ~15s (live colored cursors, Replay timeline & Copy Fix Prompts)`
> Body: Short story + screenshot of `final_step_22.png` (Dark-mode 6-agent swarm with open Bug Spotlight Popover on `orm.drizzle.team`) + link + invite to drop URLs in comments for free live audits.

---

## 4. 45-Second Launch Demo Video Shot List
1. `0–6s`: Paste URL on Probe `/` (or press `⌘K`) → click **Launch 6-Agent Scan**.
2. `6–18s`: Watch all **6 colored bot cursors** (`Explorer`, `Clicker`, `Forms`, `Layout`, `Errors`, `A11y`) sweep `orm.drizzle.team` live with War Room ticker firing.
3. `18–28s`: Press **`N`** (`Next Bug`) → click red crosshair reticle **`1`** → open Bug Spotlight Popover showing the real `toggleBurgerMenu` crash → click **Copy Fix Prompt**.
4. `28–38s`: Open `/app/reports/[id]` → click **Mark Fixed** → watch **Projected Score jump `59 → 93/100`**, plus switch briefly to `/app/code-review` inline issue gutters & `.patch` export.
5. `38–45s`: Probe™ logo + *"Find what breaks before your users do."*
