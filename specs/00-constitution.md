# Krikbuzz Live — Engineering Constitution

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../brief.md)  
**Scope:** Monorepo (`apps/web`, `apps/api`, `packages/shared`, `specs/`)

This constitution establishes the non-negotiable engineering principles, confirmed architectural decisions, and repository conventions for Krikbuzz Live. All subsequent specs, architecture documents, API contracts, and implementations must conform to this document.

> **Change Rule:** Principles marked **Confirmed (`DEC-*`)** reflect decisions established in `brief.md` or verified in the repository. Do not silently contradict them during implementation; propose an explicit revision to this constitution before changing any invariant.

---

## 1. Confirmed Architectural & Engineering Principles

| ID | Principle | Rule | Source |
| :--- | :--- | :--- | :--- |
| **P1** | **PostgreSQL Is Authoritative** | PostgreSQL is the single source of truth for all durable domain state (users, auth records, matches, innings, players, deliveries, predictions, leaderboard data, chat messages, AI commentary, simulation control records, AI jobs). In-memory process state and Valkey must never be treated as authoritative records. | `DEC-01` (`brief.md` §4.6, §6.5) |
| **P2** | **Valkey Handles Pub/Sub Only** | Valkey acts as the ephemeral distribution layer (Pub/Sub) for fanning out committed events across processes/instances. Losing a Valkey message must never cause permanent data loss because PostgreSQL holds the committed record. | `DEC-02` (`brief.md` §4.3, §4.6, §6.1) |
| **P3** | **Persist Before Broadcast** | Every delivery (and any state transition tied to it) must be durably committed to PostgreSQL **before** it is published to Valkey or broadcast to clients. Failed writes must never be broadcast. | `DEC-03` (`brief.md` §6.1) |
| **P4** | **Single Active Simulator per Match** | At most one active simulator may generate and persist deliveries for a given match at any time. Exclusivity must be enforced persistently via a PostgreSQL-backed lock or lease — never process-local flags alone. | `DEC-04` (`brief.md` §4.4, §6.3, §7) |
| **P5** | **AI Never Blocks Live Broadcasts** | AI commentary generation, Ask the Match processing, and other async AI jobs must never block the delivery persistence and broadcast pipeline. Slow, delayed, or failing AI providers must not delay or halt live ball delivery. | `DEC-05` (`brief.md` §2, §6.4, §8.1) |
| **P6** | **Sequence-Based Reconnection** | Every delivery receives a monotonically increasing integer `seq` per match. Reconnecting clients provide their last processed `since=<seq>`; the backend replays all missed deliveries from PostgreSQL in order before streaming live events, with zero gaps or duplicates. | `DEC-06` (`brief.md` §6.2, §12 M3) |
| **P7** | **Shared TypeScript Contracts** | Request, response, domain, and real-time event contracts shared between `apps/web` and `apps/api` belong in `@krikbuzz/shared` (`packages/shared/src/`). `@krikbuzz/shared` remains source-only and resolves via TypeScript `paths` without a build step. | `DEC-07` (`brief.md` §5, `AGENTS.md`) |
| **P8** | **Explicit Auth & Role Boundaries** | Read-only live match viewing is open to anonymous users. Mutating/user-attributed actions (predictions, chat) require bearer-token authentication. Admin simulation controls require `admin` role enforced server-side. Better Auth backs auth, with compatibility endpoints matching the evaluator contract. | `DEC-08` (`brief.md` §12 M1) |
| **P9** | **Grounded AI & Measurable Cost** | AI commentary uses delivery data only and is persisted once (never regenerated on refresh). Ask the Match builds a bounded PostgreSQL context (never full match history), never invents statistics, and refuses unsupported questions. Chat moderation runs before persistence/broadcast and rejects abusive messages with HTTP `422`. Token usage, job counts, and estimated spend are tracked. | `DEC-09` (`brief.md` §8, §12 M5–M6) |
| **P10** | **Boundary Validation & Secret Hygiene** | Validate all untrusted inputs (HTTP bodies, query params, WebSocket params, chat text, questions) on the server. Keep secrets strictly in the gitignored root `.env` (seeded from `.env.example` by `pnpm setup:env`) or deployment environment variables. Never commit secrets. | `DEC-10` (`AGENTS.md`, `brief.md` §11) |
| **P11** | **Mobile-First, Broadcast Editorial & Resilient UX** | Design with the **Dual-Theme Broadcast Editorial** visual direction: light editorial daylight theme (`#FAFBFD` / `#FFFFFF`, deep slate-blue `#0F4C81` accent) and unified blue-slate dark theme (`#0F1419` / `#182028`, calm sky-blue `#60A5FA` accent, emerald `#34D399` live indicator), with red strictly reserved for wickets/destructive states and tabular numerals for scores/stats. Prioritize mobile usability, explicit `Live`/`Reconnecting`/`Offline`/`Stale` states, loading/empty/error states, and basic keyboard/screen-reader accessibility. *(Revised from initial green-black baseline by owner approval.)* | `DEC-11` (`brief.md` §9, §10, §12 M7) |
| **P12** | **Monorepo & Tooling Discipline** | Use **`pnpm` exclusively** (never `npm` or `yarn`). Use ESLint flat config (`eslint.config.mjs`) across all packages (no `.eslintrc.*`). Read `apps/web/node_modules/next/dist/docs/` before writing Next.js 16 code. Keep `AGENTS.md` Next.js blocks intact. | `DEC-12` (`AGENTS.md`, `brief.md` §5) |
| **P13** | **Simple Single-EC2 Initial Infrastructure** | Start production on a single AWS EC2 `t3a.medium` (`ap-south-1`, 30 GB gp3) with Docker Compose (`web`, `api`, `worker`, `postgres`, `valkey`, `caddy`). Build images in GitHub Actions and push to GHCR. Keep PostgreSQL and Valkey private. Do not introduce RDS, ElastiCache, Kubernetes, NAT Gateway, or ALB initially. | `DEC-13` (`brief.md` §11) |
| **P14** | **Spec-First Honesty & Contract Fidelity** | Read `specs/` before implementing features. Preserve all evaluator-facing REST and WebSocket contracts verbatim. Always distinguish **Confirmed (`DEC-*`)**, **Provisional/Working (`ASM-*`)**, and **Open (`UQ-*`)** items. Do not invent undocumented guarantees or fake cost savings (e.g., verify prompt cache hits before claiming savings). | `DEC-14` (`brief.md` §8.1, §12, §15) |

---

## 2. Technology Stack Baseline

Established in `brief.md` §5:

| Layer | Choice |
| :--- | :--- |
| Monorepo | pnpm workspaces + Turborepo |
| Frontend | Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui primitives |
| Backend | Express 4 + TypeScript (`ts-node-dev` in dev) |
| Database / ORM | PostgreSQL + Drizzle ORM (`drizzle-kit` for schema/migrations) |
| Auth | Better Auth + evaluator-compatible bearer token endpoints |
| Realtime | Raw WebSocket (`ws`) at `/ws` — see [`realtime-contracts.md`](./03-architecture/realtime-contracts.md) for Socket.IO spike & freeze |
| Pub/Sub | Valkey |
| AI Gateway / Model | AICredits; commentary model `Mistral 5 Nano` (provisional — confirm billing/availability before Stage 5) |
| PWA | Next.js web manifest + Serwist |
| Deployment | Docker + Docker Compose, Caddy, GHCR, GitHub Actions, AWS EC2 (`ap-south-1`) |

---

## 3. Specification Layout

```text
specs/
├── 00-constitution.md                   # This document (principles, stack, quality gates)
├── 01-product/
│   ├── product-brief.md                 # Vision, personas, MVP scope, DEC/ASM/UQ registry
│   ├── requirements.md                  # Testable FR-* & NFR-* mapped to M1–M7
│   └── user-flows.md                    # Mohan's journey + UF-01..UF-07
├── 02-domain/
│   └── cricket-domain.md                # Glossary, cricket rules, extras/wickets, innings, predictions
└── 03-architecture/
    ├── database-and-erd.md              # Conceptual Mermaid ER diagram + PostgreSQL/Drizzle schema
    ├── api-contracts.md                 # REST API contracts (evaluator + internal)
    ├── realtime-contracts.md            # /ws contract, replay protocol, Valkey Pub/Sub, spike decision
    ├── auth-and-roles.md                # Better Auth, bearer tokens, roles, RBAC
    ├── simulation-lifecycle.md          # AUTO/ALWAYS/MANUAL modes, DB lease, single simulator
    ├── ai-strategy.md                   # Commentary batching, Ask the Match, moderation 422, costs
    └── testing-and-deployment.md        # Testing matrix, CI/CD, EC2 topology, 3 walkthrough Qs
```

---

## 4. Engineering Quality Gates

Before accepting any implementation slice:

1. **Workspace checks:** `pnpm lint` and `pnpm build` pass across affected workspaces.
2. **Contract integrity:** API payloads and WebSocket frames match `@krikbuzz/shared` types and evaluator contract in `brief.md` §12.
3. **Invariant verification:** Automated tests verify:
   - persist-before-broadcast ordering (failed DB write emits zero events),
   - single active simulator enforcement under concurrent starts,
   - AI latency/failure isolation (live feed continues unaffected),
   - sequence-based reconnect replay without gaps or duplicates,
   - cricket scoring rules (legal balls only for overs, extras, wickets, innings transitions),
   - prediction locking, duplicate prevention, and 10/3 point scoring,
   - chat rate limit (5 per 10 s) and AI moderation HTTP `422` rejection.
4. **Authorization verification:** Unauthenticated requests to gated endpoints return `401`; non-admin requests to admin endpoints return `403`.
5. **Secret hygiene:** No secrets or `.env.local` contents committed.

---

## 5. Status Taxonomy

- **Confirmed (`DEC-*`):** Explicitly decided in `brief.md` or verified in the repository.
- **Assumption / Provisional (`ASM-*`):** Working default or provisional choice to validate during implementation.
- **Unresolved Question (`UQ-*`):** Remaining minor/open detail not fully specified in `brief.md`.
- **Requirement IDs:** `FR-XX` (functional), `NFR-XX` (non-functional), `UF-XX` (user flow), `M1–M7` (mandatory evaluator features), `G1–G2` (good-to-have).
