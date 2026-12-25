# Krikbuzz Live — Testing & Deployment Strategy

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md) §11, §14, §15

---

## 1. Testing Strategy

Testing maps directly to the 100-point evaluation rubric (`brief.md` §14):

| Test Layer | Scope | Key Assertions |
| :--- | :--- | :--- |
| **Unit tests** | Cricket domain engine (`apps/api`) | Legal vs extra deliveries (`WD`, `NB`, `B`, `LB`), overs math (`legal_balls`), run rate, wickets & bowler credit, strike rotation, innings transitions, prediction bucket & 10/3/0 scoring. |
| **Contract tests** | REST API (`supertest` / Vitest) | `GET /api/health` → `{ status: 'ok' }`, signup/login → `{ token, user }`, `GET /api/matches`, `/balls?since=`, predictions lock & duplicate `409`, leaderboard no PII, chat rate limit `429` & moderation `422`, ask `{ answer }`, simulate admin-only `401`/`403`. |
| **Invariant / Concurrency tests** | PostgreSQL + Simulator | Persist-before-broadcast (DB error emits 0 WS frames), single active simulator under concurrent start requests (`409` for second), concurrent duplicate predictions keep exactly 1 row. |
| **Realtime & Load tests** | Raw WebSocket (`/ws`) | **50 concurrent clients** connected to `/ws?matchId=demo&since=0`; every client receives every ball within **< 1 s**; mid-stream disconnect + reconnect with `since=lastSeq` replays all missed balls strictly in order with 0 gaps / 0 duplicates. |
| **AI Guardrail tests** | Mocked/live AICredits | Slow/failing AI never delays live WS delivery; commentary generated once per delivery (no regen on refresh); Ask the Match refuses unsupported/future questions and never fabricates stats; moderation blocks abusive text with `422`. |
| **PWA / Offline tests** | Browser (Stage 6) | App shell renders offline, cached last-known scorecard displays `Offline`/`Stale`, write actions disabled, reconnect replays missed deliveries cleanly. |

---

## 2. Deployment Topology (Initial Production)

Single AWS EC2 instance (`brief.md` §11):

| Component | Configuration |
| :--- | :--- |
| Instance | `t3a.medium` |
| Region | `ap-south-1` (Mumbai) |
| Storage | `30 GB gp3` |
| Containers | Docker Compose: `web`, `api`, `worker`, `postgres`, `valkey`, `caddy` |
| Reverse Proxy / TLS | Caddy (automatic HTTPS, routes `/api/*` & `/ws` → `api:3001`, rest → `web:3000`) |
| Registry | GitHub Container Registry (GHCR) |
| CI/CD | GitHub Actions (lint, test, build Docker images, push to GHCR, SSH deploy to EC2) |

```mermaid
flowchart LR
    Internet((Fans / HTTPS & WSS)) --> Caddy["Caddy (:80/:443)"]
    Caddy --> Web["web (Next.js :3000)"]
    Caddy -->|"/api/* & /ws"| Api["api (Express + ws :3001)"]
    Api --> PG[("postgres (private)")]
    Api --> VK[("valkey (private)")]
    Worker["worker (AI jobs)"] --> PG
    Worker --> VK
    Worker --> AI["AICredits Gateway"]
```

### Infrastructure Discipline Rules
- Build production Docker images in **GitHub Actions**, never on the `t3a.medium` VM.
- Keep `postgres` and `valkey` **private** (no public port bindings on EC2).
- Restrict SSH (`:22`) to operator IP; expose only `:80` and `:443` publicly.
- Do **not** add RDS, ElastiCache, Kubernetes, NAT Gateway, or ALB on initial launch.
- Configure AWS budget alerts and store all secrets strictly in environment variables / GitHub Actions secrets.

---

## 3. Architectural Answers to Technical Walkthrough Questions (`brief.md` §14)

Every design decision traces directly to the three walkthrough questions:

1. **How does a reconnecting fan receive missed deliveries?**  
   Client tracks its last processed integer `seq` and reconnects to `/ws?matchId=<id>&since=<lastSeq>`. The Realtime Hub subscribes to Valkey **first** (buffering live events), queries PostgreSQL `WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`, sends every missed delivery in order, then drains the live buffer skipping any `seq <= lastSentSeq`. Zero gaps, zero duplicates.
2. **How does the application prevent AI from inventing match statistics?**  
   AI commentary receives **only** the exact structured delivery record from PostgreSQL. Ask the Match retrieves a **bounded fact snapshot** directly from PostgreSQL (innings totals, batters, bowlers, last few balls) — never unconstrained chat history — and uses strict grounding instructions that explicitly refuse unsupported questions.
3. **What becomes the first bottleneck when the system reaches 100,000 fans?**  
   Single-node WebSocket connection fan-out (memory, file descriptors, and outbound socket bandwidth on one `t3a.medium` `api` process), followed by PostgreSQL read amplification on simultaneous reconnect storms (`GET /balls?since=` / replay queries). Mitigation path: horizontally scale stateless WS hub instances behind a load balancer using Valkey Pub/Sub (demonstrated in G1), add read caching/CDN for public snapshots, and stagger reconnect jitter/backoff.
