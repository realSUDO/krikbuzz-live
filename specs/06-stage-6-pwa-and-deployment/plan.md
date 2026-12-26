# Stage 6 — PWA & Production Deployment Plan (Mini-Steps)

**Status:** Complete & Deployed Live (v1.1) — AWS EC2 (`t3.small` + 2 GiB swap), 90/90 tests passing  
**Date:** 2026-12-26  
**Spec Reference:** [`spec.md`](./spec.md)  
**Target Workspaces:** `apps/web`, `apps/api`, `.github/workflows/`, root deployment files

> Built intentionally in **small, safe mini-steps** so this is easy to follow and verify if it's your first time setting up a **PWA** and **AWS EC2**. We complete **one mini-step**, verify it works, and only then move to the next.

---

## Roadmap Overview

| Mini-Step | Focus | Runs Where | Key Outcome |
| :---: | :--- | :--- | :--- |
| **1** | PWA Manifest, Icons & Security Headers | Local | Valid installable metadata matching Cricbuzz Pastel (`#F8F9FF` / `#00437E`) |
| **2** | Service Worker (Serwist + Next.js 16) | Local prod build | Offline app shell reload works; `/api/*` & auth never cached by SW |
| **3** | Offline Scorecard Cache & Recovery UX | Local prod build | Real last-known snapshot stays visible offline (no mock fallback), writes disabled, reconnect replays missed balls |
| **4** | Worker Entrypoint & Prod URL/CORS Prep | Local | Separate `worker` process (`DEC-06-01`), safe prod migration runner, same-origin API/WS support, tightened CORS |
| **5** | Production Dockerfiles, Compose & Caddy | Local Docker | `web`, `api`, `worker`, `postgres`, `valkey`, `caddy` all build & boot locally with health checks |
| **6** | GitHub Actions CI & GHCR Push | GitHub | Push to `main` runs lint/tests, builds images, pushes to GHCR |
| **7** | AWS EC2 Setup (Mumbai `ap-south-1`) | AWS Console + SSH | Budget alert, `t3a.medium` + `30 GB gp3`, Elastic IP, locked Security Group, Docker installed |
| **8** | Domain, DNS, Deploy & Auto-HTTPS | EC2 + DNS + GitHub | Live `https://<domain>`, migrations + seed applied, WSS + PWA install verified, SSH auto-deploy working |
| **9** | Backup Script & Cost/Shutdown Checklist | EC2 + Docs | Daily `pg_dump` cron verified, easy stop/cleanup notes ready |

---

## Mini-Step 1 — PWA Manifest, Icons & Security Headers

**What you'll learn:** What makes a website "installable" as an app (a manifest JSON + proper icons + HTTPS headers).

**Tasks:**
1. Create clean app icons matching the **Cricbuzz Pastel** palette (`#00437E` cerulean navy mark on `#F8F9FF` / `#00437E` background) in `apps/web/public/icons/`:
   - `icon-192.png` (`192×192`, `purpose: any`)
   - `icon-512.png` (`512×512`, `purpose: any`)
   - `icon-maskable-512.png` (`512×512`, `purpose: maskable` with safe-zone padding)
   - `apple-touch-icon.png` (`180×180`)
2. Add `apps/web/app/manifest.ts` using Next.js 16 `MetadataRoute.Manifest`:
   - `name: "Krikbuzz Live"`
   - `short_name: "Krikbuzz"`
   - `start_url: "/"`
   - `display: "standalone"`
   - `background_color: "#F8F9FF"`
   - `theme_color: "#00437E"`
   - `icons` referencing the PNGs above
3. Update `apps/web/app/layout.tsx` `metadata` (add `appleWebApp` hints & icons) and align `viewport.themeColor` with manifest (`#00437E` or `#F8F9FF` — match chosen header bar feel).
4. Add global security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) and service worker route headers (`Cache-Control: no-cache, no-store, must-revalidate`) in `apps/web/next.config.ts`.

**Checkpoint:**
- `pnpm --filter @krikbuzz/web build && pnpm --filter @krikbuzz/web start`
- Open `http://localhost:3000/manifest.webmanifest` → valid JSON with all icon URLs returning `200`.
- Chrome DevTools → **Application → Manifest** shows zero errors/warnings.

---

## Mini-Step 2 — Service Worker (Serwist for Next.js 16)

**What you'll learn:** How a service worker sits between your browser and the network to serve the app shell offline without accidentally caching private API data.

**Tasks:**
1. Install **`@serwist/turbopack`**, **`serwist`**, and **`esbuild`** in `apps/web` (fallback to `@serwist/next` + `--webpack` only if upstream conflict with `next@16.5.3` / `cacheComponents: true`).
2. Create `apps/web/app/sw.ts` implementing the exact caching matrix from [`spec.md` §4.1](./spec.md#41-service-worker-caching-matrix):
   - Precache built app shell assets + offline fallback route if needed.
   - `CacheFirst` for `/_next/static/*`.
   - `StaleWhileRevalidate` for `/icons/*`, `/favicon.ico`, `/manifest.webmanifest`.
   - `NetworkFirst` for navigation HTML (`GET`, `request.mode === "navigate"`).
   - **Strict `NetworkOnly` bypass** for:
     - Any non-`GET` request
     - Any request with an `Authorization` header
     - `/api/*` (including `/api/auth/*`, `/api/admin/*`, `/api/matches/*`, `/api/health`)
     - `/ws`
     - `/sw.js` / `/serwist/*`
3. Add `apps/web/app/serwist/[path]/route.ts` (for `@serwist/turbopack`) and wire `withSerwist` in `apps/web/next.config.ts`.
4. Create a tiny client component `apps/web/components/pwa/sw-register.tsx` mounted in `layout.tsx` that registers the service worker cleanly in production (skipping dev mode to avoid stale dev caches) and listens for updates gracefully.
5. Note on `apps/web/next.config.ts`: Check whether `output: "standalone"` works smoothly alongside `@serwist/turbopack` (keep note for Mini-Step 5).

**Checkpoint:**
- Production build passes (`pnpm --filter @krikbuzz/web build`).
- DevTools → **Application → Service Workers** shows worker `activated and is running`.
- Load `/`, toggle DevTools → **Network → Offline**, hit **Refresh** → app shell loads (no browser dinosaur/offline error!).
- Verify DevTools → **Application → Cache Storage** contains zero `/api/*` entries.

---

## Mini-Step 3 — Offline Scorecard Cache & Recovery UX

**What you'll learn:** Why caching raw API responses in a service worker is risky for live sports/auth apps, and how a small client snapshot store + `since=<seq>` replay gives you rock-solid offline recovery.

**Tasks:**
1. Create `apps/web/lib/offline-match-cache.ts`:
   - Key: `krikbuzz_match_cache_v1:<matchId>`
   - Stores **only public fields**: `version`, `matchId`, `savedAt`, `lastSeq`, `detail` (`MatchDetailResponse`), and `balls` (last 120 `BallDetail` entries).
   - Validates shape before returning (ignores corrupt/outdated blobs).
   - Wraps `localStorage` in `try/catch` so private browsing / quota limits never crash the app.
2. Update `apps/web/lib/use-live-match.ts`:
   - On successful snapshot load, save snapshot to `offline-match-cache.ts`.
   - On live ball / commentary updates, throttled save (e.g., every 1.5 s) + immediate save on `offline` / `visibilitychange`.
   - If initial load fails (network error / offline) **and** a cached real snapshot exists, hydrate from cache (`source: "api"`, `connectionState: "offline"` if `!navigator.onLine`, else `"reconnecting"`/`"stale"`), **never** falling back to `MOCK_DATASET`!
   - When connectivity returns (`online` event or reconnect button), fetch snapshot + open `/ws?matchId=<id>&since=<lastSeq>` → replay missed balls strictly in order → dedupe by `seq` → persist updated cache → badge switches back to `Live`.
3. Update `apps/web/components/admin/admin-dashboard.tsx` (small check): disable simulation start/stop buttons when offline with clear notice (Prediction, Chat, and Ask already disable offline).
4. Add unit tests in `tests/stage-6-pwa-and-deployment/offline-cache.test.ts` covering:
   - Schema validation & corruption handling
   - Ball cap (keeps latest 120 sorted by `seq`)
   - No auth/PII fields persisted
   - Merging replayed balls without gaps or duplicates

**Checkpoint:**
- Load live `demo` match (API running locally, simulate a few balls).
- Turn Network **Offline** in DevTools → refresh page → real scoreboard + last balls appear with `Offline` banner (`seq #N`); Predict / Chat / Ask / Admin controls are disabled.
- Simulate 3 more balls on the server while browser is offline.
- Turn Network **Online** → badge transitions `Reconnecting` → `Live`, and all 3 missed balls appear strictly in order with zero duplicates.
- Verify `localStorage["krikbuzz_match_cache_v1:demo"]` contains zero emails, tokens, or private user fields.

---

## Mini-Step 4 — Worker Container Entrypoint & Prod Config Prep

**What you'll learn:** How to separate background AI work from your live web/WebSocket server, and how to make a frontend Docker image work on any domain without rebuilding.

**Tasks:**
1. **Worker container (Option A per `DEC-06-01`):**
   - Add `apps/api/src/worker.ts` (minimal entrypoint: connects to PostgreSQL + Valkey + AICredits gateway, runs commentary worker loop that claims deliveries missing `ai_commentary` rows in batches of 3 / 5 s max wait, persists `ai_commentary` + `ai_jobs`, publishes `{ type: 'commentary', matchId, seq, line }` to Valkey).
   - Add an opt-in env flag `RUN_IN_PROCESS_WORKER` (default `true` in local `pnpm dev`, `false` in production `docker-compose.prod.yml` where the dedicated `worker` container runs) so local dev stays effortless while prod cleanly isolates the worker!
   - Add graceful `SIGTERM`/`SIGINT` shutdown to `worker.ts`.
   - Note: Skip `worker.ts` extraction if user selects Option B during review.
2. **Migration entrypoint:**
   - Add `apps/api/src/db/migrate.ts` using `drizzle-orm/node-postgres/migrator` pointing at the bundled `drizzle/` folder, so production runs `node dist/apps/api/src/db/migrate.js` without needing `tsx` or `drizzle-kit` in the runtime image.
3. **Same-origin API & WS URLs (`apps/web/lib/live-match-client.ts`):**
   - Add safe production fallback: in the browser, when `NEXT_PUBLIC_API_URL` is empty/`relative`, derive API base from `window.location.origin` and WS URL from `wss://<host>/ws` (or `ws://` for http). Keep `http://localhost:3001` fallback for local dev.
4. **CORS & Auth origin hardening (`apps/api/src/server.ts`, `apps/api/src/auth/index.ts`):**
   - Support comma-separated `CORS_ORIGIN` (disallow accidental `*` in production).
   - Ensure Better Auth `baseURL` / `trustedOrigins` read from env (`BETTER_AUTH_URL` / `APP_URL`).
5. **Graceful API `/api/health` readiness:** Keep returning `{ status: 'ok', database, valkey }` (evaluator contract) and ensure HTTP status stays compatible.

**Checkpoint:**
- `pnpm --filter @krikbuzz/api build` emits `dist/apps/api/src/index.js`, `dist/apps/api/src/worker.js`, and `dist/apps/api/src/db/migrate.js`.
- Run `api` (with `RUN_IN_PROCESS_WORKER=false`) + `worker` separately locally → simulate a ball → WS delivers ball immediately, `worker` picks it up, writes `ai_commentary`, publishes commentary event, UI updates in place!
- Run `pnpm test` across Stages 1–5 + new Stage 6 tests to verify zero regressions.

---

## Mini-Step 5 — Production Dockerfiles, Compose & Caddy

**What you'll learn:** How multi-stage Dockerfiles keep production images small and fast, and how Docker Compose + Caddy wire all 6 containers together safely on one machine.

**Tasks:**
1. Create `.dockerignore` at repo root (exclude `node_modules`, `.next`, `dist`, `.env`, `.git`, `tests`, `specs`).
2. Create `apps/api/Dockerfile` (multi-stage `node:22-alpine` + `pnpm`):
   - **Builder stage:** copy workspace lockfile + `package.json`s + `packages/shared` + `apps/api`, run `pnpm install --frozen-lockfile`, run `pnpm --filter @krikbuzz/api build`.
   - **Runtime stage:** minimal production deps + compiled `dist/` + `apps/api/drizzle/` (needed by `migrate.js`). Run as non-root `node` user.
   - Reused by both `api` and `worker` services (different `command`)!
3. Create `apps/web/Dockerfile` (multi-stage `node:22-alpine` + `pnpm`):
   - **Builder stage:** copy workspace lockfile + `package.json`s + `packages/shared` + `apps/web`, install, run `pnpm --filter @krikbuzz/web build` (accept optional build args for `NEXT_PUBLIC_*`).
   - **Runtime stage:** slim Next.js runtime running as non-root user on port `3000`.
4. Create `Caddyfile`:
   ```caddyfile
   {$APP_DOMAIN} {
       encode zstd gzip

       @api path /api/* /ws
       handle @api {
           reverse_proxy api:3001
       }

       handle {
           reverse_proxy web:3000
       }
   }
   ```
5. Create `docker-compose.prod.yml`:
   - Services: `caddy`, `web`, `api`, `worker`, `postgres`, `valkey`.
   - **Only `caddy` publishes ports** (`80:80`, `443:443`). Zero `ports:` on `postgres`, `valkey`, `api`, `worker`, `web`!
   - Named volumes: `postgres_data`, `valkey_data`, `caddy_data`, `caddy_config`.
   - `restart: unless-stopped` on every service.
   - Health checks on `postgres`, `valkey`, `api` (`/api/health`), `web`.
   - `depends_on` with `condition: service_healthy`.
   - Resource-conscious logging rotation (`json-file` with `max-size: "10m"`, `max-file: "3"`) so the `30 GB` disk never fills up!
6. Create `.env.prod.example` documenting every production env var (no real secrets!).

**Checkpoint:**
- `docker compose -f docker-compose.prod.yml config` validates cleanly.
- Build both Docker images locally (`docker build -f apps/api/Dockerfile .` and `docker build -f apps/web/Dockerfile .`) and confirm they start cleanly with local test Caddy (or `http://localhost`).
- Confirm `docker compose -f docker-compose.prod.yml ps` shows `postgres` and `valkey` have **no published host ports**.

---

## Mini-Step 6 — GitHub Actions CI & GHCR

**What you'll learn:** How GitHub builds your Docker images in the cloud (so your small EC2 VM never runs out of RAM building Next.js!) and stores them privately/publicly on GitHub Container Registry (`ghcr.io`).

**Tasks:**
1. Create `.github/workflows/ci-deploy.yml`:
   - Trigger on `push` to `main` (and `pull_request` for lint/test only, no deploy).
   - **Job 1 (`verify`):** `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm test` (unit/contract tests that don't require external keys).
   - **Job 2 (`build-and-push`, `main` only):** Build & push `ghcr.io/<owner>/krikbuzz-web:latest` + `:<sha>` and `ghcr.io/<owner>/krikbuzz-api:latest` + `:<sha>` using `docker/build-push-action` with GHA layer cache.
   - **Job 3 (`deploy`, `main` only, gated behind SSH secret check):** SSH into EC2, copy `docker-compose.prod.yml` & `Caddyfile`, pull latest images, run `migrate.js`, `docker compose up -d`, wait and curl `https://<domain>/api/health`.
2. Document required GitHub Actions secrets clearly:
   - `EC2_HOST` (Elastic IP)
   - `EC2_USER` (`ubuntu`)
   - `EC2_SSH_KEY` (private deploy key)
   - `APP_DOMAIN`
   - `GHCR_READ_TOKEN` (only if GHCR packages stay private)

**Checkpoint:**
- Push branch / `main` → GitHub Actions `verify` + `build-and-push` go green.
- Both container images appear under GitHub → **Packages**.

---

## Mini-Step 7 — First-Time AWS EC2 Setup (`ap-south-1` Mumbai)

**What you'll learn:** How to safely launch a small cloud server without getting a surprise bill or leaving your database open to the internet.

**Guided checklist (we'll walk through this one click at a time when we reach it!):**
1. **Billing safety first:** Set an **AWS Budgets** alert (e.g., `$10` warning, `$20` max monthly email alert).
2. **Switch region** to **Asia Pacific (Mumbai) `ap-south-1`**.
3. **Launch EC2 instance:**
   - OS: **Ubuntu Server 24.04 LTS**
   - Type: **`t3a.medium`** (2 vCPU, 4 GB RAM)
   - Storage: **`30 GB gp3`**
   - Key pair: create new `.pem` key (download once, `chmod 400`)
   - Security Group inbound rules:
     - `SSH (22)` → **My IP only** (never `0.0.0.0/0`!)
     - `HTTP (80)` → `0.0.0.0/0`
     - `HTTPS (443)` → `0.0.0.0/0`
     - *(No 3000, 3001, 5432, or 6379!)*
4. **Allocate & attach an Elastic IP** so the server IP never changes across reboots.
5. **SSH in** and install Docker Engine + Docker Compose plugin (`apt` official repo).
6. **Create `/opt/krikbuzz/`**, copy `docker-compose.prod.yml` + `Caddyfile`, create `/opt/krikbuzz/.env` (`chmod 600`) with strong generated secrets (`openssl rand -hex 32`).
7. *(Optional safeguard)* Add a `2 GB` swap file on Ubuntu so memory spikes never OOM-kill containers.

**Checkpoint:**
- SSH works from your IP.
- `docker --version` and `docker compose version` work.
- External port scan/check confirms `5432` and `6379` are unreachable from the internet.

---

## Mini-Step 8 — Domain, DNS, First Deploy & HTTPS Verification

**What you'll learn:** How DNS connects a readable web address to your EC2 Elastic IP, and how Caddy automatically gets & renews a free HTTPS certificate (required for PWAs and `wss://`!).

**Tasks:**
1. Point DNS `A` record for `<domain>` → EC2 Elastic IP. (Wait ~1–5 min and verify with `dig` / `nslookup`.)
2. Log into GHCR on EC2 (if packages are private).
3. Pull images (`docker compose -f docker-compose.prod.yml pull`).
4. Start `postgres` + `valkey`, wait until healthy.
5. Run Drizzle migrations (`docker compose -f docker-compose.prod.yml run --rm api node dist/apps/api/src/db/migrate.js`).
6. Run seed script once (`demo` match + seeded admin account).
7. Start full stack (`docker compose -f docker-compose.prod.yml up -d`).
8. Verify:
   - `curl https://<domain>/api/health` → `{ "status": "ok", "database": "connected", "valkey": "connected" }`
   - Open `https://<domain>` on desktop & mobile phone:
     - Valid padlock / HTTPS certificate
     - Live match loads & updates over **`wss://<domain>/ws`**
     - Browser offers **Install app** / **Add to Home Screen** (PWA!)
     - Airplane mode test: cached scoreboard stays visible with `Offline` badge; turning Airplane mode off replays missed deliveries seamlessly!
9. Enable the `deploy` job in GitHub Actions so future pushes to `main` deploy automatically.

**Checkpoint:**
- Public HTTPS site is live, installable, and passes offline + reconnect test on a real phone!

---

## Mini-Step 9 — Backups & Cost / Shutdown Checklist

**Tasks:**
1. Add `scripts/backup-prod-db.sh` (daily `pg_dump | gzip` inside `postgres` container → `/opt/krikbuzz/backups/krikbuzz-YYYY-MM-DD.sql.gz`, prunes files older than 7 days) and register a daily cron entry on EC2.
2. Test one dry-run backup and confirm the gzipped SQL file is non-empty and readable.
3. Add a concise `docs/deployment-runbook.md` (or section in Stage 6) with:
   - How to inspect logs (`docker compose logs -f api worker`)
   - How to pause/resume simulation
   - How to stop or fully tear down EC2 + Elastic IP + EBS volume after evaluation (remember: unattached Elastic IPs and EBS volumes still cost money!).

---

## Locked Decisions (2026-12-26)

1. **Worker container (`DEC-06-01`):** Option A — separate `worker` container (`apps/api/src/worker.ts`) reusing the `apps/api` Docker image (6 containers total).
2. **EC2 size:** `t3a.medium` (2 vCPU, 4 GB RAM, `ap-south-1`, `30 GB gp3`), AWS budget alert first, Stop-when-idle guidance to stretch `$100` credit.
3. **Prod `/admin` & default mode:** Keep `/admin` live in production; initial seed `SIMULATION_MODE=AUTO`, switchable & persisted anytime in PostgreSQL (`MANUAL` / `AUTO` / `ALWAYS`) from `/admin`.
4. **Serwist (`DEC-06-02`):** `@serwist/turbopack` first (fallback to `@serwist/next` + `--webpack` only if needed).
5. **Domain:** Custom domain already owned — exact hostname provided in Mini-Step 8.
