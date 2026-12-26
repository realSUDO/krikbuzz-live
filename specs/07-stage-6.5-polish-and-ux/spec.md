# Stage 6.5 — Product Polish, Realism & UX Hardening Specification

**Status:** Draft — Ready for Session 1 Review (v0.1)  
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

## 5. Open Decisions for Session 1

1. **`UQ-65-01` — Visual Direction:** Switch back to **`brief.md` §9 Broadcast Meets Editorial** (dark green-black, warm white, restrained lime, red wickets) **OR** go **Crisp Editorial Light** (white/slate, zero rainbow pastel cards, Athletic/ESPNcricinfo feel)? *(Recommendation: **Broadcast Meets Editorial** dark — matches `brief.md` §9 & `P11`, looks genuinely iconic for live cricket at night/mobile, and immediately eliminates the generic pastel-dashboard vibe!)*
2. **`UQ-65-02` — Match Discovery Count:** Keep **1 honest real match (`demo`)** in the DB (recommended — hides clutter until real matches exist), or seed a second real `completed`/`scheduled` match for discovery realism?
3. **`UQ-65-03` — Real Metadata Fields:** Add nullable `series`, `venue`, `toss_summary` columns to `matches` table (tiny migration `0005`), and compute `currentPartnership` + `lastWicket` + `fallOfWickets` purely from `deliveries`?
4. **`UQ-65-04` — Bug Ledger Additions:** Capture every extra annoyance discovered during Session 1's live user walkthrough before writing a single line of fix code!
