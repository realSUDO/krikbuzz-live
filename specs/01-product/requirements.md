# Krikbuzz Live — Product Requirements

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md)  
**Related:** [Constitution](../00-constitution.md) · [Product Brief](./product-brief.md) · [User Flows](./user-flows.md) · [Cricket Domain](../02-domain/cricket-domain.md)

This document defines unique, testable Functional (`FR-*`) and Non-Functional (`NFR-*`) requirements aligned to mandatory evaluator features `M1–M7` and `brief.md`.

---

## 1. Functional Requirements

### 1.1 Match Discovery & Live Scoreboard (`M2`)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-01** | Users can list available matches via `GET /api/matches` and open a match centre (including the `demo` match). | `M2`, `brief.md` §12 | - `GET /api/matches` returns persisted matches with teams, format, and status.<br>- Selecting a match opens its match centre.<br>- Empty state renders cleanly when no matches exist. |
| **FR-02** | The scoreboard displays teams, match status, current innings, total runs, wickets, overs (legal balls only), run rate, current batters, and current bowler from authoritative PostgreSQL state. | `M2`, `DEC-01` | - Overs increment only on legal deliveries (wides and no-balls never increment legal ball count).<br>- Scoreboard matches values derived from persisted deliveries.<br>- Run rate = `totalRuns / (legalBalls / 6)` (0.00 when `legalBalls === 0`). |
| **FR-03** | Scoreboard updates happen only after a delivery commits to PostgreSQL. | `M2`, `DEC-03` | - A simulated DB write failure emits zero scoreboard updates.<br>- Committed deliveries match a fresh REST read. |
| **FR-04** | The UI displays live connection state (`Live`, `Reconnecting`, `Offline`, `Stale`). | `M7`, `DEC-11` | - Network loss transitions badge off `Live`.<br>- Recovery + catch-up transitions badge back to `Live`.<br>- Cached offline view explicitly displays `Offline`/`Stale`. |

### 1.2 Ball-by-Ball Feed & Realtime (`M2`, `M3`)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-05** | Every persisted delivery receives a strictly increasing integer `seq` per match and appears in deterministic order. | `M2`, `DEC-06` | - Reloading returns deliveries in exact `seq` order.<br>- Zero duplicate `seq` entries appear in feed. |
| **FR-06** | `GET /api/matches/:id/balls?since=<seq>` returns every delivery with `seq > since` in ascending `seq` order. | `M2`, `brief.md` §12 | - `since=0` returns all deliveries from `seq = 1`.<br>- `since=k` returns only deliveries with `seq > k` sorted ascending.<br>- Missing/non-numeric `since` defaults to `0` (or returns `400` if invalid negative). |
| **FR-07** | Realtime WebSocket endpoint `/ws?matchId=<id>&since=<seq>` pushes JSON `{ "type": "ball", "seq": <int>, ... }` frames via Valkey Pub/Sub fan-out. | `M3`, `DEC-02`, `DEC-16` | - Every connected fan receives every committed ball within 1 second (tested at 50 concurrent clients).<br>- Merging by `seq` is idempotent. |
| **FR-08** | Reconnecting clients with `since=<seq>` receive all missed persisted deliveries from PostgreSQL in order **before** subsequent live deliveries. | `M3`, `DEC-06` | - Disconnect while N balls commit, reconnect with `since=lastSeq`: client receives all N missed balls strictly in order with no gaps and no duplicates, followed by live balls. |

### 1.3 AI Commentary (`M6`)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-09** | Every delivery receives one line of AI-generated commentary based **only** on delivery data. | `M6`, `DEC-11` | - Commentary prompt contains structured delivery data only (no invented external facts).<br>- Generated line is persisted against its delivery row. |
| **FR-10** | Commentary generation runs asynchronously in background workers using initial batches of **3 deliveries** (flushing on batch size or max wait). | `M6`, `DEC-05`, `DEC-11` | - Delivery persists and broadcasts immediately without waiting for AI.<br>- Slow/failing AI provider never delays the simulator tick or WebSocket delivery broadcast. |
| **FR-11** | Completed commentary is never regenerated when users refresh or reload the feed. | `M6`, `DEC-11` | - Reloading a match reads persisted commentary from PostgreSQL and triggers zero new AI calls. |
| **FR-12** | While commentary is pending or if AI fails, the UI displays the factual delivery outcome cleanly with a non-blocking pending/unavailable indicator. | `M6`, `DEC-05`, `DEC-11` | - Score/outcome renders immediately.<br>- When commentary arrives asynchronously, it updates the matching delivery row in place without duplicating it. |

### 1.4 Predictions (`M4`)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-13** | Fans can predict total runs in an upcoming over using buckets `0-5`, `6-10`, `11+` via `POST /api/matches/:id/predictions` (`{ innings, over, bucket }`). | `M4`, `DEC-09` | - Valid buckets (`0-5`, `6-10`, `11+`) are accepted for open future overs.<br>- Invalid bucket values return HTTP `400`. |
| **FR-14** | Only authenticated users can submit predictions. | `M1`, `M4`, `DEC-08` | - Unauthenticated request returns HTTP `401` and persists nothing. |
| **FR-15** | Predictions are locked server-side as soon as the target over starts (its first delivery is committed or match/innings has moved past it). | `M4`, `DEC-09` | - Submitting for a started/completed over returns HTTP `409` (or `400`) even with stale UI. |
| **FR-16** | Each fan may submit at most **one prediction per over per innings** per match. | `M4`, `DEC-09` | - Enforced by PostgreSQL unique constraint `(match_id, innings, over, user_id)`.<br>- Concurrent duplicate requests result in exactly one persisted row and `409 Conflict` for the duplicate. |
| **FR-17** | When an over completes (6 legal balls or innings ends), all predictions for that over are scored automatically: **10 pts** exact bucket, **3 pts** adjacent bucket, **0 pts** otherwise. | `M4`, `DEC-09`, `ASM-03` | - Actual over total includes runs off bat + all extras in that over.<br>- Exact match awards 10; `0-5 ↔ 6-10` and `6-10 ↔ 11+` award 3; `0-5` vs `11+` awards 0.<br>- Settlement is idempotent (re-running never double-awards points). |

### 1.5 Leaderboard (`M4`)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-18** | `GET /api/matches/:id/leaderboard` returns ranked fan standings for the match. | `M4`, `brief.md` §12 | - Publicly readable (anonymous OK).<br>- Exposes rank, display name (no email/PII), total points, exact hits, predictions count.<br>- Renders empty state when no scored predictions exist. |
| **FR-19** | Leaderboard updates deterministically as predictions are scored after each over. | `M4`, `DEC-01` | - Totals match sum of settled prediction points in PostgreSQL.<br>- Tie-break ordering is deterministic (`UQ-03`: default `total_points DESC, exact_hits DESC, earliest_scored_at ASC`). |
| **FR-20** | Authenticated users can see their own standing cleanly. | `M4` | - Signed-in user sees their current points/rank even if outside the top displayed slice. |

### 1.6 Fan Chat (`M5`)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-21** | Fans can post match-scoped messages via `POST /api/matches/:id/chat` (`{ text }`) and receive live chat updates for that match. | `M5`, `brief.md` §12 | - Messages in Match A never appear in Match B.<br>- Anonymous users cannot post (`401`); read behavior per `ASM-06`. |
| **FR-22** | Fan chat enforces a rate limit of **5 messages per 10 seconds** per user. | `M5`, `DEC-10` | - The 6th message within a 10-second window returns HTTP `429` without persisting or broadcasting. |
| **FR-23** | Every chat message undergoes **AI moderation before persistence or broadcast**. | `M5`, `DEC-10` | - Abusive/violating messages return HTTP `422`, are **not** persisted in PostgreSQL, and are **not** broadcast to clients. |
| **FR-24** | Chat input is validated server-side and rendered as safe plain text. | `M5`, `DEC-10` | - Empty/whitespace or oversized messages return HTTP `400`.<br>- HTML/script payloads render strictly as inert text. |
| **FR-25** | Rejected or failed chat sends never falsely appear as delivered. | `M5`, `M7` | - Sender receives clear feedback (`422` moderated, `429` rate limited, network error). |

### 1.7 Ask the Match (`M6`)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-26** | `POST /api/matches/:id/ask` accepts `{ question }` and returns `{ "answer": "..." }`. | `M6`, `brief.md` §12 | - Empty/invalid questions return HTTP `400` before calling AI.<br>- Auth rule per `ASM-02` / `UQ-02`. |
| **FR-27** | Answers are grounded strictly in a **bounded fact context retrieved from PostgreSQL** (never full match history). | `M6`, `DEC-09` | - Context contains targeted stats/recent overs/batting/bowling summary for the question.<br>- Full ball-by-ball history is never dumped into the prompt. |
| **FR-28** | The system must not invent statistics and must refuse unsupported or out-of-scope questions. | `M6`, `DEC-09` | - Questions about unknown players, future outcomes, or unrelated topics return an explicit refusal/insufficient-data response.<br>- Numeric claims match PostgreSQL state. |
| **FR-29** | Ask the Match executes independently of the live delivery pipeline and exposes loading, answered, and error states. | `M6`, `DEC-05` | - Slow/failing Ask requests never delay WebSocket deliveries or simulation ticks. |

### 1.8 Authentication & Roles (`M1`)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-30** | `POST /api/auth/signup` accepts `{ email, password, name }` and returns `{ token, user }`. | `M1`, `brief.md` §12 | - Creates user with `fan` role only (never trusts client-supplied role).<br>- Duplicate email returns `409`; invalid input returns `400`. |
| **FR-31** | `POST /api/auth/login` accepts `{ email, password }` and returns `{ token, user }`. | `M1`, `brief.md` §12 | - Valid credentials return bearer token + sanitized user object (no password hash).<br>- Invalid credentials return `401` with generic message. |
| **FR-32** | Protected endpoints accept `Authorization: Bearer <token>` backed by Better Auth. | `M1`, `DEC-08` | - Missing, malformed, or expired tokens return HTTP `401`. |
| **FR-33** | Server enforces `fan` and `admin` roles on every role-restricted endpoint independently of UI. | `M1`, `DEC-08` | - `fan` calling admin endpoints receives HTTP `403`. |
| **FR-34** | Passwords, signing secrets, and AI provider keys remain strictly server-side. | `M1`, `DEC-10` | - Zero secrets in client bundles, logs, API responses, or git. |

### 1.9 Admin Simulation Controls & Monitoring

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-35** | `POST /api/matches/:id/simulate` is admin-only and controls simulation start/stop and mode (`AUTO`, `ALWAYS`, `MANUAL`). | `M1`, `DEC-12`, `brief.md` §12 | - Anonymous returns `401`; `fan` returns `403`.<br>- Valid `admin` action persists mode/state change in PostgreSQL. |
| **FR-36** | Demo match supports continuous simulation at **at least 1 delivery every 3 seconds**. | `brief.md` §4.4, §7 | - In `ALWAYS` (or active `AUTO`) mode, simulator emits ≥ 1 ball / 3 s continuously. |
| **FR-37** | Only **one active simulator per match** may run at any time via a PostgreSQL-backed lock/lease. | `DEC-04` | - Concurrent start requests allow exactly one runner; duplicate returns `409 Conflict` or idempotent status without duplicate balls. |
| **FR-38** | Simulation modes obey `brief.md` §7: `MANUAL` (dev default), `AUTO` (starts on viewers, stops after 20 min without viewers), `ALWAYS` (continuous). | `DEC-12` | - Mode persists across API restarts.<br>- In `AUTO` mode, idle timer stops simulation 20 min after last viewer disconnects. |
| **FR-39** | Admin dashboard shows simulation mode, start/stop controls, active viewer count, uptime, current `seq`, queued/completed/failed AI jobs, input/output token consumption, and estimated AI expenditure. | `brief.md` §3.6, §8.4 | - Reloading admin UI reads authoritative DB state.<br>- Token & cost totals match persisted AI job records. |

### 1.10 PWA & Offline Recovery (Bonus / Quality)

| ID | Requirement | Traceability | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-40** | App is installable via Next.js manifest + Serwist service worker with cached app shell. | `brief.md` §5, §10 | - Manifest valid; offline open loads cached shell instead of browser error. |
| **FR-41** | Client caches last-known public scoreboard and `seq` cursor per match; authenticated API responses are **not** blindly cached. | `brief.md` §10 | - Going offline displays last known scoreboard with `Offline`/`Stale` banner.<br>- Auth endpoints/responses carry `no-store`/network-only cache rules. |
| **FR-42** | Regaining connectivity triggers `/ws?matchId=<id>&since=<seq>` (or REST catch-up) to recover all missed deliveries cleanly. | `DEC-06`, `brief.md` §10 | - Offline gap closes in exact `seq` order with zero duplicates. |
| **FR-43** | Mutating actions are disabled while offline with clear explanation. | `ASM-05` | - Prediction, chat, Ask the Match, and admin controls cannot silently fail offline. |

---

## 2. Non-Functional Requirements

| ID | Category | Requirement | Verification |
| :--- | :--- | :--- | :--- |
| **NFR-01** | Data Authority | PostgreSQL is the sole durable store; Valkey restart loses no committed state. | Restart Valkey & API; verify all balls/predictions/chat intact. |
| **NFR-02** | Persist Before Broadcast | DB write failure produces zero Valkey/WS broadcasts. | Fault-injection test asserting 0 frames on DB error. |
| **NFR-03** | Concurrency | Single-simulator lease and unique prediction constraint hold under concurrency. | Concurrent start & duplicate prediction integration tests. |
| **NFR-04** | Fault Isolation | AI timeout/outage never delays delivery persistence or WS broadcast. | Mock failing/slow AI; verify ball broadcast latency unaffected. |
| **NFR-05** | Realtime Scale & Latency | Support 50+ concurrent WS clients receiving every delivery within **1 second**. | Automated 50-client WS load test measuring p95/max lag. |
| **NFR-06** | Recovery Integrity | Reconnect catch-up matches PostgreSQL `seq` sequence identically (order & set equality). | Automated disconnect/replay test. |
| **NFR-07** | Responsive Mobile UX | Core match centre works cleanly on mobile (360–430 px) and desktop without overflow. | Responsive review across viewports (`Feed \| Scorecard \| Fans \| Ask`). |
| **NFR-08** | Accessibility | Keyboard navigable controls, focus indicators, semantic labels, and status live regions. | Keyboard walkthrough & basic screen-reader checks. |
| **NFR-09** | Security & Privacy | Server-side auth/RBAC, input validation, XSS-safe rendering, no emails on public endpoints, secrets only in env. | Contract/auth tests + bundle/git check. |
| **NFR-10** | AI Cost Observability | Every AI call logs input/output tokens, status, latency, and estimated cost in PostgreSQL. | Admin metrics match `ai_jobs` aggregate query. |
| **NFR-11** | Maintainability | `pnpm lint`, `pnpm build`, unit tests, and contract tests pass; shared types in `@krikbuzz/shared`. | CI workflow green. |
| **NFR-12** | Infrastructure Discipline | Runs cleanly via Docker Compose (`web`, `api`, `worker`, `postgres`, `valkey`, `caddy`) on single EC2 `t3a.medium` with DB/Valkey unexposed publicly. | Compose config & EC2 firewall verification. |
