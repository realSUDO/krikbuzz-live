# Krikbuzz Live — User Flows

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md)  
**Related:** [Constitution](../00-constitution.md) · [Product Brief](./product-brief.md) · [Requirements](./requirements.md)

This document captures the primary user journey (**Mohan**) and detailed flows (`UF-01`–`UF-07`) covering happy paths, alternate paths, and failure/offline recovery.

---

## Primary User Journey — Mohan (Commuting Cricket Fan)

**Who is Mohan?**  
Mohan follows live cricket on his Android phone during his evening commute. His mobile signal switches between 5G, flaky 4G, and brief dead zones (metro tunnel / elevator). He wants instant scores, zero missed balls, quick one-handed predictions, and fun fan banter without being forced to create an account just to check the score.

```mermaid
flowchart TD
    A["1. Mohan opens Krikbuzz Live (anonymous)"] --> B["2. Views live scoreboard, recent overs & ball-by-ball feed"]
    B --> C["3. Enters tunnel — signal drops (Offline/Stale banner)"]
    C --> D["4. Inspects cached last-known scorecard & recent deliveries"]
    D --> E["5. Signal returns — WS reconnects with since=lastSeq"]
    E --> F["6. Missed balls replay in exact order before live feed resumes"]
    F --> G["7. Signs in (or signs up) to join the fun"]
    G --> H["8. Predicts next over bucket (0-5 / 6-10 / 11+) one-handed"]
    H --> I["9. Posts in Fan Chat (rate limit + AI moderation)"]
    I --> J["10. Asks the Match: 'Who is the top scorer?'"]
    J --> K["11. Over completes — earns 10 pts exact (or 3 pts adjacent), climbs Leaderboard"]
```

### Step-by-Step Walkthrough
1. **Instant anonymous entry (`UF-01`):** Mohan opens the PWA without signing in. He immediately sees the `demo` match scoreboard (runs/wickets/overs, run rate, batters, bowler), `Live` indicator, recent overs, and AI commentary lines arriving asynchronously.
2. **Tunnel drop (`UF-06`):** His phone loses signal during over 6. The badge switches to `Offline` / `Stale`, the cached scoreboard and balls through his last received `seq` remain readable, and interactive inputs (Predict, Chat, Ask) disable clearly.
3. **Seamless catch-up (`UF-06`):** Two minutes later, signal returns. His client reconnects to `/ws?matchId=demo&since=<lastSeq>`. The server pulls all missed deliveries from PostgreSQL, replays them strictly in ascending `seq` order, then resumes live balls. Mohan misses zero balls and sees zero duplicates.
4. **Quick sign-in (`UF-02`):** Wanting to predict over 8, Mohan taps **Sign in** in the header/prompt, logs in via email & password (bearer token returned), and stays right inside the match centre.
5. **Prediction & leaderboard (`UF-03`):** Before over 8 starts, Mohan taps `6-10` with one thumb and submits. After over 8 completes with 8 runs, his prediction settles automatically for **+10 points** (if 4 or 12 runs, **+3 points** adjacent), and his rank updates on the live Leaderboard.
6. **Fan chat (`UF-04`):** Mohan posts cheering messages in the `Fans` tab. Messages pass rate limiting (5 per 10 s) and AI moderation before broadcast; an abusive message would be blocked with HTTP `422` and never reach other fans.
7. **Ask the Match (`UF-05`):** Mohan opens `Ask`, types *"Who is the top scorer?"*, and receives a concise grounded answer from bounded PostgreSQL match stats without slowing anyone's live feed.

---

## UF-01: Anonymous Viewing

**Actor:** Anonymous Spectator (Mohan before login)  
**Covers:** `FR-01`–`FR-12`, `FR-18`, `NFR-05`, `NFR-07`

1. User opens Krikbuzz Live without signing in.
2. App fetches `GET /api/matches` and opens the live match centre (e.g., `demo`).
3. App loads persisted scoreboard and recent balls (`GET /api/matches/:id/balls?since=0`) and opens `/ws?matchId=<id>&since=<lastSeq>`.
4. Connection badge displays `Live`.
5. Each committed delivery updates scoreboard, recent overs, and ball-by-ball timeline immediately; AI commentary populates asynchronously in place once ready.
6. User can browse Scorecard and Leaderboard read-only; tapping a write action (Predict, Chat) prompts Sign in while preserving the match route.

**Edge/Failure Cases:** No matches → empty state. Initial REST error → clear error banner with retry (never fake `0/0`). AI commentary slow/failed → factual ball stays visible with pending/unavailable note.

---

## UF-02: Authentication & Role Enforcement

**Actor:** Anonymous → `fan` or `admin`  
**Covers:** `FR-30`–`FR-34`, `NFR-09`

1. **Signup:** User submits `{ email, password, name }` to `POST /api/auth/signup`. Server creates Better Auth account with `fan` role and returns `{ token, user }`.
2. **Login:** User submits `{ email, password }` to `POST /api/auth/login`. Server verifies credentials and returns `{ token, user }`.
3. **Authenticated calls:** Client attaches `Authorization: Bearer <token>`.
4. **Logout / Expiry:** Signing out clears token; an expired/revoked token returns `401` and UI prompts re-authentication without losing match context.

**Edge/Failure Cases:** Duplicate signup email → `409`. Invalid login → `401` generic message. `fan` hitting `/api/matches/:id/simulate` → `403`. Offline login → blocked with connectivity notice.

---

## UF-03: Predictions & Leaderboard

**Actor:** Authenticated Fan (`fan` / `admin`)  
**Covers:** `FR-13`–`FR-20`, `NFR-03`

1. Fan views upcoming open over in Predictions panel (`0-5`, `6-10`, `11+`).
2. Fan selects a bucket and submits `POST /api/matches/:id/predictions` with `{ innings, over, bucket }`.
3. Server validates auth (`401`), bucket (`400`), over lock status (locked once over starts → `409`), and one-per-fan-per-over uniqueness (`409`).
4. When the over finishes (6 legal balls or innings ends), server calculates actual runs (bat + extras), settles predictions (**10 pts** exact, **3 pts** adjacent, **0 pts** otherwise) idempotently, and updates `GET /api/matches/:id/leaderboard`.

**Edge/Failure Cases:** Stale UI submits after first ball of over → server rejects (`409`), UI flips card to `Locked`. Concurrent double-tap → DB unique constraint keeps 1 row, rejects duplicate. Empty leaderboard → explicit empty state.

---

## UF-04: Fan Chat with Rate Limit & AI Moderation

**Actor:** Authenticated Fan  
**Covers:** `FR-21`–`FR-25`, `NFR-09`

1. User opens `Fans` tab for the current match.
2. Fan types a message and sends `POST /api/matches/:id/chat` with `{ text }`.
3. Server checks auth (`401`), validates non-empty & length (`400`), enforces **5 messages / 10 s** rate limit (`429`), and runs **AI moderation** before DB write.
4. Abusive content returns HTTP `422` — **never persisted, never broadcast**.
5. Clean content commits to PostgreSQL and publishes to Valkey Pub/Sub so subscribed fans receive it in real time.

**Edge/Failure Cases:** HTML/script tags render as plain text. Network/DB error shows failed state without falsely displaying message as sent. Offline disables composer.

---

## UF-05: Ask the Match

**Actor:** Authenticated Fan (per `ASM-02` / `UQ-02`)  
**Covers:** `FR-26`–`FR-29`, `NFR-04`, `NFR-10`

1. User opens `Ask` tab and submits a natural-language question via `POST /api/matches/:id/ask` (`{ question }`).
2. UI shows loading state inside `Ask` while live scoreboard/feed keep updating.
3. Server validates input (`400`), queries **bounded match facts** from PostgreSQL (never full raw history), calls AI gateway, records token usage/cost, and returns `{ "answer": "..." }`.
4. Unsupported, unanswerable, or off-topic questions receive an explicit refusal without hallucinated stats.

**Edge/Failure Cases:** AI timeout/error returns recoverable error message without blocking delivery pipeline. Offline disables input.

---

## UF-06: PWA Install & Offline Recovery

**Actor:** Anonymous Spectator or Authenticated Fan  
**Covers:** `FR-04`, `FR-07`, `FR-08`, `FR-40`–`FR-43`, `NFR-06`

```mermaid
flowchart LR
    Live["Live (Synced)"] -->|"Signal drops"| Offline["Offline / Stale (Cached Snapshot)"]
    Offline -->|"Network returns"| Reconn["Reconnecting (/ws?matchId=...&since=lastSeq)"]
    Reconn -->|"Replay from PostgreSQL"| Replay["Ordered Missed Balls (seq > lastSeq)"]
    Replay -->|"Buffer & dedupe overlap"| Live
    Reconn -->|"Large gap / invalid cursor"| Snapshot["Full REST Snapshot Reload"]
    Snapshot --> Live
```

1. Installed PWA caches app shell (Serwist) and last-known public scoreboard + `lastSeq` per match (never blindly caching authenticated API responses).
2. On disconnect, UI switches to `Offline`/`Stale` and disables write controls (`ASM-05`).
3. On reconnect, client opens `/ws?matchId=<id>&since=<lastSeq>`. Server sends all persisted missed deliveries (`seq > lastSeq`) in ascending order before attaching to live Valkey stream.
4. Client deduplicates any overlap by `seq`, updates scoreboard, returns badge to `Live`, and re-enables write controls.

---

## UF-07: Admin Simulation & Monitoring

**Actor:** Match Admin (`admin`)  
**Covers:** `FR-35`–`FR-39`, `NFR-02`, `NFR-03`, `NFR-10`

1. Admin signs in (`UF-02`) and opens the Admin dashboard.
2. Dashboard reads authoritative state from PostgreSQL: mode (`AUTO`, `ALWAYS`, `MANUAL`), running state, active viewer count, uptime, current `seq`, queued/completed/failed AI jobs, input/output tokens, and estimated AI cost.
3. Admin starts/stops simulation or switches mode via `POST /api/matches/:id/simulate`.
4. Server enforces `admin` role (`403` for non-admin) and acquires the DB-backed single-simulator lease (`DEC-04`).
5. Each simulated tick follows: validate → **commit to PostgreSQL** → publish to Valkey → enqueue async AI commentary batch / over settlement.

**Edge/Failure Cases:** Duplicate concurrent start → lease prevents second runner (`409` or safe no-op). DB write failure → zero broadcast events, error surfaced & logged. AI provider down → simulator keeps emitting deliveries uninterrupted.

---

## Flow-to-Feature Coverage

| Feature | Flow(s) |
| :--- | :--- |
| M1 Auth & Roles | `UF-02`, `UF-07` |
| M2 Live Feed & Scoreboard | `UF-01`, `UF-06`, `UF-07` |
| M3 Realtime & Replay | `UF-01`, `UF-06` |
| M4 Predictions & Leaderboard | `UF-01`, `UF-03` |
| M5 Fan Chat (5/10s + 422 mod) | `UF-04` |
| M6 AI Commentary & Ask | `UF-01`, `UF-05`, `UF-07` |
| M7 UX / PWA / Offline | `UF-01`, `UF-06`, Mohan journey |
