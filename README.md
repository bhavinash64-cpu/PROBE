# Probe

> **Find what breaks before your users do.**

Independent AI-assisted application quality assurance, **6-Agent Colored Cursor Swarm** testing, and static/AI code review platform built for developers shipping fast with Cursor, Antigravity, Claude Code, Lovable, Bolt, Replit, and modern web stacks.

---

## Four Ways to Run Probe

1. **Probe Web (`/app`):** Slim 4-link workspace (`Home`, `Swarm`, `Runs`, `Code`) with a **6-Agent Live Swarm** (`Explorer`, `Clicker`, `Forms`, `Layout`, `Errors`, `A11y`) operating on one shared Chromium viewport—featuring **Replay Scrubber** (`0.5×` / `1×` / `2×`), **Multi-Track Bug Timeline** (`N` next bug), **Bug Spotlight Popovers**, **War Room Live Feed**, **Click Heatmap**, **Report `Mark Fixed` Projected Score triage**, **Before/After Visual Diff Slider**, and shareable `/r/[scanId]` scorecards + live `/api/runs/[id]/badge.svg` README badges.
2. **Windows Desktop App (`apps/desktop`):** Native Electron 35 desktop client (`Probe-Setup-0.1.0.exe` & `Probe.exe`) with frameless Light/Dark theme integration, folder picker, direct localhost scans, and a built-in standalone **Offline Studio** (`assets/offline-studio.html`).
3. **Zero-Tunnel Localhost CLI (`@probe/cli`):** Audit `localhost` behind firewalls with `--local-only`, `--stress`, `--repo .`, `--patch-out`, `--apply`, `--upload`, `probe login` device pairing, and `probe review . --changed --ai`.
4. **Code Reviewer (`@probe/reviewer` + `/app/code-review`):** Drag-and-drop snippet analysis with **line-numbered inline issue gutters**, clickable category score filters, **`Export .patch`**, **Copy GitHub PR Comment** Markdown export, and optional **NVIDIA NIM / OpenRouter** deep review across local directories and public GitHub repos.

---

## Monorepo Architecture

```text
probe/
├── apps/
│   ├── web/         # Next.js 15 App Router UI + 14 REST/SSE endpoints + Drizzle/Neon store
│   ├── worker/      # Isolated Playwright worker pool + HTTP/NDJSON Cloud Run server
│   └── desktop/     # Windows Electron 35 desktop client + standalone Offline Studio
├── packages/
│   ├── runner/      # Shared 6-agent Playwright explorer, getClientRects() overlaps, Forms & CWV
│   ├── reviewer/    # Static security/reliability/a11y/GitHub analyzer + AI deep review
│   ├── scoring/     # Weighted 30/25/20/15/10 scoring, hard caps, diff comparison & COGS
│   ├── ai/          # Grounded NVIDIA NIM & OpenRouter multimodal critique wrapper
│   ├── cli/         # CLI runner (`scan`, `review`, `login`, `logout`)
│   ├── database/    # Drizzle ORM schema & Neon PostgreSQL migrations
│   └── schemas/     # Shared Zod contracts & async DNS/SSRF URL guard
└── infrastructure/
    ├── docker/      # Dockerfile.web, Dockerfile.worker, .dockerignore & docker-compose.yml
    └── gcp/         # Google Cloud Run Cloud Build pipeline & deployment guide
```

---

## Quickstart (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Configure apps/web/.env.local from .env.example
#    (DATABASE_URL, NVIDIA_API_KEY / OPENROUTER_API_KEY)

# 3. Verify & start Probe Web
npm run typecheck
npm test
npm run build --workspace=@probe/web
npm run start --workspace=@probe/web -- -p 3000
```

Run CLI directly from the repo today *(until `@probe/cli` is published to npm)*:
```bash
node packages/cli/dist/index.js scan http://localhost:3000 --local-only
node packages/cli/dist/index.js scan http://localhost:3000/app --no-ai --upload http://localhost:3000
node packages/cli/dist/index.js review . --changed --ai
```

Package Windows installer:
```bash
npm run dist:win --workspace=@probe/desktop
```

## Documentation & Launch Specs
- [Product Requirements (PRD)](./docs/PRD.md)
- [Roadmap & Checklist](./docs/ROADMAP.md)
- [Architecture](./docs/ARCHITECTURE.md)
- [Security & Privacy](./docs/SECURITY.md)
- [Progress Log](./docs/PROGRESS.md)
- [Google Cloud Run Deployment](./infrastructure/gcp/deploy-worker.md)
- [Dec 26 Launch Kit](./docs/LAUNCH_KIT_DEC26.md)
- [Interactive Dec 26 Tracker](./docs/tracker.html)
