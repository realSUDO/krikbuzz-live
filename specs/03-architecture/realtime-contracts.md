# Krikbuzz Live — Realtime Event Contracts & Protocol Decision

**Status:** Protocol Frozen — **Raw WebSocket (`ws`)**  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md) §4.3, §6.1, §6.2, §12  
**Related:** [API Contracts](./api-contracts.md) · [Simulation Lifecycle](./simulation-lifecycle.md)

---

## 1. Endpoint Contract

```text
ws://<host>/ws?matchId=<id>&since=<seq>
wss://<host>/ws?matchId=<id>&since=<seq>   (production behind Caddy TLS)
```

- `matchId`: required match identifier (e.g., `demo`). Missing/unknown match closes connection with code `1008` (Policy Violation) and reason.
- `since`: optional non-negative integer representing the client's last processed delivery `seq` (defaults to `0`). Invalid negative/non-numeric value closes with `1008` or falls back to `0`.

---

## 2. Protocol Compatibility Spike & Freeze (Stage 1.5)

### Why We Tested Socket.IO vs `ws`
`brief.md` §4.3 and §12 specify:
> *"The assignment expects a WebSocket endpoint at `/ws`. Socket.IO compatibility must be verified against the evaluator's actual client protocol before implementation is finalized. If the evaluator expects standard WebSocket connections and raw JSON frames, the implementation will use `ws` at `/ws` instead."*

### Empirical Spike Results
Verified via [`scripts/spike-realtime.mjs`](../../scripts/spike-realtime.mjs) against `ws@8.23.4` and `socket.io@4.8.4`:

| Test | Socket.IO Server (`4.8.4` at `/ws`) | Raw `ws` Server (`8.23.4` at `/ws`) |
| :--- | :--- | :--- |
| Standard WebSocket client connects to `/ws?matchId=demo&since=0` (no `EIO=4&transport=websocket` query params) | **FAIL** — `"status": "error", "error": "socket hang up", "messages": []`. Raw WebSocket upgrade is rejected/dropped by Socket.IO. | **PASS** — Standard RFC 6455 upgrade succeeds with `matchId` and `since` query params. |
| Raw JSON frame `{ "type": "ball", "seq": 1 }` parsed directly by `JSON.parse(event.data)` | **FAIL** — No raw JSON ball frames received (`messages: []`). | **PASS** — Received ordered JSON frames `{ "type": "ball", "seq": 1, "matchId": "demo" }`, `seq: 2`, `seq: 3`. |
| Ordered replay of missed deliveries before live events | Requires custom adapter over Engine.IO. | **PASS** — Straightforward replay buffer + Valkey subscription. |

### Frozen Decision (`DEC-16`)
**Use raw WebSocket (`ws`) mounted at `/ws` on the Express HTTP server.**
- Matches the evaluator's `/ws?matchId=<id>&since=<seq>` contract verbatim.
- Eliminates Engine.IO handshake/framing mismatches for any standard WebSocket client (`ws`, browser `WebSocket`, Python `websockets`, k6, etc.).
- Smaller runtime overhead for 50+ concurrent connections and future multi-instance scaling via Valkey Pub/Sub.
- Socket.IO is **not** installed or used in production code.

---

## 3. Event Frame Schemas

All frames are UTF-8 JSON objects discriminated by `"type"`.

### 3.1 `ball` (Evaluator Mandatory Frame)
```json
{
  "type": "ball",
  "seq": 12,
  "matchId": "demo",
  "innings": 1,
  "over": 2,
  "ballInOver": 6,
  "isLegal": true,
  "batterRuns": 4,
  "extraType": "none",
  "extraRuns": 0,
  "totalRuns": 4,
  "isWicket": false,
  "wicketType": null,
  "displayLabel": "4",
  "score": {
    "runs": 18,
    "wickets": 1,
    "overs": "2.0",
    "runRate": 9.0
  },
  "commentary": null,
  "createdAt": "2026-12-25T18:01:22.000Z"
}
```
Minimum guaranteed fields for evaluator: `type: "ball"`, `seq: <positive increasing integer>`.

### 3.2 `commentary` (Async AI Enrichment)
Sent when the background worker finishes generating and persisting a commentary line:
```json
{
  "type": "commentary",
  "matchId": "demo",
  "seq": 12,
  "line": "Crunched through extra cover for a crisp boundary."
}
```
Client updates the matching delivery row (`seq === 12`) in place — never duplicates the ball.

### 3.3 `chat` (Moderated Fan Chat Message)
Sent only **after** AI moderation passes and PostgreSQL commit succeeds:
```json
{
  "type": "chat",
  "matchId": "demo",
  "message": {
    "id": "msg_123",
    "userId": "usr_456",
    "displayName": "Mohan",
    "text": "What a shot!",
    "createdAt": "2026-12-25T18:01:25.000Z"
  }
}
```

### 3.4 `prediction_settled` / `leaderboard_updated`
Sent when an over completes and predictions settle:
```json
{
  "type": "leaderboard_updated",
  "matchId": "demo",
  "innings": 1,
  "over": 2,
  "actualRuns": 9,
  "actualBucket": "6-10"
}
```

### 3.5 `match_status`
Sent on match status / simulation transitions (`scheduled`, `live`, `innings_break`, `completed`).

### 3.6 `error` / `ping`-`pong`
Standard WebSocket protocol ping/pong heartbeats (e.g., every 25 s) detect dead mobile connections and keep active viewer counts accurate for `AUTO` simulation mode.

---

## 4. Ordered Replay Protocol (Zero Gaps, Zero Duplicates)

To prevent race conditions between PostgreSQL replay and live Valkey Pub/Sub events when a client connects with `since=<clientSeq>`:

```mermaid
sequenceDiagram
    participant C as Client
    participant WS as Realtime Hub (/ws)
    participant V as Valkey Pub/Sub
    participant DB as PostgreSQL

    C->>WS: Connect /ws?matchId=demo&since=10
    WS->>WS: State = REPLAYING; create live buffer[]
    WS->>V: Subscribe match:demo:events
    Note over WS,V: Any live ball arriving now goes into buffer[]
    WS->>DB: SELECT * FROM deliveries WHERE match_id='demo' AND seq > 10 ORDER BY seq ASC
    DB-->>WS: Rows [11, 12, 13]
    WS->>C: Send seq 11, 12, 13 (strictly ordered)
    WS->>WS: lastSentSeq = 13
    WS->>WS: Drain buffer[] where seq > lastSentSeq (ordered, deduped)
    WS->>C: Send buffered seq 14 (if any)
    WS->>WS: State = LIVE (forward future events with seq > lastSentSeq)
```

### Guarantees
1. **Subscribe before querying DB** ensures no delivery committed during the DB query is lost.
2. **Track `lastSentSeq`** ensures any delivery returned by both the DB replay and Valkey buffer is sent **exactly once**.
3. **Clients also deduplicate by `seq`** as defense in depth.
4. **Broadcast invariant:** Events are published to Valkey channel `match:<matchId>:events` strictly **after** PostgreSQL commit (`DEC-03`).

---

## 5. Valkey Channel Layout

| Channel | Events |
| :--- | :--- |
| `match:<matchId>:events` | `ball`, `commentary`, `chat`, `leaderboard_updated`, `match_status` |

Valkey is purely ephemeral fan-out. If Valkey restarts, clients fall back to REST catch-up (`GET /api/matches/:id/balls?since=<lastSeq>`) and re-subscribe once Valkey recovers.
