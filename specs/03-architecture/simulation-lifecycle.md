# Krikbuzz Live — Simulation Lifecycle

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md) §4.4, §6.1, §6.3, §7

---

## 1. Operating Modes

Stored persistently in PostgreSQL `simulation_controls.mode`:

| Mode | Behaviour | Default Environment |
| :--- | :--- | :--- |
| **`MANUAL`** | Starts and stops strictly via admin API/UI (`POST /api/matches/:id/simulate`). Never auto-starts on viewers. | **Development** (prevents unnecessary simulation & AI cost) |
| **`AUTO`** | Starts automatically when at least 1 viewer connects to `/ws?matchId=<id>`; stops automatically after **20 minutes** without active viewers. | **Public deployment** |
| **`ALWAYS`** | Runs continuously regardless of viewer count. | **Evaluator / continuous demo** |

### Delivery Cadence
- Demo match must support **at least one delivery every 3 seconds** (`interval_ms <= 3000`, e.g., default `2000 ms`–`2500 ms`).

---

## 2. Single Active Simulator Guarantee (`DEC-04`)

Process-local booleans (`let running = false`) fail across multiple workers, restarts, or concurrent requests. Krikbuzz Live enforces exclusivity with a **PostgreSQL-backed lease** on `simulation_controls`:

- **Instance identity:** Each API/simulator process generates a unique `leaseOwner` UUID on startup.
- **Atomic lease acquisition:**
  ```sql
  UPDATE simulation_controls
  SET lease_owner = $1,
      lease_expires_at = now() + interval '15 seconds',
      is_running = true,
      started_at = COALESCE(started_at, now()),
      updated_at = now()
  WHERE match_id = $2
    AND (
      lease_owner IS NULL
      OR lease_owner = $1
      OR lease_expires_at < now()
    )
  RETURNING *;
  ```
- If zero rows are returned, another live instance currently owns the simulator → reject competing start with **`409 Conflict`**.
- **Lease renewal:** The active owner renews `lease_expires_at` every `5 seconds` (or every tick).
- **Crash recovery:** If the owning process dies ungracefully, the lease expires after `15 seconds` so a restarted instance or admin start can safely reclaim it without duplicate interleaved balls.
- **Additional safety net:** `UNIQUE (match_id, seq)` on `deliveries` prevents duplicate `seq` rows even in extreme split-brain scenarios.

---

## 3. Persist-Before-Broadcast Tick Pipeline (`DEC-03`, `DEC-05`)

Every simulator tick executes these exact steps inside a clear boundary:

```mermaid
flowchart LR
    T["Tick fires (verify lease still owned)"] --> G["Generate next cricket delivery (domain engine)"]
    G --> TX["PostgreSQL Transaction: insert delivery (seq+1), update innings/match, settle over if complete"]
    TX -->|"Commit fails"| E["Log error, emit ZERO events, retain/stop per retry rule"]
    TX -->|"Commit succeeds"| PUB["Publish { type: 'ball', seq, ... } to Valkey"]
    PUB --> AI["Enqueue async commentary job (ai_jobs) — non-blocking"]
    TX -.->|"If over completed"| LB["Publish leaderboard_updated to Valkey"]
```

### Invariants
1. **No broadcast on failed commit:** Valkey `PUBLISH` executes **only after** `COMMIT` succeeds.
2. **AI never in critical path:** Enqueueing an `ai_jobs` row happens independently; slow/failing AI never delays the next tick or the WebSocket frame.
3. **Innings & match end handling:**
   - When innings 1 finishes, commit `innings_break`, set `target`, pause briefly (e.g., 1–2 ticks), and start innings 2.
   - When innings 2 finishes (`completed`), optionally enqueue G2 AI innings summary. For `ALWAYS` demo continuity (`UQ-05`), decide whether to hold completed state or cycle to a fresh simulated match/reset with explicit admin policy.

---

## 4. `AUTO` Mode Viewer Tracking & 20-Minute Idle Stop

- When a WebSocket client connects to `/ws?matchId=<id>`:
  - Increment active viewer count for `matchId` (tracked in process + periodic sync/heartbeat via Valkey or DB).
  - Update `simulation_controls.last_viewer_at = now()`.
  - If `mode === 'AUTO'` and not running, attempt atomic lease acquisition and start.
- When active viewer count drops to `0`:
  - Record timestamp when viewers hit zero.
  - A lightweight idle check checks `now() - last_viewer_at >= 20 minutes` → releases lease and sets `is_running = false`.
  - If a viewer reconnects before 20 minutes elapse, `last_viewer_at` updates and simulation keeps running uninterrupted.

---

## 5. Admin Telemetry

The Admin Dashboard (`brief.md` §3.6) reads authoritative values:
- Current `mode` (`AUTO` / `ALWAYS` / `MANUAL`) and `isRunning`
- Active viewer count
- Uptime (`now() - started_at`)
- Current `lastSeq`
- AI job counts (`queued`, `completed`, `failed`), token consumption, estimated expenditure
