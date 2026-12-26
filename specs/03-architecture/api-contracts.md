# Krikbuzz Live — REST API Contracts

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md) §12  
**Base URL (dev):** `http://localhost:3001`  
**Shared Types:** `@krikbuzz/shared`

---

## 1. General Conventions

- **JSON everywhere:** `Content-Type: application/json`.
- **Auth header:** `Authorization: Bearer <token>` on protected routes.
- **Error shape:**
  ```json
  { "error": "Human-readable message", "code": "OPTIONAL_MACHINE_CODE" }
  ```
- **Standard HTTP status codes:** `200`, `201`, `400` validation, `401` unauthenticated, `403` forbidden (wrong role), `404` not found, `409` conflict (duplicate prediction, locked over, simulator already owned), `422` AI moderation rejection, `429` rate limit exceeded, `500` server error.
- **Evaluator Compatibility:** All routes in §2 preserve the exact paths, inputs, and response shapes required by `brief.md` §12.

---

## 2. Evaluator-Required API Contract (`brief.md` §12)

### `GET /api/health`
- **Auth:** Public
- **Response `200`:**
  ```json
  { "status": "ok" }
  ```
  *(May include optional diagnostic fields such as `database` without removing `"status": "ok"`.)*

### `POST /api/auth/signup`
- **Auth:** Public
- **Request:**
  ```json
  { "email": "mohan@example.com", "password": "secret-password", "name": "Mohan", "image": 1 }
  ```
  `image` is optional (`1..5` numeric avatar code or `null`). Client-supplied `role` is ignored.
- **Behavior:** Creates a Better Auth user with role `'fan'` (never trusts client-provided role).
- **Response `201` (or `200`):**
  ```json
  {
    "token": "<bearer-token>",
    "user": { "id": "...", "email": "mohan@example.com", "name": "Mohan", "role": "fan", "image": 1 }
  }
  ```
- **Errors:** `400` invalid input / `INVALID_AVATAR`, `409` email already exists.

### `PATCH /api/auth/profile`
- **Auth:** Bearer token (`fan` or `admin`)
- **Request:** `{ "name"?: string (1..80), "image"?: 1..5 | null }` (at least one field required).
- **Response `200`:** `{ "user": { "id", "email", "name", "role", "image" } }`.
- **Errors:** `400` empty update / invalid name / `INVALID_AVATAR`, `401` unauthenticated, `404` user not found.

### `POST /api/auth/login`
- **Auth:** Public
- **Request:**
  ```json
  { "email": "mohan@example.com", "password": "secret-password" }
  ```
- **Response `200`:**
  ```json
  {
    "token": "<bearer-token>",
    "user": { "id": "...", "email": "mohan@example.com", "name": "Mohan", "role": "fan" }
  }
  ```
- **Errors:** `400` missing fields, `401` invalid credentials (generic message).

### `GET /api/matches`
- **Auth:** Public
- **Response `200`:** Array (or `{ matches: [...] }` — confirm wrapper; default returns `{ matches: MatchSummary[] }` with clean fields) containing `id`, `title`, `teamA`, `teamB`, `format`, `maxOvers`, `status`, `currentInnings`, `lastSeq`, and current score summary.

### `GET /api/matches/:id/balls?since=<seq>`
- **Auth:** Public
- **Query:** `since` (non-negative integer, defaults to `0`).
- **Behavior:** Returns every delivery for match `:id` where `seq > since`, sorted strictly ascending by `seq`, with persisted AI commentary line attached when available (`commentary: string | null`).
- **Response `200`:**
  ```json
  {
    "matchId": "demo",
    "since": 0,
    "balls": [
      {
        "type": "ball",
        "seq": 1,
        "innings": 1,
        "over": 1,
        "ballInOver": 1,
        "isLegal": true,
        "batterRuns": 4,
        "extraType": "none",
        "extraRuns": 0,
        "totalRuns": 4,
        "isWicket": false,
        "wicketType": null,
        "displayLabel": "4",
        "score": { "runs": 4, "wickets": 0, "overs": "0.1", "runRate": 24.0 },
        "commentary": null,
        "createdAt": "2026-12-25T18:00:00.000Z"
      }
    ]
  }
  ```
- **Errors:** `400` invalid `since`, `404` match not found.

### `POST /api/matches/:id/predictions`
- **Auth:** Bearer token (`fan` or `admin`)
- **Request:**
  ```json
  { "innings": 1, "over": 8, "bucket": "6-10" }
  ```
  Allowed `bucket`: `"0-5" | "6-10" | "11+"`.
- **Server Checks:**
  1. Valid bearer token (`401`).
  2. Valid `innings`, `over`, `bucket` (`400`).
  3. Over has not started yet — no delivery exists for `(matchId, innings, over)` and match/innings active (`409` locked).
  4. User has not already predicted this over (`409` duplicate, backed by DB unique constraint).
- **Response `201`:** Persisted prediction record `{ id, matchId, innings, over, bucket, createdAt }`.

### `GET /api/matches/:id/leaderboard`
- **Auth:** Public
- **Response `200`:** Ranked array of `{ rank, userId, name, image, points, exactHits, predictionsCount }` (`image` is numeric avatar code `1..5` or `null`). **Never exposes `email`.**

### `POST /api/matches/:id/chat`
- **Auth:** Bearer token (`fan` or `admin`)
- **Request:**
  ```json
  { "text": "What a cover drive!" }
  ```
- **Pipeline:**
  1. Auth check (`401`).
  2. Non-empty / max-length validation (`400`).
  3. Rate limit check: **5 messages per 10 seconds** per user (`429`).
  4. **AI moderation** (`422` if abusive — **not persisted, not broadcast**).
  5. Persist to PostgreSQL → publish to Valkey Pub/Sub.
- **Response `201`:** Persisted chat message `{ id, matchId, userId, displayName, text, createdAt }`.

### `POST /api/matches/:id/ask`
- **Auth:** Bearer token (`ASM-02`; revisit if `UQ-02` requires anonymous access)
- **Request:**
  ```json
  { "question": "Who is the top scorer?" }
  ```
- **Behavior:** Queries **bounded facts** from PostgreSQL, calls AI gateway asynchronously from live delivery path, records token usage/cost in `ai_jobs`, refuses unsupported questions.
- **Response `200`:**
  ```json
  { "answer": "Virat Kohli is the top scorer with 52 runs off 34 balls." }
  ```
- **Errors:** `400` empty/invalid question, `404` match not found, `503` AI provider unavailable.

### `POST /api/matches/:id/simulate`
- **Auth:** Bearer token + **`role === 'admin'`** (`401` if unauthenticated, `403` if `fan`)
- **Request:**
  ```json
  { "action": "start", "mode": "ALWAYS", "intervalMs": 2000 }
  ```
  - `action`: `"start" | "stop" | "set_mode"`
  - `mode` (optional): `"AUTO" | "ALWAYS" | "MANUAL"`
  - `intervalMs` (optional): integer `>= 250` and `<= 3000` for demo compliance
- **Response `200`:** Authoritative simulation control status (`matchId`, `mode`, `isRunning`, `leaseOwner`, `startedAt`, `lastSeq`).
- **Errors:** `409` if another active lease owns the match when attempting competing start.

---

## 3. Additional Application Endpoints

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /api/matches/:id` | Public | Full match snapshot (scoreboard, innings, current batters/bowler, recent overs, open prediction window) |
| `GET /api/matches/:id/scorecard` | Public | Full batting & bowling scorecard per innings |
| `GET /api/matches/:id/chat?limit=50` | Public read (`ASM-06`) | Recent persisted moderated chat history |
| `GET /api/matches/:id/predictions/me` | Bearer | Authenticated user's predictions & outcomes for this match |
| `GET /api/auth/me` | Bearer | Current authenticated user profile |
| `POST /api/auth/logout` | Bearer | Revoke current Better Auth session |
| `GET /api/admin/matches/:id/status` | Admin | Admin telemetry: mode, running state, active viewers, uptime, current `seq`, queued/completed/failed AI jobs, input/output tokens, estimated USD cost |
