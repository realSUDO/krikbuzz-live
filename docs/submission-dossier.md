# Krikbuzz Live — Final Submission Dossier

**Stage:** Stage 7 — Evaluation Hardening (`feat/stage-7-evaluation-hardening`)  
**Date:** 2026-12-26  
**Source of Truth:** [`brief.md`](../brief.md) · [`specs/08-stage-7-evaluation-hardening/spec.md`](../specs/08-stage-7-evaluation-hardening/spec.md) · [`docs/deployment-runbook.md`](./deployment-runbook.md)

---

## 1. System Architecture

Single AWS EC2 instance (`t3.small`, `ap-south-1`, `30 GB gp3`, `2 GiB` swap) running Docker Compose behind Caddy automatic HTTPS:

```mermaid
flowchart LR
    Internet((Fans / HTTPS & WSS)) --> Caddy["Caddy (:80/:443)"]
    Caddy --> Web["web (Next.js 16 + Serwist PWA :3000)"]
    Caddy -->|"/api/* & /ws"| Api["api (Express 4 + ws + Simulator :3001)"]
    Api --> PG[("postgres 16 (private)")]
    Api --> VK[("valkey 8 Pub/Sub (private)")]
    Worker["worker (AI Commentary Worker)"] --> PG
    Worker --> VK
    Worker --> AI["AICredits Gateway"]
```

| Service | Container | Public Ports | Responsibility |
| :--- | :--- | :---: | :--- |
| `caddy` | `krikbuzz-caddy` | `80`, `443` | Automatic TLS, proxies `/api/*` and `/ws` → `api:3001`, rest → `web:3000` |
| `web` | `krikbuzz-web` | None | Next.js 16 App Router, Serwist PWA, dual theme (soft pastel light + slate dark) |
| `api` | `krikbuzz-api` | None | REST API, raw `/ws` hub, Better Auth bearer endpoints, single-lease T20 simulator |
| `worker` | `krikbuzz-worker` | None | Out-of-process AI commentary batching worker polling PostgreSQL, publishing via Valkey |
| `postgres` | `krikbuzz-postgres` | None | Authoritative PostgreSQL 16 database (`postgres_data` volume) |
| `valkey` | `krikbuzz-valkey` | None | Ephemeral Valkey 8 Pub/Sub fan-out (`valkey_data` volume, AOF enabled) |

---

## 2. Environment Configuration Reference (No Secrets)

Seeded locally from `.env.example` (`pnpm setup:env`); on EC2 stored strictly in `/opt/krikbuzz/.env` (`chmod 600`). See [`.env.prod.example`](../.env.prod.example):

| Group | Variables | Purpose |
| :--- | :--- | :--- |
| **Domain & Security** | `APP_DOMAIN`, `APP_URL`, `BETTER_AUTH_URL`, `CORS_ORIGIN`, `BETTER_AUTH_TRUSTED_ORIGINS` | TLS domain, Better Auth origin validation, strict production CORS |
| **Images** | `WEB_IMAGE`, `API_IMAGE` | GHCR container image refs built by GitHub Actions |
| **Simulation** | `SIMULATION_MODE` (`AUTO` default; `ALWAYS` / `MANUAL` via `/admin`) | Initial seeded mode; persisted in PostgreSQL (`simulation_controls`) |
| **Database** | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Private PostgreSQL 16 credentials (`5432` not published) |
| **Auth / Admin** | `BETTER_AUTH_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Session signing secret and idempotently seeded admin user |
| **Worker Tuning** | `WORKER_POLL_MS`, `WORKER_POLL_LIMIT`, `WORKER_MAX_ENQUEUES_PER_DELIVERY`, `WORKER_RETRY_COOLDOWN_MS` | Commentary worker polling & backoff behavior |
| **AI Gateway** | `AICREDITS_API_KEY`, `AICREDITS_BASE_URL`, `AI_DEFAULT_MODEL`, `AI_COMMENTARY_MODEL`, `AI_ASK_MODEL`, `AI_MODERATION_MODEL`, `AI_FALLBACK_MODEL`, `AI_FALLBACK_REASONING_STYLE`, `AI_MAX_ATTEMPTS`, `AI_REASONING_EFFORT`, `AI_REASONING_PARAM_STYLE`, `AI_COMMENTARY_BATCH_SIZE`, `AI_COMMENTARY_MAX_WAIT_MS`, `AI_TIMEOUT_*_MS` | OpenAI-compatible AICredits gateway, model routing, timeouts, batching |

---

## 3. Database Schema, Migrations & Backup/Restore

Drizzle migrations under `apps/api/drizzle/` (applied via `dist/apps/api/src/db/migrate.js`):

| Migration | Change |
| :--- | :--- |
| `0000_abandoned_prodigy.sql` | Initial `matches`, `innings`, `deliveries`, `simulation_controls` |
| `0001_stage3_players_and_delivery_fks.sql` | `players` table, FK references (`ON DELETE RESTRICT`), CHECK constraints |
| `0002_stage4_auth_predictions_chat.sql` | Better Auth tables (`users`, `sessions`, `accounts`, `verifications`), `predictions` (unique `(match_id, innings, over, user_id)`), `chat_messages` |
| `0003_stage5_ai_commentary_and_jobs.sql` | `ai_commentary` (unique `delivery_id`), `ai_jobs` telemetry table |
| `0004_stage6_auto_idle_stop.sql` | Configurable `AUTO` idle-stop timeout column |
| `0005_stage6_5_match_metadata.sql` | Nullable `series`, `venue`, `toss_summary` columns on `matches` |

**Queue & Retention Policy (`rotateMatchQueue`):**
- `id = 'demo'` always holds the active match (`queue-1` and `queue-2` are real `scheduled` PostgreSQL rows seeded idempotently by `seed.ts`).
- Completed matches archive atomically into `hist-<timestamp>` using bulk `INSERT ... SELECT` SQL (fixed in Stage 7 Session 4 to use `substr(col, n::int)` instead of regex `substring(col FROM $n)`).
- `chat_messages` and `ai_commentary` are pruned beyond the **2 most recent** `hist-*` matches; `hist-*` matches are dropped beyond the **5 most recent** (deleting `deliveries` first for `ON DELETE RESTRICT` safety). `ai_jobs` is never deleted.

**Verified Backup & Restore Proof (`S7-C`):**
- Daily cron script: [`scripts/backup-prod-db.sh`](../scripts/backup-prod-db.sh) (`pg_dump | gzip`, 7-day retention).
- Verified live inside `krikbuzz-postgres` (`postgres-integrity.test.ts`): `pg_dump` + `psql -v ON_ERROR_STOP=1` restored **44,639 bytes** into a fresh empty DB with **exact row counts matching across all 10 tables** (`matches`, `innings`, `players`, `deliveries`, `users`, `predictions`, `chat_messages`, `ai_commentary`, `ai_jobs`, `simulation_controls`) in **38,024 ms**.

---

## 4. Stage 7 Verification Evidence (Measured Results)

| Suite | What Was Verified | Measured Output |
| :--- | :--- | :--- |
| **API Contracts (`S7-A`)** | All `brief.md` §12 endpoints: health, signup/login/me/logout, role tampering ignored, revoked bearer `401`, malformed JSON `400`, `?since=` replay, strict numeric prediction validation, lock/duplicate `409`, PII-free leaderboard, chat `400`/`401`/`422`/`429`/`500`, Ask `400`/`401`/`200`/refusal, simulate `401`/`403`/`400`/`200` | **6/6 tests passed** (`api-contracts.test.ts`) |
| **50-Client WS Load (`S7-B`)** | 50 concurrent fans + 1 admin (`activeViewers === 50`), 20 live balls, 15 mid-stream disconnects reconnecting with `since=8` **concurrently** during a 15ms replay window | **Live Valkey 8:** `samples=720`, **`p50=19.50ms`**, **`p95=34.67ms`**, **`p99=35.25ms`**, **`max=35.78ms`** (0 gaps, 0 dupes, `< 1000ms` budget) |
| **Real Postgres Integrity (`S7-C`)** | Clean `0000`–`0005` migrations, idempotent seed (66 players / 6 innings / 3 matches), rollback, unique `(match_id, seq)` (`23505`), 5-way `acquireLease` race (`1` winner) + stale reclaim, 10-way concurrent prediction race (`1×201`, `9×409`), 6-round `rotateMatchQueue` retention, `pg_dump`+`psql` restore | **7/7 tests passed** (`pnpm test:hardening` against PostgreSQL 16) — caught & fixed `substring(... FROM $2)` regex-`NULL` bug |
| **AI Hardening (`S7-D`)** | Duplicate commentary prevention (`1` call across queued + persisted dupes), non-blocking broadcast during 5s AI hang, failure retry & telemetry tracking, live AICredits smoke probe | **3/3 tests passed**; 2 live balls delivered in **`501.5–511.0ms`** during 5s AI hang; live `meta/muse-ember-1.1` smoke probe **PASS** (`1808ms`, `$0.00003897`) |
| **PWA & Security (`S7-E`)** | SW `NetworkOnly` deny-list (non-GET, `Authorization`, `/api/*`, `/ws`, `/serwist/*`), private Postgres/Valkey ports, prod CORS, 0 tracked secrets, offline metadata caching fix (`series`, `venue`, `tossSummary`) | **5/5 tests passed** (`pwa-and-security.test.ts`) |
| **T20 Simulator Realism** | 1,000-match / 2,000-innings deterministic Monte-Carlo evaluation (`Stage 6.5`) | Mean 1st-inn **`172.6`**, median **`174`**, `0` legality violations (free hits, 4-over cap, consecutive overs) |

---

## 5. Technical Walkthrough Answers (`brief.md` §14)

### Q1: How does a reconnecting fan receive missed deliveries?
1. The client tracks its highest processed integer `seq` per match (also cached in `localStorage` under `krikbuzz_match_cache_v1:<matchId>` capped at 120 balls with zero PII/auth fields).
2. On reconnect, the client opens `/ws?matchId=<id>&since=<lastSeq>`.
3. Inside [`RealtimeHub.handleConnection`](../apps/api/src/realtime/ws-server.ts), the server **subscribes to the Valkey Pub/Sub channel first** (buffering incoming live events while replaying), then queries PostgreSQL (`WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`).
4. It sends every missed delivery in order, tracks `lastSentSeq`, then drains buffered balls sorted ascending skipping any `seq <= lastSentSeq`, and switches to live streaming.
5. **Measured proof:** `realtime-50-clients.test.ts` over live Valkey 8 disconnected 15 of 50 clients mid-stream, injected a 15ms replay query delay while publishing 6 live balls concurrently, and replayed all missed + live deliveries with **0 gaps and 0 duplicates** (`p99=35.25ms`, `max=35.78ms`).

### Q2: How does the application prevent AI from inventing match statistics?
1. **Commentary:** Receives **only** the structured, committed delivery record from PostgreSQL; generated once per delivery (`UNIQUE(delivery_id)`) in an out-of-process worker (`CommentaryWorker`) so slow/failing AI never delays live ball broadcasts (`501.5–511.0ms` for 2 balls during a 5s AI hang).
2. **Ask the Match:** `PostgresAiRepository.getBoundedMatchContext()` builds a **bounded** fact snapshot directly from PostgreSQL (innings totals, top batters/bowlers, last 12 balls — never unconstrained history), paired with strict Zod schema output and explicit refusal instructions (`refused: true`).
3. **Chat Moderation:** Runs strictly **before** persistence and broadcast; abusive messages return HTTP `422` (0 DB rows, 0 WS frames), and provider outages fail closed with HTTP `503`.
4. **Live smoke proof:** `pnpm eval:ai -- --smoke --models=meta/muse-ember-1.1` passed (`1808ms`, `$0.00003897`).

### Q3: What becomes the first bottleneck when the system reaches 100,000 fans?
1. **Single-node WebSocket fan-out** on one `api` container (open socket file descriptors, TLS termination memory, outbound JSON serialization/bandwidth per ball — at 100k fans, a 1 KB ball frame is ~100 MB egress per delivery!).
2. **Secondary bottleneck:** PostgreSQL read amplification during simultaneous **reconnect storms** (`GET /api/matches/:id/balls?since=` and `/ws` replay queries).
3. **Mitigation path:** Because Valkey Pub/Sub already decouples event publishing from socket fan-out, horizontally scale stateless `api`/WS nodes behind a load balancer, serve public snapshots/recent balls via CDN/edge cache with short TTL, add client reconnect jitter/exponential backoff, and tune PostgreSQL read replicas / connection pooling.

---

## 6. Live Production Verification & Shutdown Checklist

Run against the deployed HTTPS domain (read-only, zero writes/AI spend):
```bash
node scripts/eval-smoke.mjs --base-url https://<APP_DOMAIN>
```

**Operating Mode for Evaluation (`UQ-7-02`):**
- Default is **`AUTO`** (starts on first non-admin viewer, stops after idle timeout to protect AI credits).
- Toggle to **`ALWAYS`** in `https://<APP_DOMAIN>/admin` before evaluation if continuous playback with zero viewers is desired.

**Cost-Saving & Teardown:** See [`docs/deployment-runbook.md`](./deployment-runbook.md#cost-saving--shutdown-checklist) (Stop EC2 to pause compute, or Terminate + Release Elastic IP + remove unused EBS volume after evaluation).
