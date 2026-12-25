# Krikbuzz Live — Phase Tests

Automated tests are organized by development stage using Node's built-in `node:test` runner and `tsx` for TypeScript modules (zero extra test-framework dependencies).

## Structure

```text
tests/
├── stage-1-foundation/           # Monorepo, ESM, specs, Drizzle schema/migration, frozen /ws protocol
├── stage-2-visual-foundation/    # Broadcast editorial tokens, mock cricket math, UI/a11y/offline rules
├── stage-3-live-engine/          # (Upcoming) Simulator, persist-before-broadcast, replay, lease tests
├── stage-4-auth-and-interaction/ # (Upcoming) Better Auth, RBAC, predictions, leaderboard, chat
├── stage-5-ai-integration/       # (Upcoming) Commentary batching, Ask grounding, moderation 422
├── stage-6-pwa-and-deployment/   # (Upcoming) Manifest, offline cache policy, compose config
└── stage-7-evaluation-hardening/ # (Upcoming) Full contract, 50-client WS load, concurrency suite
```

## Commands

Run from the repository root:

```bash
pnpm test              # Run all phase test suites
pnpm test:stage1       # Stage 1 — Project Foundation
pnpm test:stage2       # Stage 2 — Visual Product Foundation
pnpm test stage-1      # Any matching folder prefix via scripts/run-tests.mjs
```

## Conventions

- **ES modules only** (`*.test.mjs` for Node checks, `*.test.ts` when importing app TypeScript modules).
- Keep unit and static tests deterministic and runnable offline with no external services required.
- Add each new stage's tests inside `tests/stage-<n>-<slug>/` as soon as the stage spec is written.
