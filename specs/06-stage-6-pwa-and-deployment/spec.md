# Stage 6 — PWA & Production Deployment Specification

**Status:** Implemented & Deployed Live (v1.1)  
**Date:** 2026-12-26  
**Phase:** Stage 6 — PWA and Deployment  
**Scope:** Installable PWA foundation, offline scorecard caching and recovery rules, production container topology (including the `worker` container decision), AWS EC2 infrastructure, CI/CD, and HTTPS routing.  
**Related:** [Constitution](../00-constitution.md) · [Requirements](../01-product/requirements.md) · [User Flows](../01-product/user-flows.md) · [Testing & Deployment](../03-architecture/testing-and-deployment.md) · [Simulation Lifecycle](../03-architecture/simulation-lifecycle.md) · [AI Strategy](../03-architecture/ai-strategy.md)

> This document defines **what** Stage 6 must deliver and which architectural decisions apply. Step-by-step execution (broken into beginner-friendly mini-steps for first-time PWA & AWS EC2 setup) lives in [`plan.md`](./plan.md).

---

## 1. Objective

Turn Krikbuzz Live into:
1. An **installable Progressive Web App (PWA)** that keeps its app shell and last-known **public** match scorecard readable offline, clearly marks connectivity state (`Live` / `Reconnecting` / `Offline` / `Stale`), pauses mutating actions offline, and seamlessly replays missed deliveries on reconnect (`FR-40`–`FR-43`).
2. A **publicly accessible, HTTPS-secured production deployment** on a single AWS EC2 `t3a.medium` (`ap-south-1`, `30 GB gp3`) running Docker Compose behind Caddy, with automated CI/CD builds pushed to GHCR, private database/Valkey networking, persistent storage, backups, and deployment migrations (`NFR-12`, Constitution **P13**).

---

## 2. Verified Current-State Findings (Codebase & Next.js 16 Docs)

Before designing Stage 6, the following facts were verified directly in the repository:

| Finding | Evidence | Impact on Stage 6 |
| :--- | :--- | :--- |
| **Next.js 16.5.3 + Turbopack** | `apps/web/package.json`, `apps/web/next.config.ts` (`@tailwindcss/turbopack`, `cacheComponents: true`, `partialPrefetching: true`) | Cannot drop in webpack-only `@serwist/next` without forcing `--webpack`. Must pick `@serwist/turbopack` (native Turbopack + `esbuild` route handler) or intentionally build with `--webpack`. |
| **Next.js `experimental.useOffline` is NOT full offline PWA caching** | `apps/web/node_modules/next/dist/docs/app/guides/offline-support.md` | `useOffline` only pauses/retries soft navigations, prefetches, and Server Actions. It does **not** serve full page reloads offline or intercept custom `fetch()` calls. A service worker (Serwist) + client snapshot cache are still required. |
| **Visual theme differs from early constitution text** | `apps/web/app/globals.css`, `apps/web/app/layout.tsx` (`#F8F9FF` background, `#00437E` cerulean navy accent, `colorScheme: "light"`) | Manifest `background_color`, `theme_color`, and PWA icons should match the **actual implemented Cricbuzz Pastel light theme** (`#F8F9FF` / `#00437E`), not stale dark colors. |
| **No standalone worker entrypoint yet** | `apps/api/src/index.ts`, `apps/api/src/ai/commentary-worker.ts` | Stage 5 runs `CommentaryWorker` **in-process** inside `api` via an in-memory queue (`queues` Map). Restarting `api` drops queued (not yet started) batches. Must decide whether to extract a separate `worker` container now or keep it in-process for v1. |
| **Offline mock fallback risk** | `apps/web/lib/use-live-match.ts` | On initial load, if `fetchMatchDetail` fails, `source` stays `"mock"` and renders `MOCK_DATASET`. In Stage 6, offline users with a cached real snapshot **must** see that real cached snapshot with `Offline`/`Stale` status — never silent mock data. |
| **Mutating UI already checks `offline`** | `prediction-panel.tsx`, `fan-chat.tsx`, `ask-match-panel.tsx` | All three panels already disable inputs when `connectionState === "offline"`. Must also verify `admin-dashboard.tsx` disables start/stop offline. |
| **Client API/WS URL defaults** | `apps/web/lib/live-match-client.ts` | Falls back to `http://localhost:3001` / `ws://localhost:3001/ws` unless `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL` are set at build time. In production behind Caddy, same-origin relative URLs avoid baking domain names into the image. |
| **API build output & migrations** | `apps/api/package.json` (`node dist/apps/api/src/index.js`), `apps/api/tsconfig.json` (`rootDir: "../.."`) | `api` compiles both `apps/api/src` and `packages/shared/src` into `dist/`. Production Docker image must preserve that path and copy `apps/api/drizzle/` for runtime migrations. |

---

## 3. Core Decisions

### 3.1 Worker Container Decision (`DEC-06-01` — Confirmed)

`specs/00-constitution.md` (`P13`) and `specs/03-architecture/testing-and-deployment.md` list 6 containers: `web`, `api`, `worker`, `postgres`, `valkey`, `caddy`. Currently, `CommentaryWorker` runs in-process inside `api`.

| Option | Description | Pros | Cons |
| :--- | :--- | :--- | :--- |
| **Option A (Recommended): Separate `worker` container using the same `apps/api` Docker image** | Add a tiny `apps/api/src/worker.ts` entrypoint that runs commentary generation by polling/claiming persisted deliveries missing `ai_commentary` rows (or Valkey trigger + periodic PG catch-up) and publishes `{ type: 'commentary', seq, line }` to Valkey. `api` only persists/broadcasts deliveries and runs the simulator. | - Matches Constitution **P13** & `testing-and-deployment.md` verbatim.<br>- True crash/restart durability (zero lost commentary batches if `api` restarts).<br>- Isolates AI memory/latency from WebSocket hub (**P5**).<br>- Zero extra image build in CI (reuses `api` image with `command: ["node", "dist/apps/api/src/worker.js"]`). | - Small refactor in `apps/api` (~100 lines) + single-worker lease or `FOR UPDATE SKIP LOCKED` query.<br>- Slightly more RAM (~60–100 MB extra Node process on `t3a.medium`, which has 4 GB RAM). |
| **Option B: Keep `CommentaryWorker` in-process inside `api` (5 containers)** | Omit the `worker` container for initial launch and run 5 containers (`web`, `api`, `postgres`, `valkey`, `caddy`). | - Zero Stage 5 code changes.<br>- Simplest possible Compose file. | - Contradicts **P13** & `testing-and-deployment.md` (requires an explicit constitution note).<br>- Queued commentary batches sitting in RAM are lost if `api` restarts.<br>- Evaluator/walkthrough sees 5 containers instead of 6. |

**Decision:** **Option A (Confirmed 2026-12-26)** — reuse the exact same `apps/api` Docker image for the `worker` service with a dedicated `worker.js` entrypoint that pulls uncommented deliveries from PostgreSQL (authoritative, **P1**) and publishes `{ type: 'commentary' }` over Valkey (**P2**).

### 3.2 Next.js 16 + Serwist Strategy (`DEC-06-02` — Confirmed)

| Option | Description | Pros | Cons |
| :--- | :--- | :--- | :--- |
| **Option A (Recommended): `@serwist/turbopack` + `app/manifest.ts`** | Keep Next.js 16's native **Turbopack** bundler (`@tailwindcss/turbopack` stays untouched) and compile the service worker via `esbuild` through a Next.js Route Handler (`app/serwist/[path]/route.ts`). | - Officially referenced by Next.js 16 docs (`next-turbo-basic`).<br>- Keeps Turbopack fast builds & Tailwind v4 `@tailwindcss/turbopack` working cleanly.<br>- Explicit precaching & runtime caching rules in `app/sw.ts`. | - Slightly newer package than `@serwist/next`; requires verifying exact install/build behavior with `next@16.5.3` + `cacheComponents: true` in Mini-Step 1. |
| **Option B: `@serwist/next` with `next build --webpack`** | Use the classic webpack plugin and change the production build script to `next build --webpack`. | - Very mature, widely documented plugin. | - Drops Turbopack for production builds.<br>- Must verify `@tailwindcss/turbopack` / Tailwind v4 works under webpack (currently `next.config.ts` only configures `@tailwindcss/turbopack`). |

**Decision:** **Option A (`@serwist/turbopack`, Confirmed 2026-12-26)**, with **Option B** only as a fallback if `@serwist/turbopack` hits an upstream incompatibility with `next@16.5.3` + `cacheComponents: true`.

### 3.3 Client-Side Last-Known Scorecard Store (`DEC-06-03` — Confirmed)

| Store | Fit for Krikbuzz | Decision |
| :--- | :--- | :--- |
| **`localStorage`** | A public `MatchDetailResponse` snapshot + bounded recent balls (e.g., last 120 balls) + `lastSeq` + `savedAt` is typically ~20–60 KB per match. Synchronous read means instant hydration on offline reload without loading flicker or extra libraries. Matches existing `krikbuzz_auth_token` convention. | **Use `localStorage` for Stage 6** (`krikbuzz_match_cache_v1:<matchId>`), capped at recent 120 balls, wrapped in `try/catch` for quota/private-mode safety. |
| **`IndexedDB`** | Better for megabytes of multi-match archives, binary blobs, or complex indexes. | **Defer** unless future requirements demand full offline archives across many matches. |

---

## 4. Offline Caching & Security Rules (Non-Negotiable Matrix)

Every route and HTTP request follows an explicit caching rule. **Default deny for authenticated, mutating, and realtime traffic.**

### 4.1 Service Worker Caching Matrix

| Resource / Route Pattern | Strategy | Notes |
| :--- | :--- | :--- |
| `/_next/static/*` (JS, CSS, hashed chunks, fonts) | **CacheFirst** (immutable) | Content-hashed filenames; safe to cache long-term. |
| `/icons/*`, `/favicon.ico`, `/manifest.webmanifest` | **StaleWhileRevalidate** | Brand icons & manifest load instantly offline and refresh quietly. |
| Navigation HTML (`GET /`, `GET /admin` shell) | **NetworkFirst** (short timeout, fallback to cached shell) | Online users always get fresh SSR HTML; offline reloads render the cached app shell instead of a browser dino/error page. **Never cache user-specific data inside HTML.** |
| `/sw.js` (or `/serwist/*`) | **Never cached by browser or SW** | Served with `Cache-Control: no-cache, no-store, must-revalidate` so SW updates propagate promptly. |
| `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/balls*`, `GET /api/matches/:id/leaderboard`, `GET /api/matches/:id/chat*` | **NetworkOnly** (SW does **not** cache API JSON) | Live match freshness + recovery rely on explicit client snapshot cache (`localStorage`) + `since=<seq>` replay, **not** stale SW HTTP responses that can mislead reconnect logic. |
| `GET/POST /api/auth/*` (`signup`, `login`, `logout`, `me`) | **NetworkOnly** (strictly uncached) | Prevents leaking tokens or user profiles into shared/offline caches (`FR-41`). |
| `GET /api/admin/*` & `POST /api/matches/:id/simulate` | **NetworkOnly** (strictly uncached) | Admin telemetry & controls must never be cached. |
| `GET/POST /api/matches/:id/predictions*` | **NetworkOnly** (strictly uncached) | User-attributed predictions & mutations must never be cached. |
| `POST /api/matches/:id/chat`, `POST /api/matches/:id/ask` | **NetworkOnly** (strictly uncached) | Mutating / per-request AI endpoints. |
| Any non-`GET` request (`POST`, `PUT`, `PATCH`, `DELETE`) | **NetworkOnly** (bypass SW) | Never queue or silently replay mutations offline (`FR-43`). |
| Any request with an `Authorization` header | **NetworkOnly** (defense-in-depth) | Guarantees zero authenticated responses are ever written to Cache Storage. |
| `GET /api/health` | **NetworkOnly** | Must always reflect real PostgreSQL/Valkey health. |
| `/ws` (WebSocket upgrade) | **Bypass SW** | Realtime protocol handled directly by browser WebSocket + client reconnect loop. |

### 4.2 Public Snapshot Cache Rules (`localStorage`)
- **Key:** `krikbuzz_match_cache_v1:<matchId>` (versioned so schema changes safely invalidate old blobs).
- **Allowed fields ONLY:** `version`, `matchId`, `savedAt` (ISO timestamp), `lastSeq` (integer), `detail` (`MatchDetailResponse` — public match/innings/players/openPredictionWindow), and `balls` (bounded tail, e.g., latest 120 `BallDetail` entries).
- **Forbidden fields:** Auth tokens, emails, user IDs, personal predictions, admin telemetry, raw error payloads.
- **When written:** After every successful REST snapshot fetch and throttled after live WebSocket ball/commentary updates (e.g., max once every 1–2 s or on `visibilitychange` / `offline` event).
- **When read:** On initial mount when offline **or** when initial REST snapshot fails due to network error (prevents falling back to `MOCK_DATASET` when real data was previously viewed).
- **Stale vs Offline semantics:**
  - `Offline`: `navigator.onLine === false` OR network unreachable. Show `Offline` banner with `seq #<lastSeq>` and timestamp; disable Predict, Chat, Ask, and Admin simulate buttons.
  - `Stale`: Online/connected state, but no new frame/sync beyond threshold while a match is `live` (or manual preview). Show `Stale` banner with reconnect CTA.
  - `Reconnecting`: WebSocket dropped while `navigator.onLine === true`. Attempt exponential backoff + REST catch-up + `/ws?matchId=<id>&since=<lastSeq>`.

### 4.3 Security Headers (`next.config.ts`)
Per Next.js 16 PWA docs (`progressive-web-apps.md` §8):
- Global (`/(.*)`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.
- Service worker route: `Content-Type: application/javascript; charset=utf-8`, `Cache-Control: no-cache, no-store, must-revalidate`, strict `Content-Security-Policy: default-src 'self'; script-src 'self'`.

---

## 5. Production Deployment Architecture

Matches `specs/03-architecture/testing-and-deployment.md` and Constitution **P13**:

| Component | Production Configuration |
| :--- | :--- |
| Cloud / Region | AWS EC2, `ap-south-1` (Mumbai) |
| Instance | `t3.small` (2 vCPU, 2 GiB RAM + 2 GiB swap — AWS Free Plan eligible) |
| Disk | `30 GB gp3` EBS (encrypted) |
| Public Ports (Security Group) | `:80` (HTTP → redirect to HTTPS / ACME challenge), `:443` (HTTPS + WSS), `:22` (SSH restricted to operator IP only) |
| Private Services (Docker network only — **no host `ports:`**) | `postgres:16-alpine` (named volume), `valkey/valkey:8-alpine` (named volume, AOF) |
| App Containers | `web` (Next.js `:3000`), `api` (Express + `ws` `:3001`), `worker` (Commentary worker — Option A, no exposed ports) |
| Reverse Proxy / TLS | `caddy:2-alpine` (automatic Let's Encrypt HTTPS; routes `/api/*` and `/ws` → `api:3001`, everything else → `web:3000`) |
| Container Registry | GitHub Container Registry (`ghcr.io/<owner>/krikbuzz-web`, `ghcr.io/<owner>/krikbuzz-api`) |
| Image Builds | **GitHub Actions CI only** (never build Docker images on the `t3a.medium` VM) |
| Environments | Dev stays `docker-compose.yml` + `SIMULATION_MODE=MANUAL`. Prod uses `docker-compose.prod.yml` + strong secrets + initial seed `SIMULATION_MODE=AUTO` (persisted in PostgreSQL and changeable anytime from `/admin` between `MANUAL`, `AUTO`, and `ALWAYS`). |

### Request Routing (`Caddyfile`)
- `/api/*` → reverse proxy to `api:3001`
- `/ws` → reverse proxy to `api:3001` (Caddy automatically upgrades WebSockets)
- Everything else (`/*`) → reverse proxy to `web:3000` (unbuffered streaming preserved)

### Database Backup & Migration Discipline
- **Migrations:** Run explicitly during deploy as a one-shot step **before** restarting `api` and `worker` (e.g., `docker compose -f docker-compose.prod.yml run --rm api node dist/apps/api/src/db/migrate.js`). Never run destructive `db:push` in production.
- **Backups:** Daily `pg_dump` cron script on EC2 writing gzipped dumps to a dedicated backup folder (e.g., `/opt/krikbuzz/backups/`), retaining last 7 days, plus one tested restore command documented in Stage 7.
- **Credentials:** Strong random `POSTGRES_PASSWORD`, `BETTER_AUTH_SECRET`, `ADMIN_PASSWORD`, and `AICREDITS_API_KEY` stored only in `/opt/krikbuzz/.env` (`chmod 600`) on EC2 and GitHub Actions Secrets — never committed to git.

---

## 6. Functional & Non-Functional Requirements

### Functional Requirements

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **S6-FR-01** | Valid Web App Manifest & Icons | `app/manifest.ts` serves valid JSON (`name`, `short_name`, `start_url: "/"`, `display: "standalone"`, `background_color: "#F8F9FF"`, `theme_color: "#00437E"`, `192×192`, `512×512`, maskable icon, Apple touch icon). |
| **S6-FR-02** | Service Worker & Offline App Shell | Production build registers SW cleanly over HTTPS (and `localhost`); reloading `/` offline renders the app shell with zero browser error page. |
| **S6-FR-03** | Public Last-Known Scorecard Cache | Going offline after viewing live `demo` match keeps the real last-known scoreboard, recent overs, and recent balls visible with `Offline` badge and `seq #<lastSeq>` timestamp (never silent mock fallback). |
| **S6-FR-04** | Safe Cache Isolation | DevTools Cache Storage and `localStorage` match cache contain **zero** auth tokens, user emails, private predictions, admin responses, or `POST` results. |
| **S6-FR-05** | Offline Write Guard & Reconnect Replay | Predict, Chat, Ask, and Admin simulate controls are disabled offline. Coming back online reconnects to `/ws?matchId=demo&since=<lastSeq>`, replays missed balls in ascending `seq` order with zero gaps/duplicates, and returns badge to `Live`. |
| **S6-FR-06** | Production Docker Stack | `docker-compose.prod.yml` runs `web`, `api`, `worker` (per `DEC-06-01`), `postgres`, `valkey`, `caddy` with health checks, `restart: unless-stopped`, persistent volumes, and private DB/Valkey networks. |
| **S6-FR-07** | Database Migrations & Backups | Clean production DB receives all Drizzle migrations (`0000`–`0003`) + idempotent seed (`demo` match + admin user). Daily backup script runs and produces a restorable dump. |
| **S6-FR-08** | Automated CI/CD Pipeline | GitHub Actions runs lint, test, builds `web` + `api` Docker images, pushes to GHCR, deploys to EC2 via SSH, runs migrations, restarts services, and verifies `https://<domain>/api/health` returns `{ status: 'ok', database: 'connected', valkey: 'connected' }`. |
| **S6-FR-09** | Public HTTPS & WSS | Public domain serves valid TLS certificate via Caddy; HTTPS REST endpoints, WSS `/ws`, and PWA installability all pass in a real browser. |

### Non-Functional Requirements

| ID | Requirement | Verification |
| :--- | :--- | :--- |
| **S6-NFR-01** | No public DB/Valkey exposure | Security group allows only `:22` (my IP), `:80`, `:443`; `docker-compose.prod.yml` binds no host ports for `postgres` or `valkey`. |
| **S6-NFR-02** | Cost safety | AWS budget alert configured (e.g., `$10` / `$20` monthly threshold); shutdown checklist documented so instance can be stopped/terminated cleanly after evaluation. |
| **S6-NFR-03** | Zero secrets in images or git | `.env`, SSH keys, and `AICREDITS_API_KEY` never baked into Docker layers or committed. |
| **S6-NFR-04** | CORS & Origin Tightening | Production API restricts `CORS_ORIGIN` and Better Auth `trustedOrigins` to the public HTTPS domain (never wildcard `*` in prod). |
| **S6-NFR-05** | Same-Origin Flexibility | `web` calls `/api/*` and `/ws` relative to current HTTPS origin when deployed behind Caddy (no hardcoded `localhost:3001` in prod bundle). |

---

## 7. Confirmed Decisions & Remaining Deployment Input

1. **Worker container (`DEC-06-01`):** **Confirmed — Option A** (separate `worker.ts` reusing the `apps/api` Docker image, 6 containers total matching `P13`).
2. **EC2 instance size:** **Confirmed (updated for AWS Free Plan) — `t3.small`** (2 vCPU, 2 GiB RAM + 2 GiB swap file, `ap-south-1` Mumbai, `30 GB gp3`), with AWS Budgets alert and Stop-when-idle guidance to stretch the `$100` yearly AWS credit.
3. **Production `SIMULATION_MODE`:** **Confirmed — `AUTO` default** on initial seed; **`/admin` remains enabled in production** (protected by seeded admin credentials) so the operator can switch/save `MANUAL` / `AUTO` / `ALWAYS` in PostgreSQL anytime without SSH or redeploying.
4. **Serwist bundler choice (`DEC-06-02`):** **Confirmed — Option A (`@serwist/turbopack`)** first, falling back to `@serwist/next` (`--webpack`) only if incompatible with `next@16.5.3` + `cacheComponents`.
5. **Domain name:** Operator owns a custom domain — exact hostname will be configured in Mini-Step 8 (DNS `A` record → EC2 Elastic IP + Caddy auto-HTTPS).

---

## 8. Post-Deploy Enhancements (v1.1 — 2026-12-26)

1. **Completed-match lifecycle fix & demo continuity (`6c37b62`):**
   - `SimulationManager` releases its PostgreSQL lease when `commitNextDelivery()` returns `null` or when `start()` is invoked on a completed match (prevents falsely displaying `isRunning: true`).
   - Added admin-only `action: "reset"` on `POST /api/matches/:id/simulate` (clears match deliveries/commentary and predictions while preserving `ai_jobs` cumulative spend telemetry) plus a **Reset Match** button in `/admin`.
   - Added `DEMO_AUTO_RESET_MS=60000` in `docker-compose.prod.yml` so completed matches auto-reset and start a fresh T20 match after 60 seconds in `ALWAYS` / active-`AUTO` mode (`MANUAL` mode never auto-resets).
   - `requiredRunRate` returns `null` when `match.status === "completed"`.
   - Frontend `activeScore` filters deliveries strictly to `currentInnings`, and `useLiveMatch` resets local balls/offline cache cleanly when `lastSeq` drops back to `0`.
2. **Admin viewer exclusion, configurable idle timeout & `/admin` redesign (`f1cb71c`):**
   - `RealtimeHub` verifies optional bearer tokens sent via `Sec-WebSocket-Protocol: krikbuzz-auth, <token>` (never leaked in URL query logs). Verified `admin` sessions still receive live updates but are excluded from `activeViewers`, `AUTO` auto-start, and idle keep-alive.
   - Added `simulation_controls.auto_idle_stop_ms` (`CHECK IN (60000, 300000, 600000, 1200000)`, default `1200000` = 20 min) via migration `0004_stage6_auto_idle_stop.sql`, exposed as a persisted dropdown (`1 min`, `5 min`, `10 min`, `20 min`) in `/admin`.
   - Rebuilt `/admin` with a cleaner layout: live match snapshot strip, 5 KPI cards, side-by-side Simulation Controls + Timing & Idle Timeout cards, 2×4 AI Usage & Expenditure grid (with cache hit `%`), and compact PostgreSQL lease diagnostics.
