# Probe — Technical & Market Research Notes

> Record source links and research dates. Separate verified facts from assumptions and recommendations.

## Research Log — 2026-12-14

### Verified Local Environment Facts
- OS: Windows 10/11 (PowerShell 5.1).
- Git: `git version 2.43.0.windows.1` available on PATH.
- Node/npm: `C:\Users\91903\.local\bin\node.cmd` points to a missing executable (`C:\Users\91903\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe`). System-wide Node.js LTS is **not** installed.
- Figma MCP: Authenticated as `bhavi nash` (`team::1637774490092233631`). FigJam board created successfully.

### Architectural Decisions Grounded in Current Ecosystem Constraints
1. **Google Gemini SDK (`@google/genai`):** Use the official unified `@google/genai` package rather than deprecated legacy SDKs.
2. **Playwright Worker Isolation:** Serverless runtimes (e.g. Vercel Functions) impose bundle size, memory, and timeout limits unsuitable for full Chromium exploration; isolate workers in Docker on a dedicated host.
3. **SSRF & DNS Rebinding:** Validate target IPs at **connection time** via an egress-filtering proxy rather than relying solely on pre-flight URL regex checks.
4. **Localhost Auditing:** Execute Playwright locally in `packages/cli` rather than tunneling `localhost` to cloud servers.

### Open Research Items (Next Session)
- [ ] Verify exact availability of npm package name `probe` vs `@probeqa/cli` once Node/npm is installed (`npm view probe`).
- [ ] Check latest pricing for Gemini Flash vision input tokens and Cloudflare R2 free/paid tiers before committing Phase 6 limits.
- [ ] Evaluate **Smokescreen** (or lightweight Node/Go egress proxy) for Docker worker SSRF isolation.
- [ ] Review `@axe-core/playwright` compatibility with the chosen Playwright version.
