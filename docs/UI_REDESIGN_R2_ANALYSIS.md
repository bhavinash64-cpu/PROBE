# Probe™ — Deep UI/UX Redesign Analysis (`r2` Reference Study)

**Date:** December 15, 2026  
**Source Analyzed:** `temp(reference) delete at last/r2/` (`Screenshot (10438).png` – `Screenshot (10481).png`, 44 captures) + `r1` (`10424`–`10436`).  
**Target:** Premium cross-platform desktop application aesthetic (Windows 11 Electron + future macOS native shell + responsive web).

---

## 1. Visual Architecture Extracted from `r2`

| Pattern | Observed in `r2` | Probe™ Upgraded Adaptation |
| :--- | :--- | :--- |
| **Window Shell** | Warm-stone frame (`#F3F2EE`) / Obsidian dark (`#0D0D0F`) with a floating rounded sheet (`rounded-[20px]`) inside, hairline borders, draggable titlebar. | Floating rounded-2xl/3xl main workspace sheet separated from warm sidebar frame, centered titlebar indicator (`● Probe workspace · <Page>`). |
| **Centered Pill Header Bar** | Top-centered pill selector (`Bot ▾`), AI/Model selector pill (`gemini-flash-latest ▾`), Screen toggle icon (`Monitor`). | **Probe Target Pill** (`Probe · Safe Mode ▾`) + **Engine Pill** (`Gemini 2.5 Flash ▾` with dropdown showing Provider, Model & Depth) + **Probe Browser** right-panel toggle. |
| **Quick-Start Card (`A`–`F`)** | Clean bordered card *"Pick a starting point"* with 6 keyboard-shortcut rows (`A`–`F`). | Interactive **`A`–`F` Pre-Flight Quick-Launch Card** wired to real keyboard shortcuts (`A` Public URL, `B` Localhost CLI, `C` Mobile 390px, `D` Passive Security, `E` Perf & CWV, `F` Compare Runs). |
| **Right "Computer" Panel** | `2×3` execution tile grid (`Auto`, `Cloud`, `Private`, `This PC`, `Browser`, `Off`) + preview frame + pill address bar. | **`Probe Browser` Panel**: `2×3` QA Mode/Viewport picker (`Auto`, `Cloud Safe`, `Local CLI`, `Desktop`, `Mobile`, `Off`) + live viewport frame + pill URL bar + compact `0/25 actions` budget popover. |
| **Settings Modal** | Searchable left nav (`Search settings /`), grouped rounded-xl card rows, `Usage & Spend` tab with big KPI numeral, segmented `System / Light / Dark` pill. | Clean searchable **Probe Settings** covering `General`, `AI Engines` (Gemini + OpenRouter), `Usage & Spend`, `Appearance`, `CLI & Devices`, and `Privacy`. |
| **Button & Color Discipline** | Solid black (light) / solid white (dark) primary pills. Zero rainbow gradients. Semantic color strictly for status/severity. | Monochrome-first primary actions across the entire app; semantic colors reserved exclusively for `Critical`, `Warning`, `Polish`, and `Success` audit evidence. |

## 2. How Probe Surpasses `r2`
1. **Zero Dead Clutter:** Every single control (`A`–`F`, Engine switcher, `2×3` viewport/mode grid, action budget meter) maps directly to real QA work — zero chatty filler.
2. **Real Live Data:** Connects directly to our **Neon PostgreSQL** backend (`GET /api/runs`, `POST /api/runs`, `GET /api/runs/[id]/events` SSE, `POST /api/cli/telemetry`).
3. **Cross-Platform Desktop Readiness:** `app-drag` / `app-no-drag` titlebar regions, `⌘K` Command Menu, `⌘J` Probe Browser toggle, `Ctrl+,` Settings, `A`–`F` quick actions, and clean responsive fallback on narrow viewports.
