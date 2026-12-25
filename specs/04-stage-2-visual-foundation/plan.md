# Stage 2 — Visual Product Foundation Implementation Plan

**Status:** Revised for **Cricbuzz Pastel** v2.0  
**Date:** 2026-12-26  
**Spec Reference:** [`spec.md`](./spec.md)  
**Target Workspace:** `apps/web` (`@krikbuzz/web`)

---

## 1. Audit Summary of Current Redesign State

Reviewed all staged/unstaged changes in `apps/web/` and `tests/`:
- **Strong foundation already done:**
  - `globals.css` cleanly defines the full **Cricbuzz Pastel** light palette (`#F8F9FF`, `#FFFFFF`, `#00437E`, 6 pastel fills, semantic status colors).
  - `MatchFeed` (`match-feed.tsx`) looks cohesive with pastel outer cards, white inner score boxes, white chase equation pills, and format/status filter chips.
  - `MobileTabBar` uses a crisp centered floating pill (`Matches | Scorecard | Fans | Ask AI`) with pastel-sky active icon capsule.
  - Tests were upgraded to **Vitest v5.1.2** (`pnpm test`, `test:stage1`, `test:stage2`, `test:coverage`).
- **Issues & missing pieces to fix right now:**
  1. `prediction-panel.tsx:119` — raw JSX text `/* Bucket selector — large, thumb-friendly */` renders visibly on screen.
  2. `layout.tsx` — still carries dark mode attributes (`className="... dark"`, `themeColor: "#070d0a"`, `colorScheme: "dark"`).
  3. **Disjointed mock data:** `MatchFeed` hardcodes `m1` as `IND 184/4` (`Need 14 in 10`), conflicting with `MOCK_DATASET` (`IND 142/4 (14.3)`, `Need 45 in 33`).
  4. **Mobile navigation gap:** On mobile `Matches` tab, `MatchFeed` cards aren't clickable, leaving **no mobile path** to reach `BallTimeline` or `PredictionPanel`!
  5. **Desktop multi-match awareness:** Desktop ignores `MatchFeed` completely and lacks a `Matches` tab or compact pastel match-switcher ticker strip.
  6. **State coverage & token consistency:**
     - `MatchFeed` doesn't handle `viewState` (`loading`/`empty`/`error`).
     - Hardcoded `#FEF3C7`, `#FCD34D`, `#FDEFD8`, `#F5C98A` remain in `connection-status.tsx`, `prediction-panel.tsx`, `fan-chat.tsx`, `ask-match-panel.tsx`.
     - Mobile top bar hides `ConnectionBadge` (`hidden sm:block`) even when degraded (`Reconnecting`/`Offline`/`Stale`).
     - `PreviewDrawer` positioning can be tightened on `390px` screens (`fixed inset-x-3 top-16 sm:absolute`).
     - `MobileTabBar` puts `safe-pb` inside the floating pill instead of offsetting `bottom`.
     - `MatchHeader` uses `variant="live"` on the static `T20` format pill.
     - `BallTimeline`, `RecentOvers`, `CommentaryFeed`, `LeaderboardTable`, `FanChat`, `AskMatchPanel` should carry subtle pastel accent headers/chips to harmonize completely with `MatchFeed` + `Scoreboard` + `PredictionPanel`.
  7. **Failing Stage 2 Vitest assertions:** `visual-system.test.ts` and `components-and-a11y.test.ts` still assert the old dark tokens and `"Feed"` tab label.

---

## 2. Implementation Tasks

### Task 1 — Root Theme, Bug Fixes & Semantic Token Cleanup
- Update `apps/web/app/layout.tsx` to light mode (`colorScheme: "light"`, `themeColor: "#F8F9FF"`, remove `dark` class, update selection styling).
- Fix raw JSX comment in `prediction-panel.tsx` and use semantic pastel tokens (`bg-pastel-butter`, `border-six-border`).
- Replace leftover hardcoded hexes in `connection-status.tsx`, `fan-chat.tsx`, `ask-match-panel.tsx` with semantic pastel tokens (`bg-pastel-butter`, `bg-pastel-peach`, `border-six-border`, `border-secondary-border`).
- Update `match-header.tsx` format badge to `variant="outline"` so `variant="live"` stays reserved for live status.
- Refine `app-shell.tsx`:
  - Show `ConnectionBadge` on mobile **whenever state !== `"live"`** (or always on `sm+`).
  - Fix `PreviewDrawer` mobile positioning (`fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-72`).
  - Fix `MobileTabBar` floating pill bottom safe-area offset.
  - Add desktop `Matches` nav tab (`Matches | Live Match | Leaderboard`) and compact pastel `MatchTickerStrip` component for quick switching on `lg+`.

### Task 2 — Unify Mock Data & Make `MatchFeed` Interactive
- Export `MATCH_CARDS` (`MatchCardItemData[]`) from `apps/web/lib/mock-match.ts` deriving the featured `demo` match card directly from `MOCK_DATASET.match` + live `ScoreSnapshot` so `IND 142/4 (14.3)` stays 100% consistent everywhere!
- Upgrade `apps/web/components/match-centre/match-feed.tsx`:
  - Accept `matches`, `activeMatchId`, `onSelectMatch`, `viewState`, `onRetry`.
  - Responsive pastel grid: `grid-cols-1 sm:grid-cols-2 xl:grid-cols-3` (1-col phone, 2-col tablet, 3-col desktop).
  - Full `loading` (pastel card skeletons), `empty`, and `error` states.
  - Clickable live featured card (`"Open Live Centre →"`) with clear focus-visible outline and `aria-current` indicator for the active match; non-demo matches display clean mock preview toast/note or disabled cue so users understand only `demo` has ball-by-ball mock data.

### Task 3 — Wire Mobile Discovery ↔ Live Feed & Desktop Bigger-Screen Layout
- Update `apps/web/components/match-centre/match-centre.tsx`:
  - **Mobile (`< lg`):**
    - `mobileTab === "feed"`: defaults to `MatchFeed` discovery view (or Live Match detail once tapped, showing `"← All Matches"` back button + `MobileScoreStrip` + `Scoreboard` + `RecentOvers` + one-handed `PredictionPanel` + `BallTimeline`).
    - Featured live match card navigates directly into the live feed on click; switching to `Scorecard`, `Fans`, or `Ask AI` always keeps `MobileScoreStrip` pinned.
  - **Desktop (`lg+`):**
    - `Matches` tab renders the spacious **3-column pastel `MatchFeed` grid** (`max-w-[1400px]`).
    - `Live Match` tab renders the compact **pastel Multi-Match Ticker Strip** + `MatchHeader` + `Scoreboard` (pastel-sky hero) + `8/4` broadcast workspace (`RecentOvers`, `PlayerStats`, `BallTimeline` | `PredictionPanel` peach, Community Dock `Board | Chat | Ask AI`, `CommentaryFeed`).
    - `Leaderboard` tab renders `LeaderboardTable` (8 cols) + `PredictionPanel` + `CommentaryFeed` (4 cols).
    - Keep `max-w-[1400px]` for balanced 1440px breathing room.

### Task 4 — Cohesive Pastel Polish Across Remaining Panels
- Subtle pastel header tints & crisp white inner wells where they enhance clarity without lowering table legibility:
  - `RecentOvers`: white card, `bg-surface-elevated` header, current over highlighted in `bg-pastel-sky`, ball chips cleanly pastel-coded.
  - `CommentaryFeed`: soft `bg-pastel-periwinkle/35` header tint with `IconSparkles` pill.
  - `LeaderboardTable`: subtle `bg-pastel-butter/35` header tint, crisp white table body, podium `#1` badge accent.
  - `FanChat`: subtle `bg-pastel-mint/35` header tint, crisp white message stream, soft `bg-surface-elevated` composer.
  - `AskMatchPanel`: subtle `bg-pastel-periwinkle/35` header tint, rounded-xl prompt chips, pastel-butter refusal card.

### Task 5 — Update Vitest Suite & Verify
- Update `tests/stage-2-visual-foundation/visual-system.test.ts` to assert the **Cricbuzz Pastel** light palette, pastel spectrum tokens, `themeColor: "#F8F9FF"`, and absence of stale `dark` root class.
- Update `tests/stage-2-visual-foundation/components-and-a11y.test.ts` to assert `Matches | Scorecard | Fans | Ask AI`, `MatchFeed` integration, zero raw JSX comments (`/* ... */` outside braces), zero hardcoded `#FEF3C7`/`#FCD34D` drift, and accessibility primitives.
- Add assertion in `tests/stage-2-visual-foundation/mock-dataset.test.ts` verifying featured `MatchFeed` card matches `MOCK_DATASET` score/overs/equation dynamically.
- Run `pnpm test && pnpm lint && pnpm build`.
