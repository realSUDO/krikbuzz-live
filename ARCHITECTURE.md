# Krikbuzz Live Architecture

Real-time, mobile-first cricket match centre and PWA with grounded AI commentary, over-by-over predictions, moderated live chat, and offline scorecard recovery.

For non-negotiable engineering principles and requirements, see [specs/00-constitution.md](./specs/00-constitution.md) and [specs/01-product/product-brief.md](./specs/01-product/product-brief.md).

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Client["Web & PWA Client (Next.js 16 + Serwist)"]
        UI["Match Centre UI (Desktop + Mobile PWA)"]
        Motion["Framer Motion + StretchPill + Sound Engine"]
        SW["Serwist Service Worker & Offline Cache"]
    end

    subgraph Edge["Edge / Reverse Proxy"]
        Caddy["Caddy HTTPS + Reverse Proxy"]
    end

    subgraph Backend["API & Realtime (Express 4 + ws)"]
        API["REST API (/api/*)"]
        WS["WebSocket Hub (/ws?matchId&since)"]
        Sim["Simulation Manager (DB Lease Lock)"]
        AIW["Commentary Worker (Batched + Tone Memory)"]
        Mod["Moderation Gate (Fail-Closed)"]
        Ask["Ask the Match Agent (Bounded PG Context)"]
    end

    subgraph Data["State & Distribution"]
        PG[("PostgreSQL (Drizzle ORM)")]
        Valkey[("Valkey / Redis Pub/Sub")]
        LLM["AICredits Gateway (meta/muse-ember-1.1 / fallback)"]
    end

    UI -->|"HTTPS REST + Bearer"| Caddy
    UI -->|"WSS /ws?matchId&since"| Caddy
    UI --- Motion
    UI --- SW
    Caddy --> API
    Caddy --> WS
    API --> PG
    API --> Mod
    API --> Ask
    Sim -->|"Persist First"| PG
    Sim -->|"Publish After Commit"| Valkey
    Sim -.->|"Async Enqueue"| AIW
    AIW --> LLM
    AIW -->|"Save Once"| PG
    AIW -->|"Broadcast Line"| Valkey
    Mod --> LLM
    Ask --> PG
    Ask --> LLM
    API -->|"Chat / Events After Commit"| Valkey
    Valkey --> WS
```

### Core Architectural Invariants
1. **PostgreSQL is authoritative:** All durable state (matches, deliveries, innings, predictions, chat, AI commentary, AI token/cost telemetry, users/sessions) commits to PostgreSQL **before** any realtime broadcast.
2. **Persist-before-broadcast:** Every delivery gets a strictly increasing per-match `seq`. Reconnecting clients replay missed deliveries via `since=<seq>` from PostgreSQL before streaming live events.
3. **Single active simulator per match:** Enforced via a PostgreSQL-backed lease lock (`simulation_control`), keeping `id = 'demo'` as the active match while rotating completed fixtures through `queue-1` and `queue-2`.
4. **Non-blocking AI:** Commentary generation runs asynchronously off the delivery path. Provider latency or outages never delay ball persistence or live score broadcast.
5. **Fail-closed chat moderation:** Fan chat messages pass auth, validation, rate limit (`5 / 10s`), and AI moderation (`422` block / `503` outage) strictly before persistence or broadcast.

---

## 2. Monorepo Structure

```text
krikbuzz-live/
├── apps/
│   ├── web/                       @krikbuzz/web (Next.js 16, App Router, Tailwind v4, Turbopack, :3000)
│   │   ├── app/                   layout, page, admin, globals.css, manifest.ts, sw.ts, serwist/, favicon.ico
│   │   ├── components/
│   │   │   ├── match-centre/      app-shell, scoreboard, match-header, recent-overs, ball-timeline,
│   │   │   │                      commentary-feed, player-stats, prediction-panel, leaderboard-table,
│   │   │   │                      fan-chat, ask-match-panel, profile-menu, auth-modal, match-feed,
│   │   │   │                      connection-status, state-views, match-centre
│   │   │   ├── pwa/               motion-provider, sw-register
│   │   │   └── ui/                button, badge, card, input, avatar, tabs, stretch-pill,
│   │   │                          team-flag, theme-toggle, icons, skeleton, separator
│   │   ├── lib/                   live-match-client, use-live-match, prediction-helpers,
│   │   │                          match-media, motion, sound, utils
│   │   └── public/
│   │       ├── icons/             icon.svg, icon-maskable.svg, PNGs (stumps + flying bail)
│   │       └── images/
│   │           ├── avatars/       5 optimized 256x256 JPG avatars (codes 1..5)
│   │           └── stadiums/      6 optimized 800x450 progressive JPG backdrops
│   └── api/                       @krikbuzz/api (Express 4, TypeScript ESM NodeNext, :3001)
│       └── src/
│           ├── ai/
│           │   ├── agents/        commentary-agent, ask-match-agent, moderation-agent
│           │   ├── evals/         fixtures, run-eval (opt-in only)
│           │   ├── commentary-worker.ts
│           │   ├── config.ts
│           │   ├── factory.ts
│           │   └── gateway.ts
│           ├── auth/              Better Auth service + middleware (fan/admin RBAC)
│           ├── db/
│           │   ├── schema/        auth, matches, innings, players, deliveries,
│           │   │                  simulation-control, predictions, chat, ai, relations
│           │   ├── fixtures.ts    6 T20 matchups with full 22-player squads
│           │   └── seed.ts
│           ├── domain/            cricket.ts (ICC rules + phase/chase sim), predictions.ts
│           ├── http/              cors.ts
│           ├── realtime/          pubsub.ts (Valkey + in-memory fallback), ws-server.ts
│           ├── routes/            auth.ts, matches.ts, interactions.ts
│           ├── services/          match-repository, interaction-repository, ai-repository,
│           │                      moderation, rate-limiter
│           ├── simulation/        simulator.ts
│           ├── index.ts           API + WS server entrypoint
│           ├── server.ts          Express + HTTP server factory
│           └── worker.ts          Standalone AI commentary worker entrypoint
├── packages/
│   └── shared/                    @krikbuzz/shared (source-only TS contracts via tsconfig paths)
│       └── src/index.ts           REST/WS types, avatar codes (1..5), helpers
├── scripts/                       backup-prod-db.sh, env setup helpers
├── specs/                         Constitution, product brief, architecture & stage specs
└── tests/                         Vitest suites (stages 1 through 7)
```

---

## 3. Data Model (PostgreSQL + Drizzle)

All schema modules live under `apps/api/src/db/schema/`:

- **Auth (`auth.ts`):** `users` (including `role`: `'fan' | 'admin'`, `name`, `image` reused to store numeric avatar code `1..5` as text without extra migration), sessions, and accounts managed by Better Auth.
- **Matches (`matches.ts`):** Active match `id = 'demo'`, queued fixtures `queue-1` / `queue-2`, archived snapshots `hist-<timestamp>`. Includes nullable `series`, `venue`, and `toss_summary`.
- **Innings & Players (`innings.ts`, `players.ts`):** Per-match innings totals/status and 22 squad players with roles (`batter`, `bowler`, `all_rounder`, `keeper`).
- **Deliveries (`deliveries.ts`):** Append-only, strictly sequenced (`seq`) ball events with extras, wickets, dismissed player, free-hit safety, and cumulative score snapshots.
- **Simulation Control (`simulation-control.ts`):** Mode (`AUTO` | `ALWAYS` | `MANUAL`), idle timeout, run state, and DB lease ownership.
- **Predictions (`predictions.ts`):** Over run bucket (`0-5`, `6-10`, `11+`), unique per `(match_id, user_id, innings, over)`, settled automatically at over completion (`+10` exact, `+3` adjacent, `0` miss).
- **Fan Chat (`chat.ts`):** Match-scoped chat messages with user display name and avatar code join. Cleared on match reset/rotation.
- **AI (`ai.ts`):**
  - `ai_commentary`: One line per `delivery_id` (unique index), persisted once and never regenerated on refresh.
  - `ai_jobs`: Durable telemetry for `commentary_batch`, `ask`, `moderation`, and `innings_summary` (`model`, `status`, `input_tokens`, `cached_input_tokens`, `output_tokens`, `estimated_cost_usd`, `attempts`, `error_message`, timestamps).

### Match Queue Rotation & Retention
- `demo` always holds the live match for evaluator compatibility.
- On completion/rotation, `PostgresMatchRepository.rotateMatchQueue()` locks `demo` (`FOR UPDATE`), bulk-archives rows into `hist-<timestamp>`, prunes `chat_messages` and `ai_commentary` for `hist-*` matches older than the 2 newest, drops `hist-*` matches older than the 5 newest, preserves `ai_jobs` forever for cumulative `/admin` spend tracking, promotes `queue-1 -> demo`, shifts `queue-2 -> queue-1`, and refills `queue-2`.

---

## 4. Realtime & Replay Protocol

```mermaid
sequenceDiagram
    participant Client as Web/PWA Client
    participant WS as WebSocket Hub (/ws)
    participant PG as PostgreSQL
    participant Sim as Simulator / API
    participant Bus as Valkey Pub/Sub

    Client->>WS: Connect /ws?matchId=demo&since=42
    WS->>PG: Fetch deliveries where seq > 42
    PG-->>WS: Ordered replay balls [43, 44]
    WS-->>Client: Send replay { type: "ball", seq: 43 }, { seq: 44 }
    Sim->>PG: Commit delivery seq=45
    Sim->>Bus: Publish { type: "ball", seq: 45 }
    Bus-->>WS: Fan out event
    WS-->>Client: Live { type: "ball", seq: 45 }
```

- Event types emitted on match channels: `ball`, `commentary`, `chat`, `leaderboard_update`, `match_status`.
- Reconnects trigger `since=<lastSeq>` replay before resuming live frames.
- Fallback REST replay: `GET /api/matches/:id/balls?since=<seq>`.
- Frontend merges and deduplicates balls strictly by `seq`, preserving commentary attached asynchronously.

---

## 5. REST API Surface

| Route | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Health check (`status`, `database`, `valkey`) |
| `POST /api/auth/signup` | Public | Create `fan` account (accepts optional `image` avatar code `1..5`; ignores client role) |
| `POST /api/auth/login` | Public | Sign in and return bearer token + user |
| `GET /api/auth/me` | Bearer | Current authenticated user |
| `PATCH /api/auth/profile` | Bearer | Update display `name` and/or `image` (`1..5` or `null`) |
| `POST /api/auth/logout` | Bearer | Invalidate bearer session |
| `GET /api/matches` | Public | List real matches from PostgreSQL |
| `GET /api/matches/:id` | Public | Full match detail, innings snapshots, open prediction window |
| `GET /api/matches/:id/scorecard` | Public | Detailed batting, bowling, FoW, partnership, extras |
| `GET /api/matches/:id/balls?since=` | Public | Ordered delivery replay with persisted commentary |
| `POST /api/matches/:id/predictions` | Bearer | Lock over prediction (`0-5`, `6-10`, `11+`; `409` if locked/duplicate) |
| `GET /api/matches/:id/predictions/me` | Bearer | Current user's predictions and settled outcomes |
| `GET /api/matches/:id/leaderboard` | Public | Ranked standings with avatar codes (never exposes `email`) |
| `GET /api/matches/:id/chat?limit=` | Public | Match-scoped chat history with avatar codes |
| `POST /api/matches/:id/chat` | Bearer | Rate-limited (`5 / 10s`, `Retry-After`) + fail-closed moderated chat (`422` / `503`) |
| `POST /api/matches/:id/ask` | Bearer | Rate-limited (`5 / 60s`) grounded Q&A from bounded PG context |
| `POST /api/matches/:id/simulate` | Admin | Start, stop, reset, or set mode (`AUTO` / `ALWAYS` / `MANUAL`) |
| `GET /api/admin/matches/:id/status` | Admin | Simulation telemetry, uptime, AI job counts, tokens, INR/USD spend |

---

## 6. Realistic T20 Simulation Engine

Located in `apps/api/src/domain/cricket.ts` and `apps/api/src/simulation/simulator.ts`:
- **Phase-aware probability curves:** Powerplay (overs 1 to 6), Middle (7 to 15), and Death (16 to 20).
- **Chase pressure:** Innings 2 adjusts aggression/risk from live required run rate (RRR) and final-over nerves.
- **Role & set-batter awareness:** Tailenders bat markedly differently from top-order batters; set batters gain scoring efficiency before late-innings fatigue risk.
- **ICC rule fidelity:** Legal balls only for overs, 4-over bowler max quota, no consecutive overs by the same bowler, free-hit safety after no-balls, exact strike rotation, bowler-credited wickets.
- **Default demo cadence:** `2999 ms` interval (`< 3000 ms` evaluator floor).
- **Local safety:** Default `MANUAL` mode prevents unattended AI spend in dev.

---

## 7. AI Subsystem (3 Isolated Agents)

All agents route through `OpenAiCompatibleGateway` (`apps/api/src/ai/gateway.ts`) targeting AICredits:
- **Primary model:** `meta/muse-ember-1.1` (`reasoning_effort: minimal`)
- **Fallback model:** `openai/gpt-6-luna` (used on final retry attempt for transient failures)
- **Strict Zod schemas:** Every response validates strictly (no extra keys, exact `seq` set checks).
- **Cost & telemetry:** Every attempt records tokens (including cached/reasoning when reported) and normalized USD cost in `ai_jobs`; `/admin` displays INR primary (`97.2` INR/USD) and USD equivalent.

### Agent 1: Commentary Agent (`commentary-agent.ts` + `commentary-worker.ts`)
- Batches deliveries (default size `3`, max wait `5s`) asynchronously after commit.
- **Prompt & voice:** Witty, warm Test Match Special inspired broadcast lines (`25 to 85 chars`), strictly factual (zero invented shots, fielders, delivery types, `"duck"` claims, emojis, or em-dashes).
- **Rolling tone memory:** `CommentaryWorker` passes per-match `phase` (`powerplay` / `middle` / `death`), `streakHint` (3+ dots or 2+ boundaries), and last 5 `recentLines` outside the static system prompt (preserving prompt caching while preventing repetitive phrasing).
- **Hygiene:** `sanitizeCommentaryLine()` strips stray wrapping quotes, em-dashes, and redundant `FOUR!/SIX!/DOT!/WICKET!` prefixes.
- Resets memory automatically if `seq` drops on match reset/rotation.

### Agent 2: Ask the Match Agent (`ask-match-agent.ts`)
- Uses bounded PostgreSQL context only (match summary, innings totals, batting/bowling cards, last 6 to 12 deliveries). Never scans full history.
- Mirrors user language naturally (**English or Hinglish**).
- Refuses unsupported/speculative questions with `refused: true` and `factsUsed` metadata.
- Rate limited independently at `5 questions / 60s` per user.

### Agent 3: Moderation Agent (`moderation-agent.ts`)
- Runs strictly before chat DB insert and Valkey publish.
- Supports **English and Hinglish** (allows friendly cricket banter; blocks harassment, hate speech, threats, profanity, spam/scams, and prompt injection).
- `BLOCK` returns `422`; provider/schema failures fail closed with `503`.

---

## 8. Frontend & PWA Experience (`apps/web`)

### Visual & Theme System
- **Dual-Theme Broadcast Editorial** (`apps/web/app/globals.css`):
  - **Light mode:** Daylight `#FAFBFD` / `#FFFFFF` with `#0F4C81` accent and whisper-soft pastel card surfaces (sky, periwinkle, peach, mint, butter).
  - **Dark mode:** Unified blue-slate (`#0F1419` / `#182028` / `#202A35`) with `#60A5FA` sky accent, `#34D399` live indicator, and red reserved strictly for wickets/destructive states.
- **2-State Theme Toggle:** Instant `light <-> dark` switch powered by `document.startViewTransition()` (`180ms ease-out`, reduced-motion fallback), available in TopNav when signed out and inside Profile Menu/Sidebar when signed in.
- **Brand Identity:** Minimal 3-stumps + flying coral bail SVG mark with two-tone `Krik` / `buzz` wordmark (`app-shell.tsx`), mirrored in `public/icons/icon.svg`, `icon-maskable.svg`, generated PWA PNGs, and `favicon.ico`.
- **Flags & Stadium Media:** Offline inline 3:2 SVG team flags (`team-flag.tsx`) and 6 optimized `800x450` progressive stadium JPG backdrops (`lib/match-media.ts`).

### Navigation, Profile & Hot-Loaded Avatars
- **Desktop (`lg+`):** Top nav labeled **`Live` · `Matches` · `Leaderboard`**. `Live` shows hero scoreboard, Recent Overs, `Commentary | Scorecard` toggle, and sticky right rail (`Predictions` + `Chat | Ask AI`).
- **Mobile / PWA (`< lg`):** Pinned compact expandable score strip on secondary tabs + floating 4-tab pill bar (**`Live` · `Predict` · `Chat` · `Ask`**; red Live icon/label on blue pill when active).
- **Profile Surface (`profile-menu.tsx`):** Rendered via `createPortal(..., document.body)` matching active viewport via `matchMedia("(min-width: 1024px)")` (single mounted surface, zero duplicate DOM IDs):
  - Mobile: full-height right-side slide-over sidebar with body-scroll lock and GPU-accelerated `x: "100%" -> 0` spring slide.
  - Desktop: anchored popover callout with crisp scale-fade.
  - Controls: Edit Profile (name + 3x2 avatar picker), Dark Mode switch, Sound Effects switch, Sign out.
- **Numeric Hot-Loaded Avatars:** 5 preloaded `256x256` cartoon avatars (`1..5`: Striker, Captain, Spinner, Pacer, Superfan) + Initials option. Preloaded on boot in `sw-register.tsx`; API/WS transmit only lightweight numeric codes (`1..5`).

### Motion & Interaction Engineering
- Wrapped globally in `<MotionConfig reducedMotion="user">` (`motion-provider.tsx`) with shared physics tokens (`apps/web/lib/motion.ts`).
- **Liquid `StretchPill` (`components/ui/stretch-pill.tsx`):** Two-speed spring indicator (`SPRING_STRETCH_LEAD` vs `SPRING_STRETCH_TRAIL`) animating independent `left` and `right` bounds so rounded pill caps never distort, plus distance-scaled vertical squash while gliding. Used across mobile nav, desktop nav underline, `SegmentedTabs`, innings switcher, commentary filter, prediction buckets, and auth mode toggle.
- **Instant Live Tab Switching:** Mobile Live tab panel stays mounted (`hidden`/`block`), `buildOverGroups`/filters are memoized, and historical ball rows/chips skip mount entrance animations so switching back to `Live` is instantaneous.
- **Live Chat (`fan-chat.tsx`):**
  - Discord-style author grouping (2-min window), optimistic greyed-out `sending...` rows, red failed rows with dismiss `x`.
  - **True 5-slot sliding-window quota ring** around Send matching backend `5 / 10s`: fixed slot positions (`0..4`) with `260ms` cubic-out draw-in, smooth 10s drain + tail fade, blue (`1..3`) -> amber (`4`) -> red lock with numeric countdown (`5`), plus HTTP `429` `Retry-After` synchronization.
  - Inner-container scroll memory (never calls `scrollIntoView()` on the page window).
- **Ask AI (`ask-match-panel.tsx`):**
  - Immediate optimistic user bubble + `AiThinkingBubble` (rotating 4-point sparkle halo, cycling shimmering phrases, travelling light sheen, breathing dots).
  - State lifted to `MatchCentre` and backed by `sessionStorage` (`krikbuzz_ask_history_v1`, max 20 turns/match, hydrated post-mount, cleared on sign-out or `Clear` button). Survives tab switches, mid-request waits, and page refreshes.
  - Inner-container scroll memory matching Chat.
- **Per-tab mobile window scroll memory** in `match-centre.tsx` preserves reading position across `Live`, `Predict`, `Chat`, and `Ask`.

### Sound Design (`apps/web/lib/sound.ts`)
- Zero-dependency **Web Audio API** synthesizer (0 KB external audio downloads, 0 B added to Serwist precache, works 100% offline).
- Global first-gesture listener unlocks `AudioContext` seamlessly; explicit mute state persists in `localStorage` (`krikbuzz_sound_muted`) with toggles in Profile Menu/Sidebar (signed-in) and TopNav (signed-out).
- Live cues (fresh incoming balls only, never initial load/replay bursts): `wicket`, `six`, `four`, `over_complete`.
- UI cues: `prediction_lock`, `prediction_exact` (`+10`), `prediction_adjacent` (`+3`; `0` miss silent), `chat_send`, `chat_rate_limit`, `ask_reply`, `theme_switch`, `toggle_on`.

### Offline PWA Recovery
- Built with Serwist (`apps/web/app/sw.ts`, precached assets & shell).
- Caches last scoreboard snapshot locally; offline mode cleanly degrades to read-only (disabling predictions, chat, and Ask AI writes with clear status banners) and catches up via `/ws?since=<seq>` upon reconnect.

---

## 9. Testing, Build & Deployment

- **Package manager:** `pnpm` workspaces + Turborepo (never npm/yarn). ESM only (`"type": "module"`, `.js` extensions on relative TS imports in `apps/api`).
- **Key scripts:**
  - `pnpm dev`: runs web (`:3000`) and api (`:3001`)
  - `pnpm lint` / `pnpm build`: ESLint flat config + Next.js Turbopack + `tsc`
  - `pnpm exec vitest run tests/stage-2-visual-foundation/ tests/stage-6.5-polish-and-ux/`
  - `pnpm exec vitest run tests/stage-5-ai-integration/` (mocked, zero paid AI spend)
- **Production deployment:** GitHub Actions -> GHCR -> Docker Compose on AWS EC2 (`t3a.medium`, `ap-south-1`) behind Caddy HTTPS with automated PostgreSQL backup script (`scripts/backup-prod-db.sh`).

---

## 10. Key Reference Docs

- [specs/00-constitution.md](./specs/00-constitution.md)
- [specs/01-product/product-brief.md](./specs/01-product/product-brief.md)
- [specs/01-product/requirements.md](./specs/01-product/requirements.md)
- [specs/03-architecture/api-contracts.md](./specs/03-architecture/api-contracts.md)
- [specs/03-architecture/ai-strategy.md](./specs/03-architecture/ai-strategy.md)
- [specs/03-architecture/realtime-contracts.md](./specs/03-architecture/realtime-contracts.md)
- [specs/05-stage-5-ai-integration/spec.md](./specs/05-stage-5-ai-integration/spec.md)
- [specs/07-stage-6.5-polish-and-ux/spec.md](./specs/07-stage-6.5-polish-and-ux/spec.md)
- [specs/08-stage-7-evaluation-hardening/spec.md](./specs/08-stage-7-evaluation-hardening/spec.md)
