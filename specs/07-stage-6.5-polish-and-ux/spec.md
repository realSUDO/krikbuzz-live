# Stage 6.5 — Product Polish, Realism & UX Hardening Specification

**Status:** Session 1 Complete — Ready for Session 2 Implementation (v1.0)  
**Date:** 2026-12-26  
**Phase:** Stage 6.5 (inserted **before** Stage 7 — Evaluation Hardening)  
**Branch:** `feat/stage-6.5-polish-and-realism`  
**Source of Truth:** [`brief.md`](../../brief.md) §1–§3, §9, §12 · [`AGENTS.md`](../../AGENTS.md) · [`specs/00-constitution.md`](../00-constitution.md) · [`specs/01-product/product-brief.md`](../01-product/product-brief.md) · [`specs/02-domain/cricket-domain.md`](../02-domain/cricket-domain.md)

> **Why this phase exists:** Stage 6 proved our engineering stack works end-to-end in production (AWS EC2, Docker, Caddy HTTPS, PWA, CI/CD, AI commentary/Ask/moderation, reconnect replay). However, using the live app **as a real cricket fan** revealed major honesty, realism, and UX problems — hardcoded mock matches marked `LIVE`, fake metadata, dev preview controls exposed in prod, an unrealistic flat-RNG simulator, confusing predictions UX, and a generic dashboardy UI. We fix all of these **before** running Stage 7 evaluation hardening so we harden the **real** product, not a half-mocked prototype.

---

## 1. Confirmed Bugs & Gaps Found in Current Codebase (2026-12-26)

Every item below was verified directly in the repository:

| # | Area | Actual Bug / Problem | Verified Location |
| :---: | :--- | :--- | :--- |
| **B1** | **Fake `LIVE` Matches** | `buildMatchFeedCards()` hardcodes 5 fake matches (`SA vs ENG` `LIVE`, `MI vs RCB`, `AUS vs IND` Test `356 & 197/6`, `PAK vs NZ`, `IND vs SL`) that do **not** exist in PostgreSQL. Users see fake `LIVE` scores and dead cards. | `apps/web/lib/mock-match.ts:1036`, `apps/web/components/match-centre/match-feed.tsx`, `match-centre.tsx:449,516,702` |
| **B2** | **Mock Metadata Leaks Onto Live Match** | Even when connected to the real `demo` API, `mapMatchDetailToMeta(detail, MOCK_DATASET.match)` injects fake `series` (`"Border-Gavaskar T20 Series · Match 3 of 5"`), fake `venue`, fake `toss`, fake `currentPartnership`, and fake `lastWicket`. | `apps/web/lib/live-match-client.ts:231–260`, `match-centre.tsx:219` |
| **B3** | **Mock Fallbacks Across Interactive Features** | `match-centre.tsx` falls back to `MOCK_DATASET.chatMessages`, `MOCK_DATASET.leaderboard`, `MOCK_DATASET.predictionWindow.previousSettlement`, `MOCK_DATASET.quickAskPrompts`, `MOCK_DATASET.askCatalog`, and `MOCK_DATASET.demoUser` instead of real API data / honest empty states. | `apps/web/components/match-centre/match-centre.tsx:94,156,160,185,671,846` |
| **B4** | **Dev Preview Menu Exposed in Production** | Header `States` popover lets regular users toggle fake `Offline`/`Error`/`Empty`/`Locked`/`Settled`/`Advance Ball`/`Reset Mock` states on the live production website, making the app feel broken and fake. | `apps/web/components/match-centre/app-shell.tsx`, `match-centre.tsx:78,81,419` |
| **B5** | **Unrealistic Flat-RNG Cricket Simulator** | `generateDeliveryOutcome()` uses one static probability table across all 20 overs — zero Powerplay/Middle/Death pacing, zero chase/target pressure (RRR), zero batter skill/tailender distinction, zero set-batter effect, zero bowler variation or 4-over max quota enforcement, zero free-hit after no-ball. Resulted in implausible live totals like `262/3 (20.0)` and repetitive bowling patterns. | `apps/api/src/domain/cricket.ts:730–788` |
| **B6** | **Confusing Predictions UX** | Fans cannot immediately tell: (a) **which over** they're predicting vs the over currently being bowled, (b) **how many balls remain** before the window locks, (c) **how scoring works** (`10` exact / `3` adjacent / `0` miss), (d) their **actual previous over result & points earned**, or (e) what to tap if not signed in. | `apps/web/components/match-centre/prediction-panel.tsx` |
| **B7** | **Generic "Dashboardy" Visual Design** | Nested white-inside-pastel rounded cards, floating KPI-style blocks, heavy padding, and inconsistent visual direction make the app feel like an AI-generated SaaS dashboard instead of an authentic, crisp, information-dense live cricket product (`brief.md` §9). | `apps/web/app/globals.css`, `apps/web/components/match-centre/*` |
| **B8** | **More TBD (Dedicated Audit Session!)** | Additional user-perspective bugs to discover systematically during **Session 1** (mobile 390px flow, auth modal, commentary pending/error states, Ask the Match UX, chat timestamps/errors, leaderboard empty state, scorecard readability, completed/innings-break transitions, offline banner clarity, PWA standalone viewport). | Audited in Session 1 |

---

## 2. Goals & Non-Negotiable Principles

1. **100% Honest Data (Zero Fake Fixtures):** Every match card, score, status pill, partnership, last wicket, toss, series label, prediction result, leaderboard row, and chat message shown in production **must** originate from PostgreSQL/API — or render a clean, honest empty/loading/error state. Never display a hardcoded match as `LIVE`.
2. **Preserve Evaluator Contracts (`DEC-14`):** All REST endpoints (`/api/health`, `/api/auth/*`, `/api/matches`, `/api/matches/:id/balls?since=`, `/predictions`, `/leaderboard`, `/chat`, `/ask`, `/simulate`), WebSocket `/ws?matchId=<id>&since=<seq>`, `10/3/0` prediction scoring, `5/10s` chat rate limit, and `422` AI moderation must remain **100% intact**.
3. **Deterministic, Realistic Cricket Rules:** Keep all ICC rules exact (legal balls only for overs, extras, strike rotation, bowler-credited wickets, 4-over bowler quota in T20, free-hit rules) while making delivery probabilities genuinely match-aware.
4. **Authentic Cricket Product Design (`brief.md` §9):** Study real reference apps (ESPNcricinfo, Cricbuzz, SofaScore, The Athletic) before writing CSS. Eliminate dashboard boxiness, nested card-in-card clutter, and bloated padding. Favor sharp score hierarchy, crisp tabular numbers, clear active-match focus, and effortless thumb-first mobile usage.
5. **User-First Validation Before Coding:** Do **not** blindly rewrite UI or simulator math. Start with a dedicated **User-Perspective Bug Audit & Design Alignment session**, prioritize fixes together, and ship in small verifiable mini-sessions with one commit per step.

---

## 3. Scope — The 5 Workstreams

### 3.1 Workstream A — User-Perspective Bug Audit *(Dedicated First Session)*
Walk through the live production app end-to-end **as Mohan (first-time anonymous fan on mobile + signed-in fan + desktop viewer + admin)** without making code edits yet:
- Anonymous landing experience (desktop 1440px & mobile 390px)
- Match discovery & switching
- Scoreboard clarity (innings 1, innings break, innings 2 chase, completed match)
- Ball-by-ball timeline, commentary arrival/pending/error states
- Scorecard batting/bowling tables & partnerships/fall of wickets
- Predictions flow (understanding, signing in, picking bucket, lock, settlement, leaderboard tie-in)
- Fan chat (empty state, sending, moderation `422`, rate limit `429`, XSS safety)
- Ask the Match (first impression, helpfulness, refusal clarity, error/retry)
- Auth modal & session persistence
- Offline & reconnect experience (PWA standalone mode)
- Output: a prioritized **Bug Ledger** (`P0 Broken/Fake`, `P1 Confusing/Unrealistic`, `P2 Polish`) appended to this spec before implementation begins.

### 3.2 Workstream B — Zero Mock Data & Production Hygiene
- **Delete fake fixtures from runtime UI:** Match feed / ticker strip consumes **only** `GET /api/matches` (never `buildMatchFeedCards()`). When only `demo` exists, display it cleanly without inventing fake `SA vs ENG` / `MI vs RCB` cards. *(Optionally consider seeding 1 extra real `scheduled` or `completed` match only if clearly desired — default is **single honest `demo` match**.)*
- **Real match metadata:** Add optional real fields (`series`, `venue`, `toss_summary` — or clean nullable fields with honest `"Simulated T20"` defaults) in PostgreSQL `matches` + `seed.ts` (with a clean Drizzle migration), and compute **real** `currentPartnership` and `lastWicket` from persisted `deliveries` in `match-repository.ts`!
- **Remove mock fallbacks in `match-centre.tsx`:** Chat, leaderboard, predictions, previous settlement, and Ask quick prompts must come from real API state or honest empty/error states. Keep `mock-match.ts` **only** if needed for unit tests (or behind an explicit dev-only story/test harness, never reachable by production users).
- **Hide/remove dev `"States"` preview popover** from production header (gate strictly behind `process.env.NODE_ENV === 'development'` or remove completely so live users never see fake toggles!).
- **Real-time match status honesty:** Never show `LIVE` on a `scheduled`, `innings_break`, or `completed` match — and show a clear badge when a match is paused/idle in `AUTO` mode (`Paused — idle` or `Scheduled` / `Innings Break` / `Final`).

### 3.3 Workstream C — Smart, Realistic T20 Cricket Simulator
Upgrade `generateDeliveryOutcome()` in `apps/api/src/domain/cricket.ts` into a **context-aware** T20 simulation engine (still pure, seedable/testable with `rng`, zero AI cost!):
- **Match phase curves:**
  - **Powerplay (Overs 1–6):** Higher boundary/dot variance (fielding restrictions), attacking openers, moderate wickets (~6.5–9.0 RPO).
  - **Middle Overs (Overs 7–15):** Rotation-heavy (singles/twos), spin/pace squeeze, occasional wickets & boundaries (~6.8–8.5 RPO).
  - **Death Overs (Overs 16–20):** Aggressive hitting (4s/6s up), higher yorker/mistime wicket chance, more wides/no-balls (~9.0–12.0 RPO).
- **Chase pressure (Innings 2):** Adjust aggression & risk based on **required run rate (RRR)** vs current momentum (safe cruise when RRR < 6, frantic hitting + wicket clusters when RRR > 11).
- **Batter & Bowler awareness:**
  - Use `PlayerRole` (`batter`/`keeper` vs `all_rounder` vs `bowler`/tailender) so tailenders don't bat like Virat Kohli!
  - Track **batter balls faced** ("set" batters slightly lower dot/wicket chance & higher boundary chance after ~10 balls).
  - Enforce T20 **4-over maximum per bowler** and realistic bowling rotation (no bowler bowling 8 overs in a T20, never bowling consecutive overs!).
- **Cricket detail fidelity:**
  - Optional **Free Hit** flag on the delivery immediately following a `no_ball` (non-run-out dismissals impossible on a free hit!).
  - More realistic **runs distribution** targeting typical T20 scores (~145–205, average ~165–180 instead of frequent 250+/3!).
  - Realistic **wicket clusters** and occasional **2s/3s**, **wide + runs**, **nb + 4/6**, **leg-byes/byes**.
  - **Real Fall of Wickets (FoW)** and **Current Partnership** derived strictly from `deliveries`!
- Keep existing unit tests passing + add statistical Monte-Carlo sanity test (e.g., simulate 200 T20 innings and assert median score, median wickets, extras %, and bowler max-over cap fall in realistic T20 ranges!).

### 3.4 Workstream D — Clear, Engaging Predictions UX
Redesign `PredictionPanel` around **instant comprehension** in under 3 seconds:
1. **Unambiguous header & context:** Clearly show *"Predict Over **X**"* alongside a tiny subtitle *"Current over: **Y.b** · Locks in **N** balls"* (shows exact live countdown until the target over starts!).
2. **Visual scoring guide (always legible, compact):** Clean 1-line pill legend right inside the panel: `Exact: +10 pts` · `Next bucket: +3 pts` · `Miss: 0 pts`.
3. **Clear bucket cards (one-handed mobile friendly, ≥48px tap targets):**
   - `0–5 runs` (`Tight`)
   - `6–10 runs` (`Par`)
   - `11+ runs` (`Big`)
   - Highlight selected state crisply; show inline explanation before submit (*"You win +10 if Over X finishes between 6 and 10 runs, +3 if 0–5 or 11+."*).
4. **Live feedback loop (real DB data only):**
   - After submitting → show *"Locked in for Over X: **6–10**"* with live over progress once Over X begins!
   - When an over settles → show **real** previous over result (actual runs, winning bucket, your pick, and exact points earned `+10` / `+3` / `+0`) pulled from `GET /api/matches/:id/predictions/me` (never mock!).
   - Show current user's **rank & total points** right inside the prediction card when signed in!
5. **Clean anonymous state:** Clear *"Sign in to play — free, takes 10 seconds"* button without disabling the UI in a confusing dead-looking way (let fans tap a bucket first and prompt sign-in smoothly!).

### 3.5 Workstream E — Authentic Cricket UI Redesign (Anti-Dashboard)
Stop looking like a generic card-inside-card dashboard — design like a **real live cricket product** fans keep open for 3 hours:
- **Design research checkpoint first:** Compare layout density, score strip hierarchy, timeline styling, tab design, typography, and color restraint against **ESPNcricinfo**, **Cricbuzz**, **SofaScore**, and **The Athletic** before rewriting CSS/components.
- **Resolve the theme decision honestly (`UQ-65-01`):**
  - `brief.md` §9 & `specs/00-constitution.md` (`P11`) specify **Broadcast Meets Editorial** (deep green-black surfaces, warm white typography, restrained lime accents, red for wickets).
  - Current code uses **Cricbuzz Pastel** (light `#F8F9FF` canvas with multi-pastel cards: sky, peach, periwinkle, mint, rose, butter).
  - **Session 1 decides explicitly** whether to:
    - **(A)** Shift cleanly to **`brief.md` §9 Broadcast Meets Editorial** (dark green-black, ultra-sharp broadcast feel — matches constitution verbatim!), **OR**
    - **(B)** Keep a **crisp, flat Editorial Light** look (pure daylight ESPNcricinfo/Athletic style, dropping ALL rainbow pastel cards and nested box-in-box borders — update `brief.md` §9 / `P11` explicitly if chosen).
    - *(Either way: kill rainbow pastel dashboard cards and nested rounded boxes!)*
- **Structural UI upgrades:**
  - Single-axis calm dividers & crisp hairline borders instead of heavy nested cards.
  - Dominant, instantly scannable **score hero** (big tabular score, overs, CRR/RRR, target/equation, real partnership & last wicket, subtle live indicator).
  - Compact horizontal **Recent Overs strip** (true cricket broadcast style, scrollable on mobile).
  - Cleaner **Ball-by-Ball Commentary feed** grouped by over with end-of-over summary banner (`END OF OVER 6 · 9 runs · IND 52/1`).
  - Readable, high-density **Scorecard** (batting + FoW + bowling table + extras line).
  - Distinct, purpose-built **Mobile (390px)** layout with pinned compact score bar + effortless bottom tabs.
  - Update PWA manifest `theme_color` / `background_color` / icons to match the final chosen palette.

---

## 4. Functional & Non-Functional Requirements

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **S65-FR-01** | Zero fake match cards in production | Production UI renders **only** matches returned by `GET /api/matches`; zero references to `SA vs ENG`, `MI vs RCB`, `PAK vs NZ`, `IND vs SL`, or `Border-Gavaskar`. |
| **S65-FR-02** | Zero mock metadata leaks | Match series/venue/toss/partnership/last-wicket come from DB/API (or render cleanly omitted / `"Simulated T20"` — never `MOCK_DATASET`). |
| **S65-FR-03** | Zero dev preview toggles in prod | `"States"` preview menu and mock advance/reset controls are completely absent in production builds. |
| **S65-FR-04** | Realistic T20 simulator | Phase-aware (PP/Mid/Death), RRR chase-aware, role-aware (tailenders vs batters), set-batter curve, 4-over bowler max quota, free-hit safety on no-ball; 200-innings Monte-Carlo test lands inside realistic T20 distributions. |
| **S65-FR-05** | Understandable Predictions UX | Users immediately see target over vs current over, balls remaining until lock, `+10 / +3 / 0` scoring legend, real previous-over settlement, and personal rank/points. |
| **S65-FR-06** | Authentic Cricket UI (Anti-Dashboard) | Approved reference-inspired redesign implemented across desktop (1440px) & mobile (390px) with no nested pastel dashboard boxes, zero horizontal overflow, full keyboard & ARIA support, and matching PWA theme/icons. |
| **S65-FR-07** | Contract Preservation | All evaluator REST endpoints, `/ws` protocol, `10/3/0` scoring, `5/10s` chat rate limit, `422` AI moderation, and offline scorecard recovery continue passing all tests. |
| **S65-NFR-01** | Honest Empty/Error States | Empty leaderboard, empty chat, zero deliveries, and API errors show crisp editorial states — never fake populated rows. |
| **S65-NFR-02** | No AI Cost Regression | Simulator improvements are 100% deterministic TypeScript math (zero extra AI calls or tokens). |

---

## 5. Locked Decisions (Session 1 Sign-off)

All 4 open decisions are now **locked**:

1. **`UQ-65-01` — Visual Direction (LOCKED — Dual Theme: Soft Pastel Light + Responsive Dark Mode):**
   - **Light Mode (Daylight Editorial + Whisper-Soft Pastels):** Clean off-white/cool-slate canvas (`#F7F8FA` / `#FFFFFF`) with calm hairline dividers and **muted, low-saturation pastel accents** used sparingly for semantic badges, chips, and soft surface highlights — **never** loud rainbow card-in-card wrapper boxes.
   - **Dark Mode (User-Toggleable + `prefers-color-scheme`, finalized in UI revamp):**
     - **Unified Blue-Slate Dark Theme (Mobile & Desktop):** Calm slate canvas (`#0F1419`), elevated card surface (`#182028`), raised control surface (`#202A35`), crisp hairlines (`#2B3642`), off-white text (`#F1F5F9`), muted text (`#94A3B8`), calm sky-blue primary accent (`#60A5FA`), emerald live indicator (`#34D399`), and red strictly reserved for wickets/destructive states (`#F87171`).
   - **Theme Toggle:** Sun/Moon/System toggle in header, persisted in `localStorage` with a tiny inline init script to avoid theme flash on reload; PWA `manifest.ts` and `<meta name="theme-color">` aligned cleanly (`prefers-color-scheme` light/dark).
   - **Alignment note:** Updated `00-constitution.md` (`P11`) and `product-brief.md` (`DEC-15`) to formally ratify this implemented light + blue-slate dark theme as the baseline.
2. **`UQ-65-02` — Match Discovery Count (LOCKED — Single Honest Match):** Keep **1 honest real match (`demo`)** in PostgreSQL (no fake `SA vs ENG` / `MI vs RCB` cards) and make **Live Match** the default landing view on **both mobile and desktop**. Discovery/Feed tab only renders real rows from `GET /api/matches`.
3. **`UQ-65-03` — Real Metadata & Migration `0005` (LOCKED):** Add nullable `series`, `venue`, and `toss_summary` columns to PostgreSQL `matches` table via migration `0005` (seeded with honest values for `demo`), and derive `currentPartnership`, `lastWicket`, and `fallOfWickets` purely from persisted `deliveries` in `match-repository.ts`.
4. **`UQ-65-04` — Prioritized Bug Ledger (LOCKED):** Execute against the full **P0-01..P0-07, P1-01..P1-10, P2-01..P2-07** ledger below (`P2-01` & `P2-05` updated for the locked dual-theme system).

---

## 6. Session 1 — First-Time User Bug Ledger (P0 / P1 / P2)

> Audited directly from the codebase strictly through the eyes of a **first-time cricket fan** landing on Krikbuzz Live (mobile 390px + desktop 1440px, anonymous + signed-in). Zero app code modified in Session 1.

### P0 — Broken, Fake, or Trust-Destroying (Fix First)

| ID | Area | First-Time User Experience | Exact Location |
| :---: | :--- | :--- | :--- |
| **P0-01** | **Fake `LIVE` matches & ticker** | Landing screen displays 5 fabricated matches (`SA vs ENG` `LIVE`, `MI vs RCB`, `AUS vs IND` Test `356 & 197/6`, `PAK vs NZ`, `IND vs SL`). Clicking them does nothing; hovering says *"Preview match — full mock feed available on demo match"*. | `apps/web/lib/mock-match.ts:1036`, `apps/web/components/match-centre/match-feed.tsx` |
| **P0-02** | **Flash of fake match on initial load** | `useLiveMatch` initializes `source = "mock"` while `fetchMatchDetail()` is in flight. First-time visitors see a fake `IND vs AUS 138/4` chase & fake chat for ~300–800ms before it snaps to the real match state (e.g., `0/0`). | `apps/web/lib/use-live-match.ts:52`, `apps/web/components/match-centre/match-centre.tsx:100` |
| **P0-03** | **Mock metadata leaks onto real match** | `mapMatchDetailToMeta()` injects fake `series`, `venue`, `toss`, `currentPartnership`, and `lastWicket` from `MOCK_DATASET.match`. `match-feed.tsx` even hardcodes `"Kohli · Pandya"` and `"S. Yadav 8 (6) / 112/4 · 12.2 ov"`. | `apps/web/lib/live-match-client.ts:231`, `match-centre.tsx:219`, `match-feed.tsx:368,394` |
| **P0-04** | **Mock prediction window & fake `+10 pts`** | Whenever `openPredictionWindow` is `null` (Over 20, innings break, completed match), UI silently falls back to `MOCK_DATASET.predictionWindow` (fake Over 14 Open!). When a user has no settled predictions, it shows a fake settled result (`+10 pts`). `MatchFeed` also always receives mock `predictionWindow`. | `match-centre.tsx:157–185,535,686` |
| **P0-05** | **Dev Preview menu exposed in production** | Header sliders icon opens `"Dev Preview"` (`Offline`, `Error`, `Empty`, `Locked`, `Settled`, `Next ball`, `Reset`) on the live site — makes the app look unfinished and lets fans accidentally break their view. | `apps/web/components/match-centre/app-shell.tsx:153–249` |
| **P0-06** | **Mock email & name pre-filled in Auth modal** | Opening Sign in / Sign up pre-populates the inputs with `MOCK_DATASET.demoUser.name` and `email` — confusing and looks broken to a real visitor. | `apps/web/components/match-centre/auth-modal.tsx:24–25`, `match-centre.tsx:846` |
| **P0-07** | **Match result never shown on public scoreboard** | `match.resultSummary` is displayed on `/admin` but **never** rendered in `scoreboard.tsx` or `app-shell.tsx`. A finished match freezes with no result banner (*"IND won by 6 wickets"*). | `apps/web/components/match-centre/scoreboard.tsx`, `app-shell.tsx:321` |

### P1 — Confusing, Unrealistic, or Missing Cricket UX

| ID | Area | First-Time User Experience | Exact Location |
| :---: | :--- | :--- | :--- |
| **P1-01** | **Unrealistic flat-RNG simulator** | One static probability table across all 20 overs — no Powerplay/Middle/Death curve, no RRR chase pressure, no batter role/tailender skill or set-batter curve, robotic fixed 5-bowler cycle (`rotation[over % len]`) without explicit 4-over max quota enforcement, no free-hit after `no_ball`. | `apps/api/src/domain/cricket.ts:190–205,730–788` |
| **P1-02** | **Confusing Predictions UX** | No current-over context or balls-to-lock countdown, cryptically says `"10 exact · 3 adj"`, resets/loses user's bucket choice across sign-in, doesn't show user's rank/points, and shows fake/empty states poorly during `innings_break` / `completed` / `scheduled`. | `apps/web/components/match-centre/prediction-panel.tsx`, `match-repository.ts:430` |
| **P1-03** | **Mobile landing buries the live match** | First-time mobile users land on `MatchFeed` (list of cards + fake matches) instead of the live scoreboard. They have to tap once just to reach the actual match centre. | `match-centre.tsx:70,678–706` |
| **P1-04** | **Empty `FanChat` & `Leaderboard` render blank boxes** | When `viewState === "ready"` and `messages.length === 0` or `entries.length === 0`, fans see an empty white well / bare table header with no friendly CTA (*"Be the first to predict an over!"*). Same for empty `PlayerStats` before ball 1. | `fan-chat.tsx:136–177`, `leaderboard-table.tsx:52–128`, `player-stats.tsx:96–155` |
| **P1-05** | **Duplicate Commentary widget** | `BallTimeline` already renders every ball's AI commentary inline, while a separate `AI Commentary Desk` card repeats the exact same lines right next to it — clutter & wasted scroll. | `ball-timeline.tsx:177`, `commentary-feed.tsx:45`, `match-centre.tsx:578,668` |
| **P1-06** | **No Fall of Wickets (FoW) & weak over headers** | Scorecard lacks Fall of Wickets. Timeline over headers show the bowler + current cumulative score rather than an authentic **End of Over** summary strip (runs conceded, wickets, team score). | `player-stats.tsx`, `ball-timeline.tsx:117–125` |
| **P1-07** | **Mobile pinned score strip wrong outside live chase** | `MobileScoreStrip` checks `innings.innings === 2` without checking `match.status === "live"` — so a finished match or chase with `target === 0` displays `"Need 0 off 0b"`! | `app-shell.tsx:314–340` |
| **P1-08** | **Ask the Match dead-ends anonymous users** | Quick-prompt chips are completely disabled when signed out (no tap-to-sign-in feedback), and the UI leaks dev copy (`"Strictly bounded stats · Refuses speculation"`, `"seq #42"`). | `ask-match-panel.tsx:188–320` |
| **P1-09** | **No mock-free offline/API-down state on first visit** | If API is unreachable on a brand-new device with no cache, `useLiveMatch` sets `source = "mock"` and displays fake live data labeled `Live` instead of an honest `"Can't reach live feed"` error state. | `use-live-match.ts:368–395`, `match-centre.tsx:100` |
| **P1-10** | **`scheduled` / `innings_break` / `completed` prediction edge case** | `openPredictionWindow` computes `nextOver = Math.floor(legalBalls / 6) + 2` — skips Over 1 before the match starts, and returns `null` during innings break without distinguishing `"Next innings opens soon"` vs `"Match finished"`. | `apps/api/src/services/match-repository.ts:427–441` |

### P2 — Polish, Jargon Removal & Authentic Product Feel

| ID | Area | Issue | Exact Location |
| :---: | :--- | :--- | :--- |
| **P2-01** | **Over-saturated card-in-card UI & missing dark mode** | Full-bleed sky/peach/periwinkle/mint/butter/rose nested boxes feel harsh and dashboardy. **Locked fix (`UQ-65-01`):** calm hairline hierarchy with whisper-soft muted pastel accents in **Light Mode**, plus **OLED green-black dark mode on mobile (`< lg`)** and **softer charcoal-forest dark mode on desktop (`>= lg`)** with a user toggle. | `apps/web/app/globals.css`, `apps/web/components/ui/card.tsx`, `match-centre.tsx:605` |
| **P2-02** | **Developer jargon leaks into fan UI** | `seq #42` in MatchHeader, BallTimeline, RecentOvers tooltips, AskMatchPanel; `UTC` hardcoded timestamps in ConnectionBanner; footer reads `"Krikbuzz Live · Stage 5 AI Integration"`. | `match-header.tsx:48`, `ball-timeline.tsx:171`, `connection-status.tsx:22`, `match-centre.tsx:846` |
| **P2-03** | **Hardcoded chase copy in chat** | `FanChat` placeholder always says `"Say something about the chase…"` even during 1st innings or pre-match. | `fan-chat.tsx:231` |
| **P2-04** | **`Preview 422` button left in FanChat** | Exposed whenever `!isApiLive` (including slow initial API load). | `fan-chat.tsx:251–263` |
| **P2-05** | **PWA manifest & theme color mismatch** | Update `theme_color`, `background_color`, and `layout.tsx` viewport `themeColor` media rules (`prefers-color-scheme: light` / `dark`) to match the locked Soft Pastel Light + OLED Dark palette. | `apps/web/app/manifest.ts`, `apps/web/app/layout.tsx` |
| **P2-06** | **Desktop `Leaderboard` tab keeps full MatchHero above it** | Switching to `Leaderboard` still stacks Ticker Strip + Match Header + Full Scoreboard above the rankings table, pushing the leaderboard below the fold. | `match-centre.tsx:433,551` |
| **P2-07** | **Admin status badge / `scheduled` clarity** | First-time visitors landing on a `scheduled` (0/0) match see `"Live"` badge in top nav (because WS is connected!) while the match hasn't started yet — conflates *connection* status with *match* status. | `connection-status.tsx`, `scoreboard.tsx:55`, `app-shell.tsx:148` |

---

## 7. Real Cricket UI Inspiration Synthesis (Session 1 Research)

What makes the best live sports apps feel **real, calm, sharp, and non-dashboardy**:

| Reference | Key Patterns to Steal | What to Avoid |
| :--- | :--- | :--- |
| **ESPNcricinfo** | Dominant match score hero with clean status line; horizontal tab rail; bold **End-of-Over summary cards** inside ball-by-ball commentary; clear **Fall of Wickets** line; compact recent-overs scroller; clear batter/bowler tabular columns with striker dot. | Heavy multi-ad density and cluttered 3-column chrome around the match. |
| **SofaScore** | Layered dark charcoal/deep-slate elevation (never pure `#000000`); crisp hairline dividers instead of thick boxes; high-density micro-typography with **tabular numerals**; restrained semantic color (**only** red for wickets, accent for live/boundaries, muted grey for dots). | Over-packed odds/betting widgets and tiny low-contrast labels. |
| **Cricbuzz** | Instant sunlight/thumb readability; sticky compact mobile score bar that never loses match context; scannable reverse-chronological ball feed with unmistakable color-coded chips (`4`, `6`, `W`); low-friction tab switching. | Wall-of-text commentary without over dividers, cramped fat-finger table rows, dated visual styling. |
| **The Athletic** | **Restraint & editorial calm:** monochromatic canvas where whitespace + typography + single-axis hairlines do the heavy lifting; color reserved strictly for live pulse, key events, and team badges; warm off-white text on dark surfaces to reduce night-match eye strain. | Slow magazine pacing where live ball density disappears. |

**Direct Translation to Krikbuzz Live:**
- Use **two cohesive, eye-safe themes** (`UQ-65-01`):
  - **Light Mode:** Clean off-white editorial surfaces with **whisper-soft, low-saturation pastel tints** used strictly as accents (status pills, ball chips, subtle live row tint) — **never** loud nested rainbow wrappers.
  - **Dark Mode:** **OLED green-black on mobile (`< lg`)** for crisp night-match readability and battery efficiency, and **softer charcoal-forest on desktop (`>= lg`)** so large displays stay calm and comfortable.
- Separate **Connection Status** (subtle dot/banner only when degraded) from **Match Status** (`LIVE` / `INNINGS BREAK` / `FINAL` / `PRE-MATCH`).
- Make **Live Match** the default landing view on **both mobile and desktop** — no fake multi-match feed blocking the real match.
- Keep **strict semantic color discipline**: neutral dots, restrained accents for boundaries/live, red reserved exclusively for wickets & destructive errors.
- Replace duplicate commentary card with **one crisp over-grouped Ball-by-Ball feed** featuring bold **End-of-Over summary banners**.

---

## 8. Session 3 / 3.5 — Simulator Realism Report & Match Queue

### 8.1 1,000-Match (2,000-Innings) Isolation Evaluation Report

Executed deterministically against `apps/api/dist/apps/api/src/domain/cricket.js` (`generateDeliveryOutcome` + `applyDelivery` + `isNextBallFreeHit` + `computeCompletedOversByBowler`) across **1,000 full 20-over T20 matches** with AI commentary disabled.

**Issues Caught & Fixed During Audit:**
1. **Wicket-type realism:** Initial weights produced `hit_wicket: 3.0%` (10× too high) and `caught: 47.5%` (too low). Tuned to real ICC Men's T20I distributions (`caught 64%`, `bowled 17%`, `lbw 7.5%`, `run_out 8%`, `stumped 3.1%`, `hit_wicket 0.4%`).
2. **Century inflation:** Set-batter protection above 25 balls stayed too safe (`139` hundreds in 2,000 innings = `7.0%`). Added late-innings fatigue/slog risk after 35 balls faced (`ballsFaced >= 35` → `wicket × 1.18`), lowering centuries to `86` (`4.3%`).
3. **Chase balance & final-over nerves:** Softened RRR over-penalty slightly and added mild dot/wicket tension when chasing `≤ 16` off the final 6 balls while keeping every tie 100% legal and unrigged.

**Before vs After Results (1,000 Matches / 2,000 Innings):**

| Metric | Initial Tuned Sim | Final Tuned Sim | Real T20I / IPL Reference |
| :--- | :---: | :---: | :--- |
| **1st-inn Mean / Median** | `175.6 / 178` | **`172.6 / 174`** | `~168–180` |
| **1st-inn P10 – P90 (Min / Max)** | `143–206` (`74 / 246`) | **`140–203`** (`64 / 237`) | `135–210` |
| **Bat 1st / Chase / Tie** | `53.6% / 45.2% / 1.2%` | **`51.3% / 48.0% / 0.7%`** | `~50% / 49% / 0.8–1.0%` |
| **Close Finishes (≤5 runs or ≤1 wkt)** | `5.0%` | **`5.5%`** | Rare thrillers |
| **Avg Wickets / All-out %** | `6.0 / 17.9%` | **`6.1 / 17.2%`** | `~6.0–6.8 / ~18%` |
| **Powerplay (Overs 1–6)** | `50.1` (`8.35` RPO, `1.76` wkts) | **`50.1`** (`8.35` RPO, `1.74` wkts) | `46–52` (`7.7–8.6` RPO) |
| **Middle → Death RPO** | `7.85 → 10.77` | **`7.76 → 10.58`** | `7.2–8.0 → 9.8–11.2` |
| **Scoring Mix (Legal: 0 / 1 / 2 / 3 / 4 / 6)** | `33.3 / 32.6 / 7.8 / 0.9 / 12.1 / 6.3%` | **`33.5 / 32.6 / 7.8 / 1.0 / 11.8 / 6.2%`** | Balanced T20 profile |
| **Extras % of Runs** | `4.3%` (`3.70` wd, `0.68` nb, `0.61` b, `1.43` lb) | **`4.3%`** (`3.70` wd, `0.69` nb, `0.59` b, `1.44` lb) | `~4.5–6.0%` |
| **Wicket Types (c / b / lbw / ro / st / hw)** | `47.5 / 19.9 / 11.8 / 10.6 / 7.2 / 3.0%` | **`63.4 / 16.8 / 7.8 / 8.5 / 3.2 / 0.3%`** | `~63 / 17 / 7 / 8 / 3 / 0.2%` |
| **Top-order vs Tailender (Avg @ SR)** | `29.9 @ 138.8` vs `7.3 @ 89.2` | **`28.9 @ 137.3`** vs **`8.1 @ 91.6`** | Realistic batting drop-off |
| **100s in 2,000 Inn (Top P50 / P90)** | `139` (`62 / 95`) | **`86`** (`60 / 89`) | `0.88` fifties / inn |
| **Prediction Buckets (`0–5` / `6–10` / `11+`)** | `27.8% / 41.6% / 30.6%` | **`28.4% / 41.6% / 29.9%`** | Balanced 3-way game |
| **Maidens / Huge Overs (18+)** | `167 (0.4%) / 4.4%` | **`175 (0.5%) / 4.2%`** | Realistic T20 variance |
| **Legality Violations (FH / >4 ov / Consec.)** | `0 / 0 / 0` (`1,407` free hits) | **`0 / 0 / 0`** (`1,427` free hits) | **100% legal** |

### 8.2 Rotating Match Queue & Retention Policy (Session 3.5)

- **Default cadence:** `2999 ms` (`DEFAULT_INTERVAL_MS`, strictly `< 3000 ms` evaluator floor from `brief.md` §4.4).
- **Real fixture pool (`apps/api/src/db/fixtures.ts`):** 6 T20 matchups (`IND vs AUS`, `SA vs ENG`, `PAK vs NZ`, `AUS vs ENG`, `IND vs SA`, `NZ vs ENG`), 22 unique players each with roles and honest metadata.
- **Evaluator invariant preserved:** `id = 'demo'` **always** holds the active match. `queue-1` and `queue-2` are real `scheduled` PostgreSQL rows.
- **Atomic rotation (`PostgresMatchRepository.rotateMatchQueue`):**
  1. Locks `demo` (`FOR UPDATE`) and bulk-archives innings, players, deliveries, commentary, and chat into `hist-<timestamp>` via single-roundtrip `INSERT ... SELECT` SQL.
  2. Prunes `chat_messages` & `ai_commentary` for `hist-*` matches older than the **2 most recent**; drops `hist-*` matches older than the **5 most recent** (deleting `deliveries` first for `ON DELETE RESTRICT` safety).
  3. Never deletes `demo` or `ai_jobs` (preserves cumulative `/admin` AI spend telemetry).
  4. Promotes `queue-1` → `demo`, shifts `queue-2` → `queue-1`, and refills `queue-2` excluding active and `queue-1` titles to avoid back-to-back repeats.
- **Timed wall-clock schedules intentionally deferred** past Stage 7 to avoid unnecessary CPU usage on idle matches and restart-safe cron complexity before evaluation hardening.

### Ratified Color Token Blueprint (Matches `apps/web/app/globals.css`)

| Token Role | Light Mode (Daylight Editorial) | Dark Mode (Unified Blue-Slate) |
| :--- | :--- | :--- |
| Canvas (`--background`) | `#FAFBFD` | `#0F1419` |
| Panel (`--surface`) | `#FFFFFF` | `#182028` |
| Elevated (`--surface-elevated`) | `#F1F4F9` | `#202A35` |
| Hairline (`--border`) | `#E3E7F0` | `#2B3642` |
| Primary Text (`--foreground`) | `#111827` | `#F1F5F9` |
| Muted Text (`--foreground-muted`) | `#475569` | `#94A3B8` |
| Primary Accent (`--accent`) | `#0F4C81` (deep slate-blue) | `#60A5FA` (calm sky-blue) |
| Wicket (`--wicket`) | `#B91C1C` / soft `#FCEEEF` | `#F87171` / soft `rgba(248,113,113,0.15)` |
| Four (`--boundary`) | `#3751A0` / soft `#F1F2FC` | `#93C5FD` / soft `rgba(147,197,253,0.14)` |
| Six (`--six`) | `#92620A` / soft `#FBF6E6` | `#FBBF24` / soft `rgba(251,191,36,0.14)` |
| Live (`--live`) | `#166534` / soft `#ECF7F1` | `#34D399` / soft `rgba(52,211,153,0.14)` |
| Peach / Predict (`--secondary`) | `#8C4B36` / soft `#FCF1EB` | `#FDBA74` / soft `rgba(253,186,116,0.14)` |

---

## 9. Session 6: UI Revamp, Motion, Avatars, Ask Persistence & Sound Design

Completed on branch `feat/ui-revamp` (see [ARCHITECTURE.md](../../ARCHITECTURE.md) for full technical overview):

1. **Dual-Theme Harmony:** Restored soft pastel rainbow cards (sky, periwinkle, peach, mint, butter) in Light Mode while keeping Dark Mode unified blue-slate (`#0F1419` / `#182028`, `#60A5FA` accent, `#34D399` live, red strictly for wickets/errors). Replaced 3-state theme toggle with a crisp 2-state `light <-> dark` toggle using `document.startViewTransition()` (`180ms ease-out`).
2. **Brand Identity & Graphics:** Replaced placeholder `K` box with minimal **3 stumps + coral flying bail** SVG mark and two-tone **`Krik` / `buzz`** wordmark; regenerated PWA icons (`icon.svg`, `icon-maskable.svg`, `192`, `512`, `maskable`, `apple-touch-icon`, `favicon.ico`). Added inline offline SVG country flags (`team-flag.tsx`) and 6 optimized `800x450` stadium thumbnails (`match-media.ts`).
3. **Profile Sidebar / Popover & Hot-Loaded Avatars:** Rendered `ProfileMenu` via `createPortal(..., document.body)` matching active viewport (`matchMedia`), showing a full-height slide-over sidebar on mobile PWA and an anchored popover on desktop. Zero-migration numeric avatars (`1..5`) stored in `users.image`, validated via `normalizeAvatarCode()`, preloaded at boot, and served on `PATCH /api/auth/profile`, signup, leaderboard, and chat.
4. **Framer Motion & Liquid `StretchPill`:** Wrapped app in `<MotionConfig reducedMotion="user">`. Engineered `StretchPill` (`components/ui/stretch-pill.tsx`) using two-speed springs (`SPRING_STRETCH_LEAD` / `SPRING_STRETCH_TRAIL`) and subtle distance-scaled vertical squash across mobile/desktop nav, `SegmentedTabs`, innings switcher, commentary filters, prediction buckets, and auth mode toggle.
5. **True 5-Slot Chat Quota Ring:** Discord-style grouped chat with optimistic greyed-out `sending...` rows and a real 5-segment circular SVG quota ring around Send (`1..3` blue, `4` amber, `5` red lock + numeric countdown) pinned to fixed slots with `260ms` draw-in, smooth 10s drain + tail fade, and HTTP `429` `Retry-After` syncing.
6. **Instant Live Tab & Scroll Memory:** Kept mobile Live tab mounted with `hidden`/`block`, memoized commentary grouping/filters, removed mount animation storms on historical balls, replaced `scrollIntoView()` in Chat and Ask AI with inner-container scroll memory, and added per-tab mobile `window.scrollY` restoration.
7. **Persistent Ask AI + Thinking UI:** Added immediate optimistic question bubble + `AiThinkingBubble` animation; lifted Ask AI state to `MatchCentre` backed by `sessionStorage` (`krikbuzz_ask_history_v1`, max 20 turns/match, cleared on sign-out or `Clear` button).
8. **Witty Broadcast Commentary:** Upgraded `commentary-agent.ts` with witty, fact-safe broadcast examples (`25 to 85 chars`, zero hallucinated shots/fielders/ducks) and `commentary-worker.ts` with per-match rolling `toneMemory` (`phase`, `streakHint`, last 5 `recentLines`).
9. **Zero-Download Sound Engine:** Added Web Audio API synthesizer (`apps/web/lib/sound.ts`) unlocked on first user gesture with mute switches in Profile Menu/Sidebar (signed-in) and TopNav (signed-out), persisted in `localStorage` (`krikbuzz_sound_muted`). Plays restrained cues on fresh live `4`, `6`, `W`, over completion, prediction lock/win (`+10`/`+3`), chat send/rate limit, Ask reply, and theme toggle.
