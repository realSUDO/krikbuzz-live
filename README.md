<div align="center">
  <img src="https://github.com/realSUDO/krikbuzz-live/blob/main/assets/krikbuzz-logo.svg?raw=true" alt="Krikbuzz Live" width="440" />

  <p>
    <strong>Real-time, mobile-first cricket match centre &amp; PWA</strong><br />
    Grounded AI commentary, over-by-over predictions, moderated fan chat, and offline scorecard recovery.
  </p>

  <p>
    <a href="https://krikbuzz.sud-o.app/">
      <img src="https://img.shields.io/badge/Live_App-krikbuzz.sud--o.app-34D399?style=for-the-badge&logo=vercel&logoColor=0F1419" alt="Live App" />
    </a>
    <a href="./ARCHITECTURE.md">
      <img src="https://img.shields.io/badge/Docs-Architecture-60A5FA?style=for-the-badge" alt="Architecture" />
    </a>
    <a href="./specs/01-product/product-brief.md">
      <img src="https://img.shields.io/badge/Docs-Product_Brief-0F4C81?style=for-the-badge" alt="Product Brief" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Next.js_16-0F1419?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/Express_4-0F1419?style=flat-square&logo=express&logoColor=white" alt="Express 4" />
    <img src="https://img.shields.io/badge/PostgreSQL_16-0F4C81?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
    <img src="https://img.shields.io/badge/Valkey_Pub%2FSub-60A5FA?style=flat-square&logo=redis&logoColor=white" alt="Valkey Pub/Sub" />
    <img src="https://img.shields.io/badge/Serwist_PWA-34D399?style=flat-square" alt="Serwist PWA" />
  </p>
</div>

---

## Why Krikbuzz Live

**Krikbuzz Live** is engineered around two principles:

1. **A crisp cricket experience fans keep open all match** across mobile PWA and desktop: live scoreboard, ball-by-ball feed, full scorecard, over predictions, leaderboard, fan chat, and Ask the Match.
2. **Reliable realtime systems under flaky mobile networks:** PostgreSQL persist-before-broadcast delivery, strict sequence-based WebSocket replay (`since=<seq>`), DB-backed single-simulator lease locking, non-blocking AI, and offline PWA recovery.

Core match accuracy and live score delivery always come first. AI enriches the broadcast without ever delaying a delivery.

---

## Live Experience

- **Web & PWA:** [https://krikbuzz.sud-o.app/](https://krikbuzz.sud-o.app/)
- **Installable on Mobile & Desktop:** Add to Home Screen via Chrome or Safari for offline cached scorecard recovery and instant WebSocket catch-up when connectivity returns.

---

## Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Live Match Engine &amp; T20 Sim</h3>
      <ul>
        <li><strong>Phase-aware simulation:</strong> Powerplay (1-6), Middle (7-15), and Death (16-20) curves with chase RRR pressure and set-batter form.</li>
        <li><strong>ICC rule fidelity:</strong> Legal balls only for overs, 4-over bowler quotas, no consecutive overs, and free-hit safety.</li>
        <li><strong>Auto match rotation:</strong> Finished fixtures archive to <code>hist-*</code> snapshots while queued matches rotate into <code>demo</code>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Realtime &amp; Sequence Replay</h3>
      <ul>
        <li><strong>WebSocket hub (<code>/ws</code>):</strong> Streams <code>ball</code>, <code>commentary</code>, <code>chat</code>, <code>leaderboard_update</code>, and <code>match_status</code> via Valkey Pub/Sub.</li>
        <li><strong>Zero missed deliveries:</strong> Reconnecting clients replay missed balls from PostgreSQL using <code>since=&lt;seq&gt;</code> before resuming live frames.</li>
        <li><strong>Strict deduplication:</strong> Frontend merges and orders every ball by <code>seq</code>.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Predictions &amp; Leaderboard</h3>
      <ul>
        <li><strong>Over-by-over calls:</strong> Pick total runs (<code>0-5</code>, <code>6-10</code>, <code>11+</code>) before the over locks.</li>
        <li><strong>Live scoring:</strong> Awards <strong>+10 pts</strong> for an exact match and <strong>+3 pts</strong> for an adjacent bucket on over completion.</li>
        <li><strong>Instant standings:</strong> Ranked match leaderboard updates live after every settled over.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Moderated Chat &amp; Grounded AI</h3>
      <ul>
        <li><strong>5-slot quota ring:</strong> Matches the <strong>5 msgs / 10s</strong> server rate limit (<code>HTTP 429</code> + <code>Retry-After</code>).</li>
        <li><strong>Fail-closed moderation:</strong> Blocks abusive/spam messages (<code>HTTP 422</code>) in English &amp; Hinglish before persistence or broadcast.</li>
        <li><strong>AI Commentary &amp; Ask AI:</strong> Non-blocking batched commentary (saved once per ball) plus grounded Q&amp;A over bounded PostgreSQL context.</li>
      </ul>
    </td>
  </tr>
</table>

### Crafted UX & Offline PWA
- **Dual-Theme Broadcast Editorial:** Blue-slate dark mode (`#0F1419` / `#182028`) by default with an instant `light <-> dark` view transition toggle.
- **Tactile Motion & Audio:** Framer Motion spring physics, liquid `StretchPill` navigation, animated stumps-and-bail brand mark, and a zero-dependency Web Audio API sound engine (`0 KB` audio downloads, works 100% offline, muteable anytime).

---

## Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│  Web & PWA Client (Next.js 16 + Serwist + Framer Motion + Web Audio)    │
└───────────────────────────┬──────────────────────────▲──────────────────┘
                            │ HTTPS REST + Bearer      │ WSS /ws?matchId&since
┌───────────────────────────▼──────────────────────────┴──────────────────┐
│                     Caddy (HTTPS + Reverse Proxy)                       │
└───────────────┬──────────────────────────────────────────┬──────────────┘
                │                                          │
┌───────────────▼──────────────────┐        ┌──────────────▼──────────────┐
│  Express 4 REST API (/api/*)     │        │  WebSocket Hub (/ws)        │
│  - Auth, Predictions, Chat, Ask  │        │  - Replay since=<seq>       │
│  - Fail-closed Moderation Gate   │        │  - Live fan-out             │
└───────┬──────────────────┬───────┘        └──────────────▲──────────────┘
        │                  │                               │
        │                  │   ┌───────────────────────────┴──────────────┐
        │                  └──►│  Valkey Pub/Sub (ball, commentary, chat) │
        │                      └───────────────────────────▲──────────────┘
        ▼                                                  │
┌──────────────────────────────────┐        ┌──────────────┴──────────────┐
│  PostgreSQL 16 (Authoritative)   │◄───────│  Simulation Manager         │
│  - Matches, Deliveries, Chat     │        │  - DB Lease Lock            │
│  - Predictions, AI Commentary    │        │  - Persist-before-broadcast │
└───────────────▲──────────────────┘        └──────────────┬──────────────┘
                │                                          │ Async Enqueue
                │ Save Once                 ┌──────────────▼──────────────┐
                └───────────────────────────┤  AI Commentary Worker       │
                                            │  (Batched + Tone Memory)    │
                                            └─────────────────────────────┘
```

### Core Engineering Invariants
1. **PostgreSQL is authoritative:** Matches, innings, deliveries, predictions, chat, commentary, and users commit to PostgreSQL **before** any realtime broadcast.
2. **Persist-before-broadcast:** Every delivery gets a strictly increasing `seq` for deterministic replay.
3. **Single active simulator per match:** Enforced via a DB-backed lease lock (`simulation_control`).
4. **Non-blocking AI:** Commentary runs asynchronously in a standalone worker (`apps/api/src/worker.ts`) off the live delivery path.
5. **Fail-closed moderation:** Fan chat never persists or broadcasts unmoderated messages.

---

## Tech Stack

| Layer | Stack |
| :--- | :--- |
| **Monorepo** | `pnpm` workspaces + Turborepo (ESM-only) |
| **Frontend & PWA** | Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS v4, Framer Motion, Serwist |
| **Backend & Realtime** | Express 4, TypeScript (`NodeNext`), `ws` WebSocket server |
| **Database & ORM** | PostgreSQL 16 + Drizzle ORM |
| **Pub/Sub** | Valkey 8 (`ioredis`) with in-memory fallback for local tests |
| **Auth** | Better Auth + Bearer sessions & role enforcement |
| **AI** | OpenAI-compatible AICredits gateway + Zod strict schemas |
| **Testing** | Vitest (unit, contract, mocked AI, PWA, and PostgreSQL hardening suites) |
| **Infra & CI/CD** | Docker Compose, Caddy (automatic HTTPS), GitHub Actions -> GHCR -> AWS EC2 |

---

## Monorepo Structure

```text
krikbuzz-live/
├── apps/
│   ├── web/                       Next.js 16 App Router + Serwist PWA
│   └── api/                       Express 4 REST, WS hub, simulator & AI worker
├── packages/
│   └── shared/                    Shared TypeScript contracts & helpers
├── scripts/                       Environment setup & database backup helpers
├── specs/                         Constitution, product brief, architecture & stage specs
└── tests/                         Vitest suites (stages 1-7)
```

---

## Local Development

### Prerequisites
- **Node.js 22+** and **`pnpm`** (always use `pnpm`, never `npm` or `yarn`)
- **PostgreSQL 16** and **Valkey / Redis** (locally or via Docker)

### Quick Start
```bash
# 1. Install dependencies
pnpm install

# 2. Seed root .env from .env.example (symlinked to apps/web/.env & apps/api/.env)
pnpm setup:env

# 3. Run Drizzle migrations & seed fixtures
pnpm --filter @krikbuzz/api exec tsx src/db/migrate.ts
pnpm --filter @krikbuzz/api exec tsx src/db/seed.ts

# 4. Start web (:3000) and api (:3001)
pnpm dev
```

### Scripts
```bash
pnpm lint          # ESLint across all packages
pnpm build         # Build all apps
pnpm test          # Run Vitest unit & contract suites (zero paid AI spend)
```

---

## API & WebSocket Surface

| Endpoint | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Health check (`status`, `database`, `valkey`) |
| `POST /api/auth/signup` | Public | Create a `fan` account (with optional avatar code `1..5`) |
| `POST /api/auth/login` | Public | Sign in and receive a bearer token |
| `GET /api/auth/me` | Bearer | Current authenticated user |
| `PATCH /api/auth/profile` | Bearer | Update display name and/or avatar code (`1..5` or `null`) |
| `POST /api/auth/logout` | Bearer | Invalidate current bearer session |
| `GET /api/matches` | Public | List active, queued, and archived matches |
| `GET /api/matches/:id` | Public | Match metadata, innings snapshots, and open prediction window |
| `GET /api/matches/:id/scorecard` | Public | Batting, bowling, fall of wickets, partnership, and extras |
| `GET /api/matches/:id/balls?since=` | Public | Ordered delivery replay with persisted AI commentary |
| `POST /api/matches/:id/predictions` | Bearer | Submit over prediction (`0-5`, `6-10`, `11+`) |
| `GET /api/matches/:id/predictions/me` | Bearer | Current user's predictions and settled points |
| `GET /api/matches/:id/leaderboard` | Public | Ranked match prediction standings |
| `GET /api/matches/:id/chat?limit=` | Public | Match-scoped fan chat history |
| `POST /api/matches/:id/chat` | Bearer | Rate-limited (`5 / 10s`) + fail-closed moderated chat |
| `POST /api/matches/:id/ask` | Bearer | Rate-limited (`5 / 60s`) grounded match Q&amp;A |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Live delivery, commentary, chat, and status stream with replay |

---

## Production Deployment

Production runs via [docker-compose.prod.yml](./docker-compose.prod.yml) on AWS EC2 behind **Caddy** (`Caddyfile`) with automatic HTTPS for `krikbuzz.sud-o.app`, **PostgreSQL 16**, **Valkey 8**, `web`, `api`, and the standalone AI `worker`. Pushes to `main` trigger [ci-deploy.yml](./.github/workflows/ci-deploy.yml) to verify, build and push GHCR images, run Drizzle migrations, and deploy.
