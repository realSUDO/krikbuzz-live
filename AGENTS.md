<!-- BEGIN:project-context -->

## Project: krikbuzz-live

pnpm workspaces + Turborepo. **Always use `pnpm`** — never npm or yarn.

**Structure**
```
apps/web        @krikbuzz/web    Next.js 16, App Router, Tailwind, Turbopack  :3000
apps/api        @krikbuzz/api    Express 4, TypeScript, tsx watch              :3001
packages/shared @krikbuzz/shared Shared TS contracts — source-only, no build
specs/                           Engineering and product docs
```

**Specs layout**
```
specs/00-constitution.md          Non-negotiable engineering and product principles
specs/01-product/
  product-brief.md                What Krikbuzz is, who it's for, what we're building
  requirements.md                 Features, constraints, acceptance criteria
  user-flows.md                   How users interact with the product
specs/<feature-or-phase>/
  spec.md                         What to build and why (requirements, decisions)
  plan.md                         How to build it (tasks, sequence, open questions)
```
Read `specs/01-product/` first on any new feature. For a specific feature or phase, read its `spec.md` then `plan.md` before writing code.

**Commit style** 
git commit -m "[FEAT/FIX/CHORE/etc]: message"


**Commands** (all from repo root)
```
pnpm dev                          dev all apps
pnpm --filter @krikbuzz/web dev   dev one app
pnpm build / lint / install
pnpm setup:env                    seed root .env from .env.example
pnpm --filter @krikbuzz/api add <pkg>
```

**Conventions**
- Next.js docs: `apps/web/node_modules/next/dist/docs/` — read before writing Next.js code.
- `@krikbuzz/shared` resolves via `paths` in each app's `tsconfig.json` — no build step needed.
- ESLint flat config (`eslint.config.mjs`) in all packages — no `.eslintrc.*`.
- **ES modules only** (`"type": "module"` in all `package.json` files) — no CommonJS (`require`, `module.exports`, `exports.*`, `.cjs`, or `"module": "commonjs"`). In `apps/api` (`NodeNext`), use `.js` extensions on relative TS imports.
- Shared root `.env` is gitignored and seeded from `.env.example` via `pnpm setup:env` (symlinked as `apps/web/.env` and `apps/api/.env`). Never commit secrets.
- Read `specs/` before implementing features.

<!-- END:project-context -->

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->
