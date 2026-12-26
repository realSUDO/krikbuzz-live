# Krikbuzz Live — Product Brief

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md)  
**Related:** [Constitution](../00-constitution.md) · [Requirements](./requirements.md) · [User Flows](./user-flows.md) · [Cricket Domain](../02-domain/cricket-domain.md)

---

## 1. One-Page Overview

**Krikbuzz Live** is a mobile-first, real-time cricket match centre with grounded AI. Fans follow live scores, track every delivery, read AI-generated commentary, make over-by-over predictions, climb a live leaderboard, chat with other fans under AI moderation, and ask natural-language questions about the match — all while staying resilient to flaky mobile networks.

**Two primary objectives (`brief.md` §2):**
1. **Polished cricket experience** across mobile and desktop that genuinely feels like a product fans keep open throughout a match.
2. **Demonstrable reliable engineering** through persist-before-broadcast delivery, sequence-based reconnect replay, single-simulator concurrency control, isolated AI workloads, and PWA offline recovery.

Core match accuracy and realtime reliability take precedence over AI features and visual extras. AI enhances the experience and must never block live score delivery.

---

## 2. Target Users & Roles

| Role | Primary Persona | Capabilities |
| :--- | :--- | :--- |
| **Anonymous Spectator** | **Mohan** (opening the app on his phone during a commute with intermittent connectivity) | Discovers matches; views live scoreboard, ball-by-ball feed, AI commentary, recent overs, scorecard, and leaderboard read-only; receives offline cached scoreboard + reconnect replay. |
| **Authenticated Fan** (`fan`) | Signed-in Mohan | Everything above plus submitting predictions (`0-5`, `6-10`, `11+`), earning leaderboard points, posting in rate-limited & moderated fan chat, and using Ask the Match. |
| **Match Admin** (`admin`) | Operator / Evaluator | Everything above plus simulation controls (`AUTO` / `ALWAYS` / `MANUAL`, start/stop), viewing active viewers, uptime, current `seq`, AI job queues, token usage, and estimated AI expenditure. |

---

## 3. MVP Scope & Priorities

### Mandatory Scope (`M1–M7`, 100 eval points)

1. **M1 — Authentication & Roles (10 pts):** Signup, login, bearer token auth, `fan` and `admin` roles with server-side enforcement. Powered by Better Auth with evaluator-compatible `/api/auth/signup` and `/api/auth/login` endpoints.
2. **M2 — Live Feed & Data Model (12 pts):** Sequenced deliveries persisted in PostgreSQL; accurate scoreboard (runs, wickets, overs from legal balls only, run rate); current batter/bowler stats; recent overs; ball-by-ball timeline.
3. **M3 — Realtime (20 pts):** WebSocket delivery fan-out at `/ws?matchId=<id>&since=<seq>` emitting JSON `{ "type": "ball", "seq": <int>, ... }`. Supports 50+ concurrent clients, `< 1 s` delivery propagation, and ordered replay of missed deliveries before live events.
4. **M4 — Predictions & Leaderboard (15 pts):** Predict upcoming over runs (`0-5`, `6-10`, `11+`). Locked when the over starts. One prediction per fan per over. **10 points** for exact bucket, **3 points** for adjacent bucket. Live leaderboard updates after over completion.
5. **M5 — Fan Chat (10 pts):** Realtime match-scoped chat. Rate limit of **5 messages per 10 seconds**. AI moderation before persistence/broadcast; abusive messages rejected with HTTP `422`.
6. **M6 — AI Features (18 pts):**
   - **AI Commentary:** One line per delivery using delivery data only, batched initially in groups of 3 (size or max-wait flush), async/non-blocking, persisted once (never regenerated on refresh).
   - **Ask the Match:** On-demand Q&A grounded in a bounded PostgreSQL context (never full history); refuses unsupported questions; never invents statistics.
   - **AI Cost Tracking:** Input/output tokens, queued/completed/failed jobs, estimated expenditure visible in admin dashboard.
7. **M7 — Product Quality (15 pts):** Mobile-first **Dual-Theme Broadcast Editorial** UI (light daylight `#FAFBFD`/`#FFFFFF` with `#0F4C81` accent; blue-slate dark `#0F1419`/`#182028` with `#60A5FA` accent and `#34D399` live indicator; red strictly for wickets/destructive; tabular numerals), loading/empty/error states, basic keyboard and screen-reader accessibility, contract & unit tests, docs, and clean commits.

### Good-to-Have (`G1–G2`) & Bonus (`+30 pts`)

- **G1 — Multi-instance Realtime:** Scale WebSocket hub across two instances using Valkey Pub/Sub.
- **G2 — AI Innings Summary:** Generate three highlights when an innings concludes.
- **Bonus:** PWA with offline scorecard support (planned in Stage 6), push notifications for wickets, voice-based Ask the Match.

### Out of Scope (v1)

- Real-money wagering, fantasy leagues, payments, or prizes.
- Live video/audio streaming or DRM media.
- Native iOS/Android app store builds (PWA covers mobile installability).
- Multi-sport support, DMs, follower graphs, or rich media chat uploads.
- External commercial live cricket data licensing (the `demo` match is driven by the built-in simulation manager).
- Multi-region active-active failover, RDS, ElastiCache, Kubernetes, NAT Gateway, or ALB on initial launch.

---

## 4. Visual Direction Summary

**Dual-Theme Broadcast Editorial (revised from `brief.md` §9):**
- Light mode: `#FAFBFD` canvas, `#FFFFFF` surfaces, `#111827` type, `#0F4C81` deep slate-blue accent. Dark mode: unified blue-slate `#0F1419` canvas, `#182028` surfaces, `#F1F5F9` type, `#60A5FA` calm sky-blue accent, `#34D399` live indicator. Red is reserved strictly for wickets/destructive states, with tabular numerals for scores/stats.
- **Desktop:** Top nav (`Logo`, `Match`, `Leaderboard`, `Sign in`), header/scoreboard, ball-by-ball feed, commentary, recent overs & scorecard, predictions, leaderboard, fan chat, Ask the Match.
- **Mobile:** Priority order — (1) Scoreboard, (2) Recent deliveries, (3) Commentary, (4) Predictions, (5) Chat & Ask the Match. Compact tabs (`Feed | Scorecard | Fans | Ask`) with one-handed prediction submission.

---

## 5. Confirmed Decisions (`DEC-*`)

| ID | Decision | Source |
| :--- | :--- | :--- |
| **DEC-01** | PostgreSQL is the authoritative source of truth for all durable state. | `brief.md` §4.6, §6.5 |
| **DEC-02** | Valkey is the Pub/Sub distribution layer, not a database. | `brief.md` §4.3, §4.6 |
| **DEC-03** | Every delivery is persisted to PostgreSQL **before** broadcast. | `brief.md` §6.1 |
| **DEC-04** | Single active simulator per match enforced via DB-backed lock/lease. | `brief.md` §4.4, §6.3, §7 |
| **DEC-05** | AI workloads never block delivery persistence or broadcast. | `brief.md` §6.4, §8.1 |
| **DEC-06** | Sequence-based reconnect replay (`since=<seq>`) from PostgreSQL before live events. | `brief.md` §6.2, §12 M3 |
| **DEC-07** | `@krikbuzz/shared` holds shared source-only TS contracts resolved via `paths`. | `brief.md` §5, `AGENTS.md` |
| **DEC-08** | Anonymous read-only live viewing; bearer-token auth via Better Auth with compatibility endpoints; server-enforced `fan`/`admin` roles. | `brief.md` §5, §12 M1 |
| **DEC-09** | Prediction buckets `0-5`, `6-10`, `11+`; lock on over start; 1 per fan per over; 10 pts exact / 3 pts adjacent. | `brief.md` §3.2, §12 M4 |
| **DEC-10** | Fan chat rate limit 5 msgs / 10 s; AI moderation rejects abusive messages with HTTP `422` before persistence/broadcast. | `brief.md` §8.3, §12 M5 |
| **DEC-11** | AI commentary: 1 line per delivery, delivery data only, initial batch size 3, persisted once. Ask the Match: bounded PG context, strict refusal on unsupported questions. | `brief.md` §8.1–§8.2, §12 M6 |
| **DEC-12** | Simulation modes: `AUTO` (starts on viewers, stops after 20 min idle), `ALWAYS` (continuous, ≥1 ball / 3 s for demo), `MANUAL` (dev default). | `brief.md` §7 |
| **DEC-13** | Tech stack: pnpm + Turborepo, Next.js 16, Express 4, Drizzle, PostgreSQL, Better Auth, Valkey, AICredits, Serwist, Docker Compose, Caddy, GHCR, GitHub Actions, AWS EC2 (`t3a.medium`, `ap-south-1`, 30 GB gp3). | `brief.md` §5, §11 |
| **DEC-14** | Evaluator REST & `/ws` contracts are preserved verbatim. | `brief.md` §12 |
| **DEC-15** | Visual direction is **Dual-Theme Broadcast Editorial** (daylight `#FAFBFD` + `#0F4C81` accent; blue-slate dark `#0F1419`/`#182028` + `#60A5FA` accent; revised from initial green-black baseline). | `brief.md` §9 (revised) |
| **DEC-16** | Raw WebSocket (`ws`) frozen at `/ws` for evaluator compatibility (verified by spike). | Stage 1.5 spike |

---

## 6. Working Assumptions (`ASM-*`)

| ID | Assumption | Rationale / Impact |
| :--- | :--- | :--- |
| **ASM-01** | Default simulated match format is **T20 (20 overs per innings, 10 wickets)** with a seeded `demo` match ID (`demo`). | Standard cricket format supporting continuous demo play; verify exact innings restart/rollover behavior in Stage 3. |
| **ASM-02** | **Ask the Match** requires authentication (`fan`/`admin`) by default to protect AI token budget against anonymous abuse. | Matches cost-management goal (`brief.md` §8.4); revisit if evaluator tests `/api/matches/:id/ask` unauthenticated. |
| **ASM-03** | Adjacent-bucket scoring for `0-5`, `6-10`, `11+` defines `0-5 ↔ 6-10` and `6-10 ↔ 11+` as adjacent (3 pts); `0-5` vs `11+` awards 0 pts. | Natural ordered-bucket adjacency. |
| **ASM-04** | Commentary model `Mistral 5 Nano` via AICredits is provisional; exact model ID, pricing, and batch flush interval (e.g., 5 s max wait) are finalized in Stage 5. | Explicitly flagged provisional in `brief.md` §5. |
| **ASM-05** | Offline PWA mode is read-only for mutations (predictions, chat, Ask the Match, admin controls disabled while offline). | Prevents conflicting expired prediction submissions and unmoderated offline chat queues. |
| **ASM-06** | Anonymous users may read recent Fan Chat messages (read-only) while posting requires authentication. | Keeps match atmosphere lively for anonymous viewers like Mohan while gating writes. |

---

## 7. Remaining Open Questions (`UQ-*`)

| ID | Open Detail | When Resolved |
| :--- | :--- | :--- |
| **UQ-01** | Confirm exact AICredits model ID, token pricing table, and prompt-caching hit rate. | Stage 5 (AI Integration) |
| **UQ-02** | Confirm whether `POST /api/matches/:id/ask` is called with or without auth in evaluator tests. | Stage 4/5 |
| **UQ-03** | Confirm leaderboard tie-break order (proposed: `total_points DESC, exact_hits DESC, earliest_scored_at ASC`). | Stage 4 (Predictions) |
| **UQ-04** | Confirm full-snapshot fallback threshold for very large reconnect gaps (proposed: `> 240` deliveries or invalid cursor triggers snapshot reload). | Stage 3 (Live Engine) |
| **UQ-05** | Confirm whether `demo` match automatically resets or starts a fresh innings after match completion in `ALWAYS` mode. | Stage 3 (Simulator) |
| **UQ-06** | Confirm target domain name and DNS setup for Caddy HTTPS on EC2. | Stage 6 (Deployment) |
