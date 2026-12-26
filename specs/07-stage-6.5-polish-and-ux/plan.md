# Stage 6.5 — Product Polish, Realism & UX Hardening Plan (Sessions)

**Status:** Session 1 Locked — Ready for Session 2 (v1.0)  
**Date:** 2026-12-26  
**Spec Reference:** [`spec.md`](./spec.md)  
**Branch:** `feat/stage-6.5-polish-and-realism`

> Built in **focused mini-sessions** — one clear outcome per session, verified and committed cleanly before moving on. **Session 1 writes zero app code**: it audits the live app from a real fan's eyes and locks every design & bug decision first.

---

## Session Roadmap

| Session | Focus | Code Changes? | Exit Checkpoint |
| :---: | :--- | :---: | :--- |
| **1** | **User-Perspective Bug Audit & Design Inspiration** | No (research + spec update) | ✅ **Done** — P0/P1/P2 ledger, 4-app inspiration notes, `UQ-65-01..04` locked |
| **2** | **Kill All Mock Data & Dev Leaks (Honesty Pass)** | Yes (`api` + `web` + migration `0005` if approved) | ✅ **Done** — Zero fake matches/fallbacks, Dev Preview removed, migration `0005`, real `currentPartnership` / `lastWicket` / `fallOfWickets`, `resultSummary` banner, 94/94 tests + lint + build green |
| **3** | **Smart, Realistic T20 Cricket Simulator** | Yes (`apps/api/src/domain/` + tests) | ✅ **Done** — Phase-aware (PP/Mid/Death), RRR chase pressure, role/tailender & set-batter curves, 4-over bowler quota, free-hit safety, `2999ms` default, 200-innings Monte-Carlo test passing |
| **3.5** | **Rotating Match Queue & History Retention** | Yes (`apps/api` + minor `web` label) | ✅ **Done** — 6-fixture T20 pool, `queue-1`/`queue-2` upcoming rows, atomic bulk SQL archive to `hist-*`, prune chat/commentary after 2 history matches & drop after 5 (`demo` & `ai_jobs` preserved) |
| **4** | **Predictions UX Overhaul** | Yes (`apps/web` + minor `api` read helper if needed) | ✅ **Done** — Target over vs current over with live balls-to-lock countdown, plain-English `+10 / +3 / 0` legend & preview, live in-progress pick tracker, real previous-over settlement & user rank/points (even when closed), selected bucket preserved across sign-in, `P1-10` Over 1 fix on API + web, 104/104 tests + lint + build green |
| **5** | **Authentic Cricket UI Redesign (Anti-Dashboard)** | Yes (`apps/web` + PWA theme/icons) | ✅ **Done** — Dual theme (Soft Pastel Editorial light, OLED green-black mobile dark, charcoal-forest desktop dark) + no-flash Sun/Moon/System toggle, flat hairline hierarchy across every panel, duplicate `AI Commentary Desk` removed, End-of-Over banners, Partnership + FoW in scorecard, desktop Leaderboard above the fold, zero dev jargon, 107/107 tests + lint + build green |
| **6** | **Full Verification, Visual Pass & Merge** | Tests + polish fixes | Full desktop/mobile visual review, live EC2 deploy, `pnpm lint` + `pnpm build` + `pnpm test` green, ready to enter **Stage 7 — Evaluation Hardening** |

---

## Session 1 — User-Perspective Bug Audit & Design Inspiration *(Start Here Next!)*

**Goal:** Experience Krikbuzz Live strictly **as a real cricket fan** (not as its developer) and collect every single visual, domain, UX, and honesty bug before coding anything.

**Checklist:**
1. Walk through the live deployed app on **both mobile (390px)** and **desktop (1440px)**:
   - Anonymous first load (what confuses a brand-new visitor in the first 5 seconds?)
   - Feed / ticker / match switching (flag every fake or misleading card/status)
   - Scoreboard & match header (innings 1, innings break, innings 2 chase, completed)
   - Ball-by-ball timeline & AI commentary (readability, pending state, end-of-over breaks)
   - Scorecard tab (batting, bowling, extras, missing FoW/partnerships)
   - Predictions panel (what isn't obvious? what happens when signed out / locked / settled?)
   - Fan Chat & Ask the Match (empty states, error feedback, rate limit / refusal feel)
   - Auth modal & `/admin` link discoverability
   - Offline PWA / standalone installed app feel
2. Collect **real visual inspiration** from the web (ESPNcricinfo match centre, SofaScore live match, Cricbuzz mobile score, The Athletic editorial typography) — note specifically *what* makes them feel real, calm, sharp, and non-dashboardy.
3. Lock the 4 open decisions in [`spec.md` §5](./spec.md#5-open-decisions-for-session-1):
   - **`UQ-65-01`:** Dark **Broadcast Meets Editorial** (`brief.md` §9) vs **Crisp Editorial Light**
   - **`UQ-65-02`:** 1 real match (`demo`) vs additional seeded match
   - **`UQ-65-03`:** DB fields for `series` / `venue` / `toss_summary` (`0005` migration) + derived FoW/partnership
   - **`UQ-65-04`:** Final prioritized **Bug Ledger** (`P0` / `P1` / `P2`) appended to `spec.md`

**Exit condition:** Approved Bug Ledger + chosen visual direction + clear green light to code Session 2.

---

## Session 2 — Zero Mock Data & Production Hygiene

- Replace `buildMatchFeedCards()` and hardcoded ticker with real `GET /api/matches` list (with honest empty/loading/error states and accurate `LIVE` / `BREAK` / `RESULT` / `SCHEDULED` badges).
- Add real match metadata (`series`, `venue`, `toss_summary` if approved in `UQ-65-03`) + Drizzle migration `0005`.
- Derive **real** `currentPartnership`, `lastWicket`, and `fallOfWickets` from persisted `deliveries` in `apps/api/src/services/match-repository.ts`.
- Remove all `MOCK_DATASET` runtime references from `match-centre.tsx` and `live-match-client.ts`.
- Remove (or strictly dev-gate) the `"States"` preview menu and mock advance/reset controls from `app-shell.tsx` & `match-centre.tsx`.
- Update/add tests confirming zero mock strings leak into production components and zero API regressions.

---

## Session 3 — Smart, Realistic T20 Cricket Simulator

- Upgrade `apps/api/src/domain/cricket.ts`:
  - Phase multipliers (Powerplay `1–6`, Middle `7–15`, Death `16–20`).
  - Innings 2 chase / RRR pressure adjustment.
  - Batter role (`batter`/`keeper`/`all_rounder`/`bowler`) & balls-faced "set batter" curve.
  - Enforced T20 bowler **4-over cap** and realistic rotation.
  - Free-hit handling on delivery immediately after a `no_ball`.
  - Realistic extras & wicket distributions.
- Add `tests/stage-6.5-polish-and-ux/realistic-simulator.test.ts` running a 200-innings Monte-Carlo check (median total, median wickets, extras %, max bowler overs ≤ 4, no invalid free-hit wickets).
- Ensure Stage 3 cricket-domain tests remain 100% green.

---

## Session 4 — Predictions UX Overhaul

- Redesign `PredictionPanel` around instant clarity:
  - Target over header + live subtitle (`Current over: X.Y · Locks in N balls`).
  - Compact scoring legend (`Exact +10` · `Next +3` · `Miss 0`).
  - Clear `0–5` / `6–10` / `11+` bucket selector cards (`>= 48px` mobile tap targets) + dynamic plain-English preview line before submit.
  - Live locked/in-progress/settled state using **real** `predictions/me` data (actual runs, winning bucket, points awarded, current rank).
  - Friendly sign-in-to-predict CTA for anonymous users.

---

## Session 5 — Authentic Cricket UI Redesign (Anti-Dashboard + Dual Theme)

- Implement the locked `UQ-65-01` token system in `apps/web/app/globals.css`:
  - **Light mode:** crisp off-white editorial surfaces + whisper-soft muted pastel accents (no loud rainbow wrappers).
  - **Dark mode:** **OLED green-black on mobile (`< lg`)** and **softer charcoal-forest on desktop (`>= lg`)**, toggleable via header Sun/Moon/System switcher (persisted in `localStorage`, zero flash on reload).
  - Align PWA `manifest.ts` and `layout.tsx` viewport `themeColor` media rules (`prefers-color-scheme`).
- Refactor match centre components (`app-shell`, `match-header`, `scoreboard`, `recent-overs`, `ball-timeline`, `player-stats`, `fan-chat`, `leaderboard-table`, `ask-match-panel`, `match-feed`) to eliminate nested card bloat and deliver broadcast-grade score hierarchy.
- Remove the duplicate `AI Commentary Desk` card in favor of a single over-grouped Ball-by-Ball feed with bold **End-of-Over summary banners**.
- Add real **Fall of Wickets** + **Partnership** readouts in the scorecard and clean `resultSummary` banner on finished matches.
- Independently tune **Mobile (390px)** (Live Match default landing + sticky compact score bar) and **Desktop (1440px)** layouts — zero horizontal overflow, clean focus rings, accessible contrast, reduced-motion support.

---

## Session 6 — Verification, Visual Review & Deploy

- Run `pnpm lint`, `pnpm build`, and full `pnpm test`.
- Inspect live desktop (1440px) & mobile (390px) screenshots/walkthrough covering `scheduled`, `live`, `innings_break`, `completed`, `offline`, `empty`, and `error` states.
- Fix every remaining `P0`/`P1` item from the Session 1 Bug Ledger.
- Merge `feat/stage-6.5-polish-and-realism` → `main`, verify live EC2 deployment & PWA icons, and kick off **Stage 7 — Evaluation Hardening**!
