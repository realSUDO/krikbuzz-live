# Krikbuzz Live — Authentication & Role Requirements

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md) §5, §12 M1

---

## 1. Authentication Stack

- **Underlying engine:** **Better Auth** using Drizzle adapter over PostgreSQL (`users`, `sessions`, `accounts`, `verifications`).
- **Password hashing:** Handled by Better Auth (salted modern hash, never plaintext or reversible encryption).
- **Transport:** **Bearer tokens** (`Authorization: Bearer <token>`) as required by the evaluator contract. Better Auth's bearer plugin maps incoming bearer tokens directly to rows in PostgreSQL `sessions` (checking `expires_at > now()`).
- **Evaluator compatibility routes:** Express wraps Better Auth actions behind the exact evaluator contract:
  - `POST /api/auth/signup` (`{ email, password, name }`) → `{ token, user }`
  - `POST /api/auth/login` (`{ email, password }`) → `{ token, user }`
- **Client storage:** Web client stores token safely in client session state (plus Better Auth cookie if desired for same-origin web) and never exposes signing secrets or raw password hashes.

---

## 2. Roles & Authorization Matrix

Two roles exist (`CHECK (role IN ('fan', 'admin'))`):
- **`fan`** — default role assigned to every self-registered account. Any `role` field sent in `/api/auth/signup` request body is **ignored**.
- **`admin`** — provisioned exclusively server-side (via idempotent seed script reading `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env.local` or deployment secrets — never via public signup).

| Endpoint / Action | Anonymous | `fan` | `admin` |
| :--- | :---: | :---: | :---: |
| `GET /api/health` | Allow | Allow | Allow |
| `GET /api/matches`, `GET /api/matches/:id`, `/scorecard`, `/balls`, `/leaderboard` | Allow | Allow | Allow |
| `GET /api/matches/:id/chat` | Allow (`ASM-06`) | Allow | Allow |
| `WS /ws?matchId=<id>&since=<seq>` | Allow | Allow | Allow |
| `POST /api/matches/:id/predictions` | `401` | Allow | Allow |
| `GET /api/matches/:id/predictions/me` | `401` | Allow | Allow |
| `POST /api/matches/:id/chat` | `401` | Allow (5/10s + mod) | Allow (5/10s + mod) |
| `POST /api/matches/:id/ask` | `401` (`ASM-02`) | Allow | Allow |
| `POST /api/matches/:id/simulate` | `401` | **`403`** | Allow |
| `GET /api/admin/matches/:id/status` | `401` | **`403`** | Allow |

---

## 3. Server-Side Enforcement Middleware

Every protected Express route uses explicit middleware:
1. **`requireAuth`:**
   - Reads `Authorization: Bearer <token>`.
   - Validates session against Better Auth / PostgreSQL `sessions` (`expires_at > now()`).
   - Attaches `req.user = { id, name, email, role }`.
   - Returns `401 Unauthorized` on missing, malformed, or expired token.
2. **`requireRole('admin')`:**
   - Runs after `requireAuth`.
   - Checks `req.user.role === 'admin'`.
   - Returns `403 Forbidden` otherwise.

**Rule:** UI hiding of admin controls is purely UX convenience — authorization is **always** enforced on the API server (`DEC-08`).

---

## 4. Security Hygiene

- Secrets (`BETTER_AUTH_SECRET`, `ADMIN_PASSWORD`, `DATABASE_URL`, `AICREDITS_API_KEY`) live only in gitignored `.env.local` or deployment environment variables.
- Never log bearer tokens, passwords, or auth headers.
- Invalid login always returns a generic `401` error (`"Invalid email or password"`) without leaking whether the email exists.
- Public endpoints (`leaderboard`, `chat`, WebSocket `chat` frames) never include `email`.
