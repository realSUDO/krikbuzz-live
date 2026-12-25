# Stage 2 — Visual Product Foundation Specification

**Status:** Draft for Execution (v1.0)  
**Date:** 2026-12-26  
**Phase:** Stage 2 — Visual Product Foundation (`apps/web`)  
**Related:** [Constitution](../00-constitution.md) · [Product Brief](../01-product/product-brief.md) · [Requirements](../01-product/requirements.md) · [User Flows](../01-product/user-flows.md) · [Cricket Domain](../02-domain/cricket-domain.md) · [API Contracts](../03-architecture/api-contracts.md) · [Realtime Contracts](../03-architecture/realtime-contracts.md)

---

## 1. Purpose & Scope

Build a complete, responsive, interactive cricket match-centre frontend in `apps/web` running strictly on **centralized, typed mock data** before connecting any backend APIs or WebSockets in Stage 3.

The interface must feel like an established sports product that a fan genuinely keeps open throughout a match — **not** a generic SaaS dashboard — while staying strictly aligned with `@krikbuzz/shared` contracts so Stage 3/4/5 integration is a clean data-source swap.

### In Scope
1. **Broadcast Meets Editorial** visual design system configured via semantic CSS variables and Tailwind v4 `@theme inline` tokens in `apps/web/app/globals.css`.
2. **UI Primitives** (shadcn/ui-style, lightweight, accessible, styled directly against semantic tokens).
3. **Centralized Typed Mock Dataset** reusing `@krikbuzz/shared` contracts (`BallEvent`, `ScoreSnapshot`, `PredictionBucket`, `LeaderboardEntry`, `ChatMessage`, `MatchStatus`, `PublicUser`, `AskResponse`, etc.) with clean view-model types for UI-only sections (match metadata, batting/bowling tables, recent overs) until Stage 3 expands `@krikbuzz/shared`.
4. **Application Shell & Responsive Navigation** designed distinctly for desktop (1440px) and mobile (390px).
5. **All 10 Domain-Specific Match-Centre Components**:
   - `MatchHeader`
   - `Scoreboard`
   - `PlayerStats`
   - `RecentOvers`
   - `BallTimeline`
   - `CommentaryFeed`
   - `PredictionPanel` (`0-5`, `6-10`, `11+`)
   - `LeaderboardTable`
   - `FanChat`
   - `AskMatchPanel`
6. **Explicit Operational & Resilience States**:
   - Connection status: `Live`, `Reconnecting`, `Offline`, `Stale`
   - View modes: `Normal`, `Loading`, `Empty`, `Error` (interactive switcher inside a subtle dev/preview control so every state can be demonstrated without a backend)
7. **Interactive Client-Side Mock Flows**:
   - Switch tabs/views cleanly (desktop top nav & mobile `Feed | Scorecard | Fans | Ask` tabs)
   - One-handed mobile prediction submission & locking feedback
   - Mock sign-in toggle (Anonymous vs Signed-in Fan `Mohan`) to preview gated actions (`Predict`, `Chat`, `Ask`)
   - Simulated live ball advance / reconnect replay preview? *(Kept minimal: optional single "Simulate ball" button or static realistic timeline with live state preview — no fake WebSocket wiring.)*
   - Fan chat composer with client-side plain-text rendering, validation, mock rate-limit/moderation preview notes, and offline disable behavior
   - Ask the Match panel with suggested grounded prompts, loading state, grounded mock answer, and explicit refusal example for unsupported questions
8. **Accessibility & Responsive Quality**:
   - Keyboard navigation, visible focus rings, semantic landmarks, ARIA labels/tabs/live regions
   - Desktop review at `1440px` and mobile review at `390px` with zero horizontal overflow

### Out of Scope (Deferred to Later Stages)
- Any `fetch()`, REST API calls, Better Auth integration, or WebSocket `/ws` connections (Stage 3 & 4).
- PostgreSQL, Drizzle schema changes, or Valkey integration (Stage 3).
- Real AI gateway calls for commentary, Ask the Match, or moderation (Stage 5).
- PWA manifest, Serwist service worker, and IndexedDB persistence (Stage 6).
- Multi-page admin dashboard backend telemetry (Stage 4/5).

---

## 2. Visual System — Broadcast Meets Editorial

Aligned with `DEC-11`, `DEC-15`, `brief.md` §9, and `phase-task-list.md` §2.2.

### 2.1 Color System (Semantic CSS Variables)
Deep green-black broadcast studio surfaces paired with warm editorial white typography, restrained lime live accents, and red reserved strictly for wickets and destructive/error states.

| Token | Role | Value (Hex / HSL intent) |
| :--- | :--- | :--- |
| `--background` | Primary deep green-black canvas | `#070d0a` |
| `--surface` | Primary panel/card surface | `#0d1612` |
| `--surface-elevated` | Header, popovers, sticky score rail, interactive hover | `#13201a` |
| `--surface-sunken` | Input wells, nested timeline rows, code/stat chips | `#09110d` |
| `--foreground` | Warm editorial white primary text | `#f2efe7` |
| `--foreground-muted` | Secondary labels, meta, timestamps (WCAG AA contrast ≥ 4.5:1) | `#9aa79f` |
| `--foreground-subtle` | Micro-labels, disabled captions | `#6c7a72` |
| `--border` | Subtle structural hairline | `#1f3028` |
| `--border-strong` | Active/focused hairline, section divider | `#2f473b` |
| `--accent-lime` | Restrained lime for `Live` indicator, primary CTA, active tab underline | `#b7f34d` |
| `--accent-lime-foreground` | High-contrast ink on lime buttons | `#08110a` |
| `--accent-lime-soft` | Translucent tint for active chips/selections | `rgba(183, 243, 77, 0.12)` |
| `--wicket` / `--destructive` | Wickets (`W`), destructive actions, error states | `#ef4444` |
| `--wicket-soft` | Translucent wicket/error row highlight | `rgba(239, 68, 68, 0.14)` |
| `--boundary` | Boundaries (`4`) subtle cool/editorial highlight | `#38bdf8` |
| `--six` | Sixes (`6`) distinct warm gold highlight | `#f59e0b` |
| `--status-reconnecting` | Reconnecting warning state | `#eab308` |
| `--status-offline` | Offline neutral-muted state | `#8b9690` |
| `--status-stale` | Stale cached-data amber state | `#f97316` |

> **Color Discipline Rule:** Red (`--wicket`) is reserved exclusively for wickets, errors, moderation rejections, and destructive states. Lime (`--accent-lime`) is restrained — used for the live pulse/dot, primary CTAs, active nav/tab emphasis, and exact-prediction badges, never smeared across large background blocks.

### 2.2 Typography
Loaded via `next/font/google` in `apps/web/app/layout.tsx`:
- **Display / Editorial Headlines (`--font-display`):** `Fraunces` or `Instrument Serif`? For crisp Broadcast + Editorial readability in dark sports UI, use **`Space Grotesk`** or **`Instrument Sans`** for UI/scores + **`Newsreader`** (optional editorial serif strictly for headline moments / AI commentary pull-style? Actually let's check legibility at 12–14px: **`Plus Jakarta Sans`** or **`Geist`** for UI/body, **`JetBrains Mono`** / **`Geist Mono`** for tabular score/over/seq readouts, and crisp **`Instrument Serif`** or tight-tracked **`Geist`** for editorial masthead/match title). Let's keep font count restrained to **2 loaded Google fonts** (+ fallback) for fast loading and clean Next.js builds:
  - Sans UI & editorial body: **`Plus Jakarta Sans`** (weights `400, 500, 600, 700`) OR keep **`Geist`**? Actually `Geist` + `Geist_Mono` are already wired in `layout.tsx` and are super sharp, neutral, and editorial with `tabular-nums`, OR `Instrument_Sans` + `JetBrains_Mono`. Using **`Newsreader`** only on match title/editorial commentary + **`Geist`** + **`Geist_Mono`** (max 3? Wait: `Newsreader` italic for editorial flavor + `Geist` for broadcast density + `Geist_Mono` for seq/overs/ball chips is classic *Broadcast Meets Editorial*!). Let's verify Next.js `next/font/google` exports them cleanly at build time — Wait: in a **network-less sandbox**, `next/font/google` downloads fonts at build time unless cached! Let's check this carefully in `plan.md` so our build passes offline too.
- **Tabular Numerals:** `font-variant-numeric: tabular-nums;` applied globally via `.tabular-nums` on **every** score (`142/4`), overs (`14.3`), run rate (`9.57`), batter/bowler stat cell, prediction bucket, leaderboard rank/points, and delivery `seq`.

### 2.3 Spacing, Radii, Borders & Elevation
- Spacing rhythm: `4px` base unit (`gap-2`, `gap-3`, `gap-4`, `gap-6`, `p-4`, `p-5`).
- Hairline borders (`1px solid var(--border)`) define hierarchy instead of heavy drop shadows.
- Border radius: restrained editorial radii (`rounded-sm` = `4px` for ball chips/tags, `rounded-md` = `8px` for inputs/buttons, `rounded-lg` = `12px` for match cards/panels, `rounded-full` for live dot & avatars).
- Touch targets: minimum `44px` height on mobile primary actions, tab triggers, and prediction bucket buttons (`0-5`, `6-10`, `11+`).
- Motion: subtle CSS transitions (`150–200ms ease-out`) respecting `prefers-reduced-motion`; restrained pulse solely on the `Live` dot.

---

## 3. Information Architecture & Responsive Layout

### 3.1 Desktop Layout (`1440px` — Editorial Broadcast Grid)
Top navigation bar (sticky, `56px` height, `backdrop-blur`):
- **Left:** Krikbuzz Live wordmark/logo + compact match indicator
- **Center / Nav:** `Match` · `Leaderboard` (active underline in lime)
- **Right:** Connection status badge (`Live` / `Reconnecting` / `Offline` / `Stale`) + Mock View State toggle (subtle popover/button for Stage 2 demo) + `Sign in` button (or signed-in `Mohan` profile pill)

Main content (`max-w-[1360px] mx-auto px-6 py-6`):
1. **Top Hero Band:** `MatchHeader` (series, venue, match status, format, toss/target line, innings selector) + `Scoreboard` (hero runs/wickets, overs, CRR/RRR, target equation, striker/non-striker & current bowler summary, mini recent-over strip).
2. **Primary Asymmetric 3-Zone / 2-Column Broadcast Workspace** (when on `Match` view):
   - **Main Column (~65% width):**
     - `RecentOvers` (horizontal over-by-over summary with run totals & ball outcome chips)
     - `PlayerStats` (batting & bowling compact tables — expandable / switchable between `At Crease` & `Full Scorecard`)
     - `BallTimeline` + `CommentaryFeed` (unified or cleanly paired ball-by-ball timeline with `seq` badge, outcome chip, over.ball, score snapshot, and single-line grounded AI commentary row; filterable by `All` / `Boundaries` / `Wickets`)
   - **Right Rail (~35% width, sticky-friendly):**
     - `PredictionPanel` (`0-5`, `6-10`, `11+` for upcoming over with lock countdown/status, previous over settlement, and one-click submit)
     - Tabbed Community Dock (`Leaderboard` | `Fan Chat` | `Ask Match`) so the rail stays compact, scannable, and avoids endless scrolling — with full `LeaderboardTable` also reachable from the top-nav **`Leaderboard`** view!

### 3.2 Mobile Layout (`390px` — Independent Commuter-First Experience)
Designed independently for one-handed use during a commute (Mohan's journey, `brief.md` §9):
1. **Compact Sticky Top Bar (`48px`):** Logo mark + compact live/status pill + Sign-in icon button.
2. **Pinned Compact Score Strip:** Team code, `142/4 (14.3)`, CRR/RRR, target/equation line, active striker + bowler one-liner. Keeps score permanently glanceable while scrolling.
3. **Scrollable Primary Content** controlled by **4-tab bottom or sticky segmented navigation**: `Feed | Scorecard | Fans | Ask`
   - **`Feed` tab (priority order #1→#4):**
     1. Compact `RecentOvers` chip strip (horizontal scroll)
     2. Inline **one-handed `PredictionPanel`** card positioned cleanly above or anchored for thumb access (`0-5`, `6-10`, `11+` large `>=44px` tap targets)
     3. `BallTimeline` + `CommentaryFeed` (concise rows, zero overflow)
   - **`Scorecard` tab:**
     - `PlayerStats` (full batting & bowling tables with clean horizontal scroll containment only if needed inside the table wrapper, primary columns visible at `390px`)
     - Expanded `RecentOvers` breakdown
     - `LeaderboardTable` summary
   - **`Fans` tab:**
     - `FanChat` (compact message stream, plain-text safe, rate-limit `5 / 10s` & moderation notice, thumb-friendly bottom composer)
     - Toggle/sub-section to view `LeaderboardTable`
   - **`Ask` tab:**
     - `AskMatchPanel` (quick prompt chips, grounded answer card, refusal showcase, bottom input)
4. **Bottom Fixed Navigation Bar (`56px` + safe-area inset):** `Feed | Scorecard | Fans | Ask` with icon + concise label, active lime indicator, and `>=44px` touch targets.
5. **Quick Prediction Sheet / Anchor:** On mobile `Feed`, prediction controls are reachable immediately with one thumb (and disabled cleanly with explanation when `Offline` or `Stale`/locked/unauthenticated).

---

## 4. Functional Requirements (Stage 2)

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **S2-FR-01** | Semantic design tokens in `apps/web/app/globals.css` | All surfaces, text, borders, lime live accent, red wicket/destructive, boundary/six, and status colors are defined as CSS variables and mapped in `@theme inline`. No ad-hoc hardcoded hex scattered across components. |
| **S2-FR-02** | Reusable UI primitives in `apps/web/components/ui/` | shadcn/ui-style primitives (`button`, `badge`, `card`, `input`, `tabs`, `skeleton`, `separator`, `avatar`) support focus-visible outlines, disabled states, size/variant props, and clean TypeScript types. |
| **S2-FR-03** | Centralized mock dataset in `apps/web/lib/mock-match.ts` | Reuses `@krikbuzz/shared` types (`BallEvent`, `ScoreSnapshot`, `PredictionBucket`, `LeaderboardEntry`, `ChatMessage`, `MatchStatus`, `PublicUser`, `AskResponse`). Covers realistic T20 chase (`IND` vs `AUS`, `demo` match ID) with legal balls, wides, no-balls, byes/leg-byes, fours, sixes, wickets, pending commentary (`commentary: null`), and completed commentary. |
| **S2-FR-04** | Exact cricket math consistency in mock data | Overs count only legal balls (`isLegal === true`), team runs = `batterRuns + extraRuns`, `seq` strictly increases across deliveries, ball display labels match `specs/02-domain/cricket-domain.md` §3. |
| **S2-FR-05** | Connection status system | Explicit `ConnectionStatusBadge` + contextual banner for `Live`, `Reconnecting`, `Offline`, and `Stale` (with last synced `seq` & timestamp). Write actions (`PredictionPanel`, `FanChat`, `AskMatchPanel`) visually and functionally disable when `Offline`. |
| **S2-FR-06** | All 10 domain components built & wired to mock state | `MatchHeader`, `Scoreboard`, `PlayerStats`, `RecentOvers`, `BallTimeline`, `CommentaryFeed`, `PredictionPanel`, `LeaderboardTable`, `FanChat`, `AskMatchPanel` render cleanly in both desktop and mobile layouts. |
| **S2-FR-07** | Loading, empty, and error states | Every data section (scoreboard, feed/commentary, scorecard/players, recent overs, predictions, leaderboard, chat, ask) renders purposeful `Loading` skeletons, informative `Empty` states, and recoverable `Error` states with retry callback. |
| **S2-FR-08** | Interactive mock behaviors (zero backend calls) | Tab switching (`Match`/`Leaderboard` on desktop, `Feed`/`Scorecard`/`Fans`/`Ask` on mobile), ball feed filtering (`All`/`Boundaries`/`Wickets`), prediction bucket selection/submission/locking/already-predicted state, mock sign-in modal/toggle, chat send with plain-text rendering + simulated `422` moderation & `429` rate-limit demo triggers, Ask the Match grounded Q&A + refusal state. |
| **S2-FR-09** | Keyboard & screen-reader basics | Skip link, semantic landmarks (`header`, `nav`, `main`, `section`, `aside`), proper `aria-label`s, accessible `role="tablist"`/`role="tab"`/`role="tabpanel"` with arrow-key support, `aria-live="polite"` for live score/connection announcements, `aria-pressed` on bucket selectors, visible focus rings, WCAG contrast. |
| **S2-FR-10** | Zero backend wiring | No `fetch`, `EventSource`, or `WebSocket` calls exist in Stage 2 components or hooks. |
| **S2-FR-11** | Workspace verification | `pnpm lint` and `pnpm build` succeed cleanly with zero errors; no `AGENTS.md` Next.js blocks removed. |

---

## 5. Component Specifications (Summary)

| Component | Key Responsibility | Domain Details |
| :--- | :--- | :--- |
| `AppShell` / `TopNav` / `MobileTabBar` | Navigation frame, sign-in state, connection pill, Stage 2 state preview drawer/popover | Desktop: Logo, Match, Leaderboard, Sign in. Mobile: `Feed \| Scorecard \| Fans \| Ask`. |
| `ConnectionBanner` & `ConnectionBadge` | Explicit connection resilience UX (`Live`, `Reconnecting`, `Offline`, `Stale`) | Shows last synced `seq` and explanation when degraded; `aria-live="polite"`. |
| `MatchHeader` | Editorial match masthead | Match title (`IND vs AUS`), series, venue, T20 format, toss/status pill, innings switcher (`1st Inn` / `2nd Inn`). |
| `Scoreboard` | High-legibility live score hero | Tabular score (`142/4`), overs (`14.3`), CRR, target & RRR equation, chase progress bar, active batters & bowler mini-strip. |
| `PlayerStats` | Crease summary & full batting/bowling tables | Striker indicator (`*`), R, B, 4s, 6s, SR; Bowler O, M, R, W, ECON; compact mobile columns. |
| `RecentOvers` | Over-by-over rhythm strip | Ball outcome pills (`•`, `1`, `4`, `6`, `W`, `1wd`, `1nb`) color-coded per token rules + over total runs (`= 11`). |
| `BallTimeline` | Structured delivery timeline | Monospace `seq` tag (`#88`), over.ball (`14.3`), outcome pill, batter vs bowler line, running score snapshot, filter chips. |
| `CommentaryFeed` | Grounded single-line AI commentary stream | Displays persisted line per ball, subtle `AI` provenance tag, non-blocking `Generating commentary...` pending state when `commentary === null`, never hides the factual ball outcome. |
| `PredictionPanel` | Over-by-over prediction (`0-5`, `6-10`, `11+`) | Open/Locked/Submitted/Settled states, 10 pts exact / 3 pts adjacent legend, thumb-friendly buttons, disabled offline or when signed out (prompts Sign in). |
| `LeaderboardTable` | Ranked fan standings | `rank`, `name` (**never email**), `points`, `exactHits`, `predictionsCount`; highlights signed-in fan row even if below top slice. |
| `FanChat` | Match-scoped moderated fan chat | Plain-text safe messages, timestamps, `5 msgs / 10s` rate-limit hint, simulated moderation rejection (`422`) feedback banner, disabled offline/anonymous composer. |
| `AskMatchPanel` | Bounded Q&A experience | Quick prompt chips (`Top scorer?`, `Runs required?`, `Current run rate?`, `Who will win?` → refusal example), grounded answer card citing data freshness `seq`, explicit refusal badge for unsupported questions. |
| `StateViews` | Reusable `Loading`, `Empty`, `Error` blocks | Domain-matched skeletons and clear retry/action buttons. |

---

## 6. Verification Criteria

1. `pnpm lint` passes across workspace.
2. `pnpm build` passes for `@krikbuzz/web` with Next.js 16 Turbopack + `cacheComponents: true`.
3. Visual/layout inspection at **1440px** desktop and **390px** mobile confirming:
   - zero horizontal overflow (`scrollWidth <= innerWidth`),
   - independent mobile layout with pinned score context and thumb-friendly `PredictionPanel`,
   - readable contrast and tabular numeric alignment.
4. Keyboard walkthrough (`Tab`, `Enter`, `Space`, arrow keys on tabs) and screen-reader semantics verified.
5. `phase-task-list.md` Stage 2 items updated accurately (distinguishing code-complete tasks vs external manual Figma design tasks if skipped).
