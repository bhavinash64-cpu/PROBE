# Probe

> **Find what breaks before your users do.**

Independent AI-assisted application quality assurance, browser chaos testing, and static/AI code review platform built for developers shipping fast with Cursor, Antigravity, Claude Code, Lovable, Bolt, Replit, and modern web stacks.

---

## Four Ways to Run Probe

1. **Probe Web (`/app`):** Drop any public URL → bounded Playwright browser exploration across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) with SSE live streaming, Visual Diff Slider, Copy Fix Prompts, and shareable `/r/[scanId]` scorecards + live `/api/runs/[id]/badge.svg` README badges.
2. **Windows Desktop App (`apps/desktop`):** Native Electron 35 desktop client (`Probe-Setup-0.1.0.exe` & `Probe.exe`) with frameless Light/Dark theme integration, folder picker, direct localhost scans, and a built-in standalone **Offline Studio** (`assets/offline-studio.html`).
3. **Zero-Tunnel Localhost CLI (`@probe/cli`):** Audit `localhost` behind firewalls with `--local-only`, `--stress`, `--repo .`, `--patch-out`, `--apply`, `--upload`, `probe login` device pairing, and `probe review . --changed --ai`.
4. **Code Reviewer (`@probe/reviewer` + `/app/code-review`):** Static security/reliability/a11y analysis + optional **NVIDIA NIM / OpenRouter** deep review across local directories, public GitHub repos/files, and snippets with 1-click **Copy GitHub PR Comment** Markdown export.

---

## Monorepo Architecture

```text
probe/
├── apps/
│   ├── web/         # Next.js 15 App Router UI + 14 REST/SSE endpoints + Drizzle/Neon store
│   ├── worker/      # Isolated Playwright worker pool + HTTP/NDJSON Cloud Run server
│   └── desktop/     # Windows Electron 35 desktop client + standalone Offline Studio
├── packages/
│   ├── runner/      # Shared Playwright explorer, DOM/CWV/header/secret/prefetch collectors
│   ├── reviewer/    # Static security/reliability/a11y/GitHub analyzer + AI deep review
│   ├── scoring/     # Weighted 30/25/20/15/10 scoring, hard caps, diff comparison & COGS
│   ├── ai/          # Grounded NVIDIA NIM & OpenRouter multimodal critique wrapper
│   ├── cli/         # CLI runner (`probe scan`, `probe review`, `probe login`, `probe logout`)
│   ├── database/    # Drizzle ORM schema & Neon PostgreSQL migrations
│   └── schemas/     # Shared Zod contracts & async DNS/SSRF URL guard
└── infrastructure/
    ├── docker/      # Dockerfile.web, Dockerfile.worker & docker-compose.yml
    └── gcp/         # Google Cloud Run Cloud Build pipeline & deployment guide
```

---

## Quickstart (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Configure apps/web/.env.local from .env.example
#    (DATABASE_URL, NVIDIA_API_KEY / OPENROUTER_API_KEY)

# 3. Build shared packages & start Probe Web
npm run typecheck
npm test
npm run build --workspace=@probe/web
npm run start --workspace=@probe/web -- -p 3000
```

Run CLI against localhost:
```bash
npx @probe/cli scan http://localhost:3000 --local-only
npx @probe/cli review . --changed --ai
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
