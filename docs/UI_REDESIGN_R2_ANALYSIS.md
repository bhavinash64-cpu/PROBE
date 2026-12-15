# Probe™ — Deep UI/UX Redesign Analysis (`r2` Reference Study)

**Date:** December 15, 2026  
**Source Analyzed:** All 44 screenshots in `temp(reference) delete at last/r2/` (`Screenshot (10438).png` – `Screenshot (10481).png`) + `r1`.  
**Target:** Calm, fast, zero-clutter Windows 11 + future macOS native desktop & web quality assurance platform.

---

## 1. Pixel-by-Pixel Inventory Across All 44 `r2` Screenshots

| Screens | Reference Pattern | Exact Visual & Interaction Spec | Probe™ Adaptation |
| :--- | :--- | :--- | :--- |
| `10444`, `10476`–`10478` | **2-Pane Desktop Window Frame** | Outer warm-stone (`#F3F2EE`) / obsidian (`#0D0D0F`) frame + **floating rounded-`20px` sheet** (`#FFFFFF` / `#121215`) with hairline border. Titlebar shows centered workspace pill (`This computer` / `Probe`) & window actions. | `R2Shell`: Floating elevated rounded-`[20px]` workspace sheet inside calm warm frame, draggable titlebar with clickable workspace switcher (`10469`) & quick Local-Only toggle (`10480`). |
| `10439`, `10443`, `10444` | **Left Rail & Quick Action Triggers** | Top Search pill + circular `Pin` / `Inbox` / `+` buttons (`+` opens clean dropdown); middle workspace tile + site list; bottom-left profile trigger opening compact flyout menu (`Settings Ctrl+,`, `CLI & Devices`, `Plan & Spend`, `Changelog`, `Help`). | Real Neon PostgreSQL audited sites + unread/critical dot indicators + working `+` dropdown menu (`New URL audit`, `Add site`, `Localhost CLI`, `Import report`) + bottom account/workspace flyout menu. |
| `10445`–`10447`, `10476` | **Centered Header & `A`–`F` Launcher** | Centered dual pill bar: active session pill (`Probe ▾` switcher menu: `Main`, `New audit Ctrl+Shift+N`, `Local-only mode`) + engine pill (`Gemini 2.5 Flash ▾` 2-row Provider/Model + Depth selector) + right browser panel toggle. Compact `Pick a starting point` card with `A`–`F` rows + `×` dismiss. | Interactive **Probe Target** + **AI Engine / Audit Depth** dropdowns, dismissible `A`–`F` quick-launch card bound to keyboard shortcuts, bottom pill composer with `+` attachment/option menu & action-budget meter (`10440`). |
| `10448`–`10452`, `10475` | **Right `Probe Browser` Drawer** | Header `‹` close + title, `2×3` tile grid (`Auto`, `Cloud`, `Private`, `Desktop`, `Browser`, `Off`), live preview viewport frame, bottom pill browser bar (`← → ↻ https://...`, `Watching · Safe Mode`). | Real Playwright mode & viewport switcher (`Auto`, `Cloud Safe`, `Localhost CLI`, `Desktop 1440px`, `Mobile 390px`, `Off`) + live frame + interactive URL jump bar. |
| `10440`, `10473`, `10474` | **Meters & Calm Error States** | Context/budget meter (`7% used` bar, `Compact`, `Start fresh Ctrl+Shift+K`); error cards use muted rose wash with outline `Retry` pill — zero loud gradients or raw alerts. | Action budget & cost meter popover (`0/25 actions`), structured inline error/interstitial retry cards. |
| `10441`–`10442`, `10457` | **Sites / Projects & History Lists** | `On this computer | Cloud` cards (`10441`) with clean 3-column screenshot cards, single-line metadata, empty state centered glyph; `List | Calendar` segmented control (`10457`) + `+ New` pill. | **`/app/projects`**: Real Neon site cards with `All | Cloud | Local CLI` filter & live status/score — zero sample placeholders. **`/app/history`**: `List | Diff` toggle, trend rows & before/after score deltas. |
| `10453`–`10455`, `10456` | **Checks Finder & Agent Topology** | Finder-style 2-pane library (`Library`, `Checks`, `Locations`) (`10453`–`10455`); clean 2-box orchestration diagram (`10456`). | Clean QA Check catalog & Explorer topology backed by real `@probe/runner` + `@probe/scoring` collectors. |
| `10458`–`10470`, `10481` | **Searchable Settings System** | 2-column settings layout with `Search settings /`, clean grouped `rounded-xl` cards, `Follow system | Light | Dark` theme cards (`10460`), `$` usage breakdown (`10465`), AI providers status (`Ready` dot for Gemini & OpenRouter, `10464`), `Your account`, `Plan & usage`, `CLI & Devices` (`10467`–`10468`), `Privacy`. | **`/app/settings`** & `SettingsDialog`: Unified calm `r2` settings powered by real Neon storage stats (`GET /api/runs`, `GET /api/health`) and real browser `localStorage` preferences. |
| `10480` | **Incognito / Local-Only Mode** | Dark-chrome titlebar badge (`Local-Only`) indicating zero history persistence or cloud upload. | Explicit Local-Only toggle in the titlebar & CLI modal reflecting `--local-only` privacy guarantee. |

---

## 2. Hard Rules Enforced Across Every Screen
1. **Zero `demo-data` in `/app/*`:** Every route under `/app` (`/app`, `/app/projects`, `/app/history`, `/app/settings`, `/app/cli`, `/app/reports/[scanId]`) reads strictly from real **Neon PostgreSQL** endpoints or displays a calm `r2` empty state prompting a real audit.
2. **Delete Legacy Prototype Clutter:** Remove unused legacy workbench chrome (`tab-strip`, `status-bar`, `app-sidebar`, `install-app`, `agent-panel`, `command-menu`, `shell-events`, `settings-panel`) once confirmed unimported.
3. **Zero `lovable` tags & Zero exposed secrets.**
4. **Monochrome-First Discipline:** Black/white primary pills everywhere; semantic colors used exclusively for verified issue severity (`Critical`, `Warning`, `Polish`, `Ready/Passing`).
