# Stage 7 — Evaluation Hardening Specification

**Status:** Draft v1.0 — Ready for Session 1 Review & Execution  
**Date:** 2026-12-26  
**Phase:** Stage 7 (Final pre-submission hardening phase)  
**Branch:** `feat/stage-7-evaluation-hardening` (branched from `main` at `f55c91d`)  
**Source of Truth:** [`brief.md`](../../brief.md) §12, §14 · [`specs/00-constitution.md`](../00-constitution.md) · [`specs/03-architecture/testing-and-deployment.md`](../03-architecture/testing-and-deployment.md) · [`specs/03-architecture/api-contracts.md`](../03-architecture/api-contracts.md) · [`phase-task-list.md`](../../phase-task-list.md) §7.1–§7.8

> **Why this phase exists:** Stages 1–6.5 built the full Krikbuzz Live stack, deployed it to AWS EC2 (`docker-compose.prod.yml` + Caddy HTTPS + Serwist PWA), integrated grounded AI commentary/Ask/moderation, replaced mock data with real PostgreSQL records, tuned the T20 simulator across 1,000 matches, and shipped the dual-theme match centre. All **23 test files (108 tests)** currently pass — but **every backend test runs against in-memory fakes/mocks**. Stage 7 proves every invariant, contract, race condition, load target, migration, backup/restore, and live production URL **for real** before evaluation submission.

---

## 1. Baseline Audit & Gap Matrix (as of `main` `f55c91d`)

Mapped directly to the **100-point rubric** (`brief.md` §14) and `phase-task-list.md` §7.1–§7.8:

| Rubric Area | Pts | Already Covered in Existing Tests | Confirmed Gap to Close in Stage 7 |
| :--- | :---: | :--- | :--- |
| **Auth & Roles** (`7.1`) | **10** | `stage-4/auth-predictions-chat.test.ts` (mock repo): signup/login/logout, client role ignored, `401`/`403` admin gates | No consolidated evaluator-contract suite verifying **exact JSON shapes** (`{ token, user }`, `{ status: "ok" }`, `{ answer }`, malformed JSON/bearer tokens, expired/revoked tokens, duplicate email `409`, wrong password `401`) against real HTTP + real Postgres (`Better Auth`). |
| **Live Feed & Data Model** (`7.2`, `7.7`) | **12** | `stage-3/cricket-domain.test.ts` + `stage-6.5/realistic-simulator.test.ts` (200-inn Monte-Carlo) + `honesty-pass.test.ts` | Zero tests against **real PostgreSQL**: clean-DB migration replay (`0000`–`0005`), unique `(match_id, seq)` constraint, FK `ON DELETE RESTRICT` safety during `rotateMatchQueue`, transaction rollback leaving zero phantom rows, idempotent `seed.ts` (including `queue-1`/`queue-2`), and backup/restore round-trip (`scripts/backup-prod-db.sh`). |
| **Realtime & Reconnect** (`7.3`) | **20** | `stage-3/simulator-and-realtime.test.ts` (small client count, in-memory repo): monotonic `seq`, persist-before-broadcast, `AUTO`/`MANUAL` idle stop, `/ws` replay | **No 50-client concurrent WebSocket load test** measuring p50/p95/p99 propagation latency (`< 1000 ms` budget), mid-stream disconnect/reconnect storm with `since=<lastSeq>`, zero gaps / zero duplicates across all 50 clients, or live Valkey Pub/Sub fan-out verification. |
| **Predictions & Leaderboard** (`7.4`) | **15** | `stage-4/auth-predictions-chat.test.ts` (mock repo) + `stage-6.5/predictions-ux.test.ts` | No **real PostgreSQL concurrency tests**: 10 parallel `POST /predictions` from the same user/over (exactly one `201`, rest `409`), prediction submission racing the first ball of the target over, parallel `simA.start()` / `simB.start()` lease contention against Postgres `FOR UPDATE` / atomic UPDATE, duplicate delivery seq prevention, and settlement race check. |
| **Fan Chat** (`7.1`, `7.5`) | **10** | `stage-4` + `stage-5` (mock repo): `5/10s` rate limit (`429`), AI moderation `422`, fail-closed `503`, WS broadcast | No live/real-DB verification confirming rejected `422` messages leave **0 rows in `chat_messages`** and emit **0 WS frames**, per-user isolation of rate limiter, XSS/oversized input handling, and cross-match isolation (`demo` vs `hist-*`). |
| **AI Features** (`7.5`) | **18** | `stage-5/stage5-integration.test.ts` + `agents-contract.test.ts` (mock gateway): batch-of-3 & `maxWaitMs` flush, retry/fallback, `.limit(12)` bounded context, `ai_jobs` metrics | Live provider eval (`pnpm eval:ai`) not re-run post-Stage-6.5; need repeatable verification of duplicate commentary prevention (`UNIQUE(delivery_id)`), provider-down non-blocking broadcast latency (`< 1s` unaffected), Ask refusal on out-of-scope/future questions, and accurate token/cost telemetry on `/admin`. |
| **PWA & Offline** (`7.6`) | **+Bonus** | `stage-6/offline-cache.test.ts` (pure helpers): versioned key, 120-ball cap, PII strip, merge replay | Need explicit audit of Serwist service worker rules (`apps/web/app/sw.ts` / build output) ensuring **no `/api/auth/*`, `/api/*/me`, `/api/admin/*`, or bearer-authenticated responses** are cached, plus real-browser install / offline reload / reconnect replay verification checklist. |
| **Engineering & Docs** (`7.8`) | **15** | `stage-1`, `stage-2`, `stage-6.5` structural tests; `docs/deployment-runbook.md` | Need **final submission dossier**: verified live EC2 smoke script (`scripts/eval-smoke.mjs` or test), updated architecture diagram, env var matrix (no secrets), database & migration walkthrough, documented answers backed by **actual measured numbers** for all 3 walkthrough questions (`brief.md` §14), and final shutdown/cost checklist. |

---

## 2. Goals & Non-Negotiable Principles

1. **Zero Evaluator Contract Drift (`DEC-14`):** Every path, method, body, query param, status code, and JSON field in `brief.md` §12 is verified verbatim via automated tests.
2. **Real Infrastructure Proofs (No Fake Green Tests):** Concurrency, migration, rollback, backup/restore, and 50-client WS load tests must run against **real PostgreSQL + Valkey + compiled `api` server** (locally via Docker Compose, gated cleanly by an opt-in env flag so `pnpm test` stays fast and CI-safe without requiring external DBs when running unit tests).
3. **Zero Production Data Destruction:** Any destructive test (rollback, clean-DB migration, backup/restore, 50-client stress run, concurrent prediction race) must target a **temporary local test database** or isolated scratch match ID — never wiping the live EC2 `demo` match or `ai_jobs` telemetry.
4. **Honest Metrics Only (`P14`):** Latency percentiles (p50/p95/p99), AI eval pass rates, and backup/restore timings committed to Stage 7 docs must be **actual captured output**, never estimates.
5. **Minimal Code Churn:** Fix only real bugs/edge cases exposed by hardening tests — no speculative refactors or new product features during Stage 7.

---

## 3. Scope — Workstreams (`7.1`–`7.8`)

### 3.1 `S7-A` — Exhaustive API Contract Suite (`tests/stage-7-evaluation-hardening/api-contracts.test.ts`)
Verify **every** evaluator route from `brief.md` §12 against the Express app (`createApp`):
- `GET /api/health` → `200` with `{ status: "ok" }`
- `POST /api/auth/signup` → `201` `{ token, user }` (role strictly `'fan'`, rejects client-supplied `role: 'admin'`, `400` bad email/short password, `409` duplicate email)
- `POST /api/auth/login` → `200` `{ token, user }` (`401` wrong password / unknown user with generic message, `400` missing fields)
- `GET /api/auth/me` & `POST /api/auth/logout` → valid bearer works, missing/malformed/revoked bearer returns `401`
- `GET /api/matches` → returns real matches list (`demo` + optional `queue-*`, honest statuses & metadata)
- `GET /api/matches/:id/balls?since=<seq>` → returns ordered balls strictly `seq > since`, rejects negative/non-integer `since` (`400`), unknown match (`404`)
- `POST /api/matches/:id/predictions` → `401` unauth, `400` invalid bucket/over/innings, `201` valid, `409` duplicate, `409` locked (over started / innings break / completed)
- `GET /api/matches/:id/leaderboard` → ranked public rows, **zero email/password/token fields**
- `POST /api/matches/:id/chat` → `401` unauth, `400` empty/>240 chars, `422` abusive (not saved/broadcast), `429` 6th msg in 10s, `201` valid
- `POST /api/matches/:id/ask` → `401` unauth, `400` empty question, `200` `{ answer }` grounded/refusal, `503` on provider failure
- `POST /api/matches/:id/simulate` → `401` unauth, `403` for `fan`, `200` for `admin` (`start`/`stop`/`set_mode`), validates `intervalMs` bounds (`250..3000`)

### 3.2 `S7-B` — 50-Client Realtime Load & Reconnect Replay (`tests/stage-7-evaluation-hardening/realtime-50-clients.test.ts`)
Prove `brief.md` §14's **20-point Realtime rubric** with real raw WebSockets (`ws`) against a running HTTP/WS server + Valkey Pub/Sub:
- Connect **50 concurrent clients** to `/ws?matchId=demo&since=0`.
- Commit **15–20 deliveries** at fast simulator cadence (or deterministic ticks) with timestamped `createdAt` / monotonic `seq`.
- Assert:
  - **50/50 clients** receive **every** ball frame (`type: "ball"`, integer `seq`).
  - Measure end-to-end delivery propagation latency (server publish → client receipt): **max & p99 `< 1000 ms`**.
  - Mid-stream **disconnect 15 clients** for 5+ deliveries, then reconnect each with `?matchId=demo&since=<lastReceivedSeq>`.
  - Assert every reconnecting client receives **all missed balls strictly in ascending order before any newer live ball**, with **0 gaps and 0 duplicates**.
  - Verify `admin` bearer subprotocol (`Sec-WebSocket-Protocol: krikbuzz-auth, <token>`) still receives frames while remaining excluded from `activeViewers`.
  - Capture & log measured p50 / p95 / p99 / max latency and reconnect catch-up time for the Stage 7 report & walkthrough Q1/Q3.

### 3.3 `S7-C` — Real PostgreSQL Concurrency, Migrations & Recovery (`tests/stage-7-evaluation-hardening/postgres-integrity.test.ts`)
Gated by `RUN_PG_HARDENING_TESTS=1` (points at a disposable `TEST_DATABASE_URL`, never production):
- **Clean-DB migrations:** Run Drizzle migrations `0000`–`0005` on an empty database; verify all expected tables, indexes, check constraints, and foreign keys exist.
- **Idempotent seed:** Run `seedDemoMatch()` twice; assert `demo`, `queue-1`, `queue-2`, players (22 each), innings (2 each), `simulation_controls`, and admin user match expected counts with zero duplication.
- **Transaction rollback:** Force an error mid-`commitNextDelivery` / mid-rotation; assert `matches.last_seq`, `innings`, `deliveries`, and `ai_jobs` are completely unchanged and zero events were published.
- **Duplicate delivery prevention:** Attempt competing inserts with identical `(match_id, seq)`; verify unique constraint rejects the duplicate cleanly.
- **Concurrent predictions race:** Fire **10 simultaneous `submitPrediction`** calls for the same `(userId, matchId, innings, over)`; assert **exactly 1 succeeds (`201`/inserted)** and **9 fail with `409`/conflict**, leaving exactly 1 row in `predictions`.
- **Single-simulator lease race:** Fire **5 simultaneous `start()`** calls across distinct simulator instances (`leaseOwner`s); assert **exactly 1 acquires the lease**, others fail `409`, and stale-lease recovery works once expired.
- **Match queue archive & retention:** Run `rotateMatchQueue` against real Postgres; verify `hist-*` archived cleanly, `ON DELETE RESTRICT` handled safely when pruning >5 old histories, `chat_messages`/`ai_commentary` pruned beyond 2 histories, and `demo` + `ai_jobs` untouched.
- **Backup & restore drill:** Verify `scripts/backup-prod-db.sh` (`pg_dump | gzip`) restores cleanly into a fresh empty DB and row counts match exactly (`matches`, `innings`, `deliveries`, `users`, `predictions`, `chat_messages`, `ai_commentary`, `ai_jobs`).

### 3.4 `S7-D` — AI Reliability, Guardrails & Live Eval (`S7-D`)
- Add automated contract checks in `tests/stage-7-evaluation-hardening/ai-hardening.test.ts`:
  - Duplicate commentary prevention (same `deliveryId` inserted/processed twice → 1 `ai_commentary` row).
  - Non-blocking isolation (simulated 5-second AI hang → live ball commits and reaches WS clients in `< 1000 ms`).
  - Ask grounding check (response strictly cites persisted DB facts; refuses future/weather/external speculation).
  - Chat moderation `422` leaves **0** DB rows and **0** WS broadcasts; provider outage fails closed with `503`.
  - Token/cost accounting on `ai_jobs` matches `GET /api/admin/matches/:id/status`.
- Re-run `pnpm eval:ai` against live AICredits gateway (when key is configured in local `.env`) and record pass rate, latency, and estimated token spend in the Stage 7 verification report.

### 3.5 `S7-E` — PWA Caching Audit & Security Hygiene (`tests/stage-7-evaluation-hardening/pwa-and-security.test.ts`)
- Inspect `apps/web/app/sw.ts` (and built Serwist worker bundle / `apps/web/public` / `manifest.ts`):
  - Confirm **runtime caching never caches** `/api/auth/*`, `/api/admin/*`, `/api/*/predictions/me`, `/api/*/chat` POSTs, `/api/*/ask` POSTs, or requests containing `Authorization` headers.
  - Confirm `localStorage` offline cache (`krikbuzz_match_cache_v1:*`) strips all private/lease/user fields.
  - Confirm CORS config rejects unknown origins in production (`CORS_ORIGIN`).
  - Confirm `docker-compose.prod.yml` never publishes `postgres:5432` or `valkey:6379` to the host.
  - Confirm no secrets or `.env` files are tracked in git (`git ls-files`).
- Document manual browser/phone verification checklist for install, offline reload, cached scorecard, and recovery replay.

### 3.6 `S7-F` — Live Production Smoke Test & Final Submission Dossier
- Add a safe, **read-mostly** live smoke verification script (`scripts/eval-smoke.mjs`) taking `--base-url https://<domain>` (and optional `--signup` flag on a throwaway email) to verify:
  - `/api/health`, `/manifest.webmanifest`, `/serwist/sw.js`, `/api/matches`, `/api/matches/demo`, `/api/matches/demo/balls?since=0`, `/api/matches/demo/leaderboard`, `/ws?matchId=demo&since=0` connect & replay frame, and `401` on protected/admin routes.
- Create **`docs/submission-dossier.md`** containing:
  1. Live deployment URL & verified smoke output.
  2. Architecture diagram (`mermaid`) + component/container responsibilities.
  3. Environment configuration reference table (variable names & purposes — **zero secrets**).
  4. Database schema, migrations (`0000`–`0005`), retention policy, and verified backup/restore command.
  5. Feature walkthrough & screenshots/test-report references.
  6. **Evidence-backed answers to all 3 technical walkthrough questions** (`brief.md` §14) with real latency/concurrency/eval numbers from `S7-B`, `S7-C`, and `S7-D`.
  7. AWS cost-saving & full teardown checklist (cross-linked to `docs/deployment-runbook.md`).

---

## 4. Acceptance Criteria & Quality Gates

| ID | Criterion | Pass Condition |
| :--- | :--- | :--- |
| **S7-AC-01** | Mandatory API contract | Every endpoint in `brief.md` §12 passes automated request/response/status/auth assertions (`api-contracts.test.ts`). |
| **S7-AC-02** | 50-client realtime & replay | 50 concurrent WS clients receive every ball with p99/max latency `< 1000 ms`; 15 mid-stream disconnects replay 100% of missed balls in order with 0 gaps / 0 duplicates. |
| **S7-AC-03** | Real Postgres integrity | Clean migrations `0000`–`0005`, idempotent seed, rollback, duplicate delivery constraint, 10-way concurrent prediction race (`1×201, 9×409`), 5-way simulator lease race (`1 winner`), and queue rotation retention all pass against real PostgreSQL. |
| **S7-AC-04** | Backup & restore verified | One real `pg_dump | gzip` backup restored into a fresh empty DB with matching table row counts. |
| **S7-AC-05** | AI guardrails & non-blocking | Slow/failing AI never delays WS delivery beyond `< 1 s`; duplicate commentary prevented; Ask refuses unsupported prompts; moderation `422` writes 0 rows & emits 0 WS events. |
| **S7-AC-06** | PWA & security hygiene | Automated check proves zero caching of authenticated/admin API responses, zero private host port bindings for Postgres/Valkey, zero committed secrets. |
| **S7-AC-07** | Full workspace checks | `pnpm lint`, `pnpm build`, and `pnpm test` pass 100% with zero regressions (plus real-DB hardening suite run and logged). |
| **S7-AC-08** | Submission ready | `docs/submission-dossier.md` complete with verified live smoke output and real measured numbers for all 3 walkthrough questions. |

---

## 5. Open Decisions / Assumptions to Confirm Before Executing Session 2

1. **`UQ-7-01` — Real-DB test execution environment:** Run `postgres-integrity.test.ts` and `realtime-50-clients.test.ts` locally against Docker Compose (`postgres` + `valkey`), gated by `RUN_PG_HARDENING_TESTS=1` so default `pnpm test` (and GitHub Actions unit job) stays fast without requiring live Postgres/Valkey services. *(Recommended: Yes — add a dedicated `pnpm test:hardening` script in root `package.json`.)*
2. **`UQ-7-02` — Production `SIMULATION_MODE` during evaluation:** Keep `AUTO` (starts on first viewer, stops after idle timeout) for cost protection, or temporarily switch to `ALWAYS` right before evaluator submission? *(Document both in `docs/submission-dossier.md`.)*
3. **`UQ-7-03` — G1/G2 bonus features:** Defer **G1 (2-instance WS Valkey demo)** and **G2 (AI innings summary)** until after `S7-A..S7-F` are green? *(Recommended: Yes — lock the 100 mandatory points first; revisit bonuses only if time remains.)*
4. **`UQ-7-04` — Live EC2 smoke test scope:** Read-only by default (health, matches, balls, leaderboard, manifest, SW, WS replay, `401` checks) so evaluation smoke runs never pollute live `demo` chat/predictions/AI spend unless `--mutate` is explicitly passed with throwaway credentials.
