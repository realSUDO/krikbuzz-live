# Stage 7 — Evaluation Hardening Plan (Sessions)

**Status:** Complete (Sessions 1–7 Done) — Ready for Merge & Live Smoke  
**Date:** 2026-12-26  
**Spec Reference:** [`spec.md`](./spec.md)  
**Branch:** `feat/stage-7-evaluation-hardening`

> Structured into **focused, verifiable mini-sessions**. Each session ends with passing tests/artifacts and a clean commit before moving on. Real-infrastructure tests (`Postgres`, `Valkey`, `50-client WS`, backup/restore, `pnpm eval:ai`) run explicitly via opt-in commands so default `pnpm test` stays fast everywhere.

---

## Session Roadmap

| Session | Focus | Key Deliverable | Exit Checkpoint |
| :---: | :--- | :--- | :--- |
| **1** | **Spec, Plan & Gap Matrix** | `specs/08-stage-7-evaluation-hardening/{spec,plan}.md` on `feat/stage-7-evaluation-hardening` | ✅ **Done** — Approved roadmap & `UQ-7-01..04` |
| **2** | **API Contract Suite & Bug Fixes** (`7.1`, `7.2`) | `tests/stage-7-evaluation-hardening/api-contracts.test.ts` | ✅ **Done** — Every `brief.md` §12 endpoint verified verbatim + JSON parse, strict numeric prediction validation, and `/chat` DB-error `500` fixes (114/114 tests) |
| **3** | **50-Client Realtime Load & Replay** (`7.3`) | `tests/stage-7-evaluation-hardening/realtime-50-clients.test.ts` | ✅ **Done** — 50 fans + 1 admin (`activeViewers === 50`), 15 mid-stream reconnects during live window with 0 gaps / 0 dupes; in-memory bus measured `p50=9.59ms`, `p95=27.33ms`, `p99=31.13ms`, `max=32.23ms` (budget `<1000ms`); Valkey mode wired for `pnpm test:hardening` |
| **4** | **Real Postgres Concurrency, Migrations & Recovery** (`7.4`, `7.7`) | `tests/stage-7-evaluation-hardening/postgres-integrity.test.ts` + `pnpm test:hardening` | ✅ **Done** — 15/15 real Postgres 16 + Valkey 8 hardening tests green; caught & fixed critical `rotateMatchQueue` `substring(... FROM $2)` regex-NULL bug (`substr(col, n::int)`); Valkey 50-client WS `p50=19.50ms p99=35.25ms max=35.78ms`; `pg_dump`+`psql` restore (44,639 B) verified across all 10 tables in `38,024ms` |
| **5** | **AI Hardening & Live Eval Pass** (`7.5`) | `tests/stage-7-evaluation-hardening/ai-hardening.test.ts` + `eval:ai` report | ✅ **Done** — Dedupe (`1` call across dupes), 2 live balls delivered in `511.0ms` during `5000ms` AI hang, failure retry/telemetry verified; live `eval:ai --smoke` on `meta/muse-ember-1.1` passed (`1808ms`, `$0.00003897`) |
| **6** | **PWA Caching & Security Hygiene Audit** (`7.6`) | `tests/stage-7-evaluation-hardening/pwa-and-security.test.ts` | ✅ **Done** — SW `NetworkOnly` deny-list verified, private DB/Valkey ports verified, prod CORS verified, 0 tracked secrets; fixed Stage 6.5 regression preserving `series`/`venue`/`tossSummary` in `offline-match-cache.ts` |
| **7** | **Live EC2 Smoke, Submission Dossier & Merge** (`7.8`) | `scripts/eval-smoke.mjs` + `docs/submission-dossier.md` + updated `phase-task-list.md` | ✅ **Done** — Smoke script, dossier with measured answers to all 3 walkthrough Qs, updated task list, full `lint`/`build`/`test` green |

---

## Session Details

### Session 1 — Spec, Plan & Gap Matrix *(Current)*
- Branch `feat/stage-7-evaluation-hardening` from `main` (`f55c91d`).
- Audit existing 23 test files (108 tests) and implemented API routes against `brief.md` §12 & §14.
- Lock `specs/08-stage-7-evaluation-hardening/spec.md` and `plan.md`.
- Confirm `UQ-7-01..04` with the user before writing Session 2 code.

### Session 2 — Exhaustive API Contract Suite (`S7-A`)
- Create `tests/stage-7-evaluation-hardening/api-contracts.test.ts` testing every mandatory route verbatim:
  - `GET /api/health`
  - `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
  - `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/balls?since=<seq>`
  - `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard`
  - `POST /api/matches/:id/chat`, `POST /api/matches/:id/ask`, `POST /api/matches/:id/simulate`
- Check malformed JSON, invalid bearer tokens, expired/revoked tokens, invalid `since`, invalid `intervalMs`, role tampering (`role: "admin"` ignored on signup), and email redaction on leaderboard.
- Fix any contract mismatches discovered immediately and re-run `pnpm test`.

### Session 3 — 50-Client Realtime Load & Reconnect Replay (`S7-B`)
- Build `tests/stage-7-evaluation-hardening/realtime-50-clients.test.ts` (uses real HTTP server + raw `ws`; optional Valkey mode when `VALKEY_URL` / `RUN_PG_HARDENING_TESTS=1` is set).
- Connect 50 simultaneous clients, push 20 deliveries, record **p50 / p95 / p99 / max** delivery latency (target `< 1000 ms`).
- Disconnect 15 clients mid-stream, commit 6+ deliveries, reconnect with `?matchId=demo&since=<lastSeq>`, verify **exact ordered replay before live frames**, **0 gaps**, **0 duplicates**.
- Verify `Sec-WebSocket-Protocol: krikbuzz-auth, <token>` admin exclusion from `activeViewers` under load.

### Session 4 — Real PostgreSQL Concurrency, Migrations & Recovery (`S7-C`)
- Add root script `"test:hardening": "RUN_PG_HARDENING_TESTS=1 vitest run tests/stage-7-evaluation-hardening"` in `package.json`.
- Create `tests/stage-7-evaluation-hardening/postgres-integrity.test.ts` (skips cleanly with explicit message when `RUN_PG_HARDENING_TESTS !== '1'` so unit CI stays fast):
  1. Empty test DB → run migrations `0000`–`0005` → verify tables, indexes, FKs, check constraints.
  2. Run `seedDemoMatch()` twice → assert idempotent rows (`demo`, `queue-1`, `queue-2`, 22 players each, admin user).
  3. Forced error mid-transaction → assert rollback leaves zero partial state.
  4. Duplicate `(match_id, seq)` insert → rejected by unique index.
  5. 10 concurrent `submitPrediction` calls (same user/over) → exactly `1` inserted, `9` conflicts (`409`).
  6. 5 concurrent simulator `start()` calls → exactly `1` active lease owner; stale lease reclaim verified.
  7. `rotateMatchQueue` real-DB run → `hist-*` archived, retention pruning (`>2` chat/commentary, `>5` matches) passes `ON DELETE RESTRICT`, `demo` & `ai_jobs` untouched.
  8. Backup/restore drill: `pg_dump | gzip` → restore into fresh DB → compare exact row counts.
- Run locally via Docker Compose Postgres & Valkey; record exact timings & output.

### Session 5 — AI Hardening & Live Eval Pass (`S7-D`)
- Create `tests/stage-7-evaluation-hardening/ai-hardening.test.ts`:
  - Slow/hanging AI provider (5 s delay) does **not** delay live WS delivery (`< 1 s`).
  - Duplicate commentary delivery processing writes exactly 1 row (`UNIQUE(delivery_id)`).
  - Ask grounding & refusal checks on unsupported/future/external questions.
  - Chat moderation `422` writes 0 `chat_messages` rows and emits 0 WS frames; outage returns `503`.
  - Admin telemetry endpoint accurately sums tokens, jobs, and estimated USD cost.
- Run `pnpm eval:ai` (live AICredits gateway) and log exact pass rate, latency, and cost.

### Session 6 — PWA Caching & Security Hygiene Audit (`S7-E`)
- Create `tests/stage-7-evaluation-hardening/pwa-and-security.test.ts`:
  - Verify `apps/web/app/sw.ts` (and Serwist config) excludes `/api/auth/*`, `/api/admin/*`, `/api/*/me`, and non-GET requests from caching.
  - Verify `offline-match-cache.ts` stores zero private/auth/lease fields.
  - Verify `docker-compose.prod.yml` publishes only Caddy (`80`/`443`) — no public `5432` or `6379`.
  - Verify production CORS rejects arbitrary origins.
  - Verify zero tracked secrets (`.env`, private keys, tokens).
- Run manual mobile/desktop browser PWA checklist (install, offline load, cached scorecard, reconnect catch-up) and record results.

### Session 7 — Live EC2 Smoke Test, Submission Dossier & Merge (`S7-F`)
- Add `scripts/eval-smoke.mjs` (read-only by default against `https://<APP_DOMAIN>`, verifies REST + manifest + SW + `/ws` replay + `401` gates).
- Author `docs/submission-dossier.md` (live link, architecture Mermaid diagram, env reference, migrations & retention, backup/restore proof, real numbers answering the 3 walkthrough questions from `brief.md` §14, teardown checklist).
- Check off verified items in `phase-task-list.md` §7.1–§7.8.
- Run `pnpm lint && pnpm build && pnpm test` (plus `pnpm test:hardening` where Postgres/Valkey are available).
- Run `node scripts/eval-smoke.mjs --base-url https://<APP_DOMAIN>` against EC2.
- Merge `feat/stage-7-evaluation-hardening` → `main`, push, and verify final live deployment!

---

## Out of Scope for Stage 7 (Keep Focused)

- New product features, UI redesigns, or simulator rule changes (already completed in Stage 6.5).
- Timed wall-clock match schedules (`deferred` past Stage 7 in Stage 6.5).
- RDS / ElastiCache / Kubernetes / ALB / NAT Gateway (`DEC-13` keeps single EC2).
- Bonus **G1** (2-instance WS Valkey demo) and **G2** (AI innings summary) — evaluate separately **after** Stage 7 closes cleanly.
