# Stage 2 — Visual Product Foundation Implementation Plan

**Status:** Ready for Execution  
**Date:** 2026-12-26  
**Spec Reference:** [`spec.md`](./spec.md)  
**Target Workspace:** `apps/web` (`@krikbuzz/web`)

---

## 1. Architecture & File Layout

All Stage 2 code lives cleanly inside `apps/web/` with **zero changes** to `apps/api/`, database schema, or backend wiring. Existing `@krikbuzz/shared` types are imported directly via the workspace path alias (`@krikbuzz/shared`).

```text
apps/web/
├── app/
│   ├── globals.css                       # Broadcast Meets Editorial semantic CSS variables + @theme inline
│   ├── layout.tsx                        # Geist + Geist_Mono, dark green-black root, Krikbuzz Live metadata
│   └── page.tsx                          # Server entry rendering <MatchCentre />
├── lib/
│   ├── utils.ts                          # cn() class merging helper (clsx + tailwind-merge or lightweight fallback)
│   └── mock-match.ts                     # Centralized typed mock dataset reusing @krikbuzz/shared contracts
└── components/
    ├── ui/                               # shadcn/ui-style accessible primitives
    │   ├── avatar.tsx
    │   ├── badge.tsx
    │   ├── button.tsx
    │   ├── card.tsx
    │   ├── input.tsx
    │   ├── separator.tsx
    │   ├── skeleton.tsx
    │   └── tabs.tsx                      # Keyboard-accessible tablist/tab/tabpanel (arrow keys + ARIA)
    └── match-centre/
        ├── types.ts                      # View-model & UI state types extending @krikbuzz/shared
        ├── ball-style.ts                 # Shared semantic styling map for ball outcome pills
        ├── state-views.tsx               # Reusable Loading, Empty, and Error blocks
        ├── connection-status.tsx         # ConnectionBadge + ConnectionBanner (Live/Reconnecting/Offline/Stale)
        ├── app-shell.tsx                 # TopNav (desktop), CompactScoreBar + MobileTabBar (mobile), PreviewControls
        ├── match-header.tsx              # MatchHeader (editorial masthead + innings switcher)
        ├── scoreboard.tsx                # Scoreboard (hero tabular score, CRR/RRR, target bar, crease strip)
        ├── player-stats.tsx              # PlayerStats (At Crease + Full Batting/Bowling scorecard)
        ├── recent-overs.tsx              # RecentOvers (over-by-over rhythm strip & ball pills)
        ├── ball-timeline.tsx             # BallTimeline (seq, over.ball, outcome, running score, filters)
        ├── commentary-feed.tsx           # CommentaryFeed (single-line AI commentary + pending state)
        ├── prediction-panel.tsx          # PredictionPanel (0-5, 6-10, 11+, open/locked/submitted/settled)
        ├── leaderboard-table.tsx         # LeaderboardTable (public-safe, signed-in highlight)
        ├── fan-chat.tsx                  # FanChat (plain-text, rate limit hint, mock 422/429 feedback)
        ├── ask-match-panel.tsx           # AskMatchPanel (grounded mock Q&A + refusal state)
        ├── auth-modal.tsx                # Lightweight mock Sign in / Sign up dialog (switches to Mohan)
        └── match-centre.tsx              # Client orchestrator wiring mock state, views & interactions
```

---

## 2. Key Technical Decisions

| Decision | Choice | Rationale |
| :--- | :--- | :--- |
| **Fonts & Offline Build Safety** | Keep `Geist` + `Geist_Mono` (already configured in `layout.tsx`), tune editorial weights/tracking + `tabular-nums`. | Avoids network download failure for new `next/font/google` families while preserving crisp broadcast + editorial hierarchy. |
| **Icons & Class Utilities** | Attempt `pnpm --filter @krikbuzz/web add lucide-react clsx tailwind-merge`; if registry is unreachable in sandbox, provide minimal inline SVG icon module + zero-dependency `cn()` helper so builds never block. | Guarantees clean execution while following shadcn/ui conventions. |
| **Next.js 16 Compatibility** | Keep `cacheComponents: true` & `partialPrefetching: true` untouched; keep `app/page.tsx` a clean Server Component mounting the interactive client `<MatchCentre />`. No `new Date()` / `Math.random()` during SSR initial render (all mock timestamps are static ISO strings). | Prevents Next.js 16 prerender / hydration warnings and matches `AGENTS.md`. |
| **Mock Data Contract Fidelity** | Import `BallEvent`, `ScoreSnapshot`, `PredictionBucket`, `LeaderboardEntry`, `ChatMessage`, `MatchStatus`, `PublicUser`, `AskResponse`, `ExtraType`, `WicketType` directly from `@krikbuzz/shared`. Build the mock ball timeline programmatically with a pure helper validating exact cricket math (legal balls only for overs, exact running score & CRR). | Guarantees zero contract drift when Stage 3/4/5 swap mock data for real REST/WS. |
| **Stage 2 Preview Controls** | Provide a discreet, compact `"Preview"` popover/bar inside the app shell allowing instant switching of: (a) Connection state (`Live`, `Reconnecting`, `Offline`, `Stale`), (b) View state (`Ready`, `Loading`, `Empty`, `Error`), (c) Auth state (`Anonymous` / `Mohan`), and (d) Prediction state (`Open` / `Locked` / `Settled`). | Makes all M7 states trivially reviewable without cluttering the authentic fan experience. |
| **Mobile-First Independence** | Use responsive Tailwind breakpoints with a genuinely distinct mobile layout below `lg` (`1024px`): compact `48px` top bar, pinned mini-score strip, thumb-friendly `Feed | Scorecard | Fans | Ask` fixed bottom tab bar, and inline large-target `PredictionPanel` inside `Feed`. | Directly satisfies `spec.md` §3.2 and `brief.md` §9 rather than vertically stacking desktop columns. |
| **XSS-Safe Chat Rendering** | Render all `ChatMessage.text` and user-submitted Ask/Chat inputs strictly as React text nodes (never `dangerouslySetInnerHTML`). | Enforces `FR-24` from day one. |

---

## 3. Ordered Implementation Sequence

### Step 1 — Dependencies & Visual System
- Check/install `lucide-react`, `clsx`, `tailwind-merge` in `@krikbuzz/web` (with offline-safe fallback if sandbox blocks registry).
- Update `apps/web/app/globals.css` with **Broadcast Meets Editorial** semantic CSS variables, Tailwind v4 `@theme inline` mappings, tabular-numerals utility, subtle scrollbar styling, focus-visible ring rule, and `prefers-reduced-motion` safeguards.
- Update `apps/web/app/layout.tsx` metadata (`Krikbuzz Live — Real-Time Cricket Match Centre`), `viewport` themeColor (`#070d0a`), and dark root canvas classes.

**Gate:** Visual token CSS compiles cleanly with zero Tailwind v4 warnings.

### Step 2 — UI Primitives & Centralized Mock Dataset
- Create `apps/web/lib/utils.ts` (`cn`).
- Create shadcn/ui-style primitives in `apps/web/components/ui/` (`button`, `badge`, `card`, `input`, `tabs`, `skeleton`, `separator`, `avatar`).
- Create `apps/web/components/match-centre/types.ts` extending `@krikbuzz/shared`.
- Create `apps/web/lib/mock-match.ts` with a realistic T20 chase (`IND` chasing `AUS` `187`, `demo` match ID):
  - Complete **Innings 1** summary (`AUS 186/6 in 20.0 ov`) with batting/bowling scorecard.
  - Active **Innings 2** (`IND` in progress at `14.3` overs, covering overs 11–15 ball-by-ball with real extras: `wide`, `no_ball`, `bye`, `leg_bye`, boundaries `4`, sixes `6`, wickets `caught` & `bowled`, pending commentary `commentary: null` on latest balls, and exact running `ScoreSnapshot` computed via a pure cricket-math builder).
  - Settled prediction history (`Over 14`) + open prediction window (`Over 16`).
  - `LeaderboardEntry[]` (top standings + signed-in fan `Mohan` cleanly tracked with zero emails).
  - `ChatMessage[]` (realistic match banter, plain-text XSS test string safety).
  - Curated `AskMatch` Q&A map including grounded stats answers and explicit refusal responses for unsupported/future/off-topic questions.

**Gate:** TypeScript strict check passes on `lib/mock-match.ts` and `components/ui/*`.

### Step 3 — Core Shell, Status & Score Components
- Create `ball-style.ts`, `state-views.tsx`, `connection-status.tsx`.
- Create `app-shell.tsx` (desktop sticky top bar + mobile compact bar + pinned mini-score strip + bottom `Feed | Scorecard | Fans | Ask` tab bar + discreet Stage 2 Preview control).
- Create `match-header.tsx` and `scoreboard.tsx`.

### Step 4 — Domain Data & Interactive Panels
- Create `recent-overs.tsx` and `player-stats.tsx`.
- Create `ball-timeline.tsx` (with `All / Boundaries / Wickets` filter + `seq` tags) and `commentary-feed.tsx` (with non-blocking pending state).
- Create `prediction-panel.tsx` (`0-5`, `6-10`, `11+`, open/locked/submitted/settled, exact/adjacent legend, offline/anon guards).
- Create `leaderboard-table.tsx`.
- Create `fan-chat.tsx` (composer, char count, rate-limit `5 / 10s` client preview, moderation rejection `422` demo preview, offline/anon guards).
- Create `ask-match-panel.tsx` (quick prompt chips, loading shimmer, grounded answer citing `seq`, explicit refusal card, offline/anon guards).
- Create `auth-modal.tsx` (clean mock sign-in/sign-up switching between Anonymous and `Mohan`).

### Step 5 — Orchestration & Route Wiring
- Create `match-centre.tsx` tying all components together with smooth client state, keyboard-accessible tabs, `aria-live` status announcements, and zero backend calls.
- Update `apps/web/app/page.tsx` to render `<MatchCentre />`.

**Gate:** `pnpm --filter @krikbuzz/web lint` and `pnpm build` pass cleanly.

### Step 6 — Accessibility, Responsive Review & Roadmap Update
- Inspect code paths for:
  - Keyboard navigation (`Tab`, `Enter`, `Space`, arrow keys on tabs, Escape to close modal/popover).
  - ARIA landmarks, labels, `aria-pressed`, `aria-live="polite"`, skip-to-content link.
  - Responsive layout rules at `1440px` desktop and `390px` mobile (no fixed widths overflowing `390px`, table horizontal containment, `>=44px` mobile tap targets, safe-area inset bottom bar).
  - Verify live build serves HTTP `200` with clean SSR HTML (and run any available headless check).
- Run `pnpm lint && pnpm build` from repo root.
- Update `phase-task-list.md` Stage 2 checkboxes truthfully (marking completed engineering tasks `[x]`, leaving external Figma wireframe tasks honest/annotated).

---

## 4. Open Questions & Assumptions Carried Forward

- **Manual Figma Wireframes (`phase-task-list.md` §2.1):** Implemented directly in code per this spec/plan using ESPNcricinfo/SofaScore/The Athletic information-density principles; external Figma links remain unchecked unless supplied by the user.
- **Ask the Match Auth (`ASM-02` / `UQ-02`):** Preview defaults to prompting Sign in when Anonymous, matching `ASM-02`, with instant one-click mock sign-in as `Mohan` to try it.
- **Live Tick Simulation in Stage 2:** Optional single "Advance ball (mock)" control in the Preview drawer lets reviewers experience in-place `commentary` arrival and `seq` increment without introducing any backend or WebSocket dependency.
- **Typography:** Using `Geist` + `Geist_Mono` (offline-safe, already configured) with strong editorial scale, tight display tracking, and global `tabular-nums`.
