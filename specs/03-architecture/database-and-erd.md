# Krikbuzz Live — Conceptual ER Diagram & Database Schema

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md)  
**ORM / Database:** Drizzle ORM + PostgreSQL (`pg`)

---

## 1. Conceptual ER Diagram

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : has
    USERS ||--o{ ACCOUNTS : has
    USERS ||--o{ PREDICTIONS : places
    USERS ||--o{ CHAT_MESSAGES : posts
    USERS ||--o{ AI_JOBS : triggers

    MATCHES ||--o{ INNINGS : contains
    MATCHES ||--o{ PLAYERS : rosters
    MATCHES ||--o{ DELIVERIES : records
    MATCHES ||--o{ PREDICTIONS : hosts
    MATCHES ||--o{ CHAT_MESSAGES : hosts
    MATCHES ||--|| SIMULATION_CONTROLS : controlled_by
    MATCHES ||--o{ AI_JOBS : tracks

    INNINGS ||--o{ DELIVERIES : contains
    PLAYERS ||--o{ DELIVERIES : bats_or_bowls
    DELIVERIES ||--o| AI_COMMENTARY : described_by
```

---

## 2. Schema Design Principles

1. **PostgreSQL is authoritative (`DEC-01`):** Every match event, auth record, prediction, moderated chat message, AI job, commentary line, and simulation lease lives in PostgreSQL.
2. **Idempotency & Integrity by Constraint:**
   - `UNIQUE (match_id, seq)` on `deliveries` prevents duplicate/forked ball sequences.
   - `UNIQUE (match_id, innings, over, user_id)` on `predictions` prevents duplicate predictions per fan per over under concurrent requests.
   - `UNIQUE (delivery_id)` on `ai_commentary` guarantees at most one generated commentary line per delivery (never regenerated on refresh).
   - `PRIMARY KEY (match_id)` on `simulation_controls` anchors the single-simulator lease per match.
3. **Better Auth Compatibility:** `users`, `sessions`, `accounts`, and `verifications` follow Better Auth's core schema fields with an added `role` (`'fan' | 'admin'`) column.
4. **Match IDs:** `matches.id` is `text` (so the evaluator-compatible `demo` match uses slug/ID `'demo'`, and generated matches can use UUID strings).

---

## 3. Table Specifications (Drizzle / PostgreSQL)

### 3.1 Auth Tables (Better Auth + Role)

| Table | Key Columns | Constraints / Notes |
| :--- | :--- | :--- |
| `users` | `id text PK`, `name text NOT NULL`, `email text NOT NULL UNIQUE`, `email_verified boolean NOT NULL DEFAULT false`, `image text`, `role text NOT NULL DEFAULT 'fan'`, `created_at timestamptz`, `updated_at timestamptz` | `CHECK (role IN ('fan', 'admin'))`. Public endpoints never expose `email`. |
| `sessions` | `id text PK`, `user_id text NOT NULL FK → users(id)`, `token text NOT NULL UNIQUE`, `expires_at timestamptz NOT NULL`, `ip_address text`, `user_agent text`, `created_at timestamptz`, `updated_at timestamptz` | Index on `user_id`, `token`. Used for bearer-token lookup. |
| `accounts` | `id text PK`, `account_id text NOT NULL`, `provider_id text NOT NULL`, `user_id text NOT NULL FK → users(id)`, `password text`, `access_token text`, `refresh_token text`, `id_token text`, `expires_at timestamptz`, `created_at timestamptz`, `updated_at timestamptz` | Stores hashed password for credential provider (`scrypt`/`bcrypt` via Better Auth). |
| `verifications` | `id text PK`, `identifier text NOT NULL`, `value text NOT NULL`, `expires_at timestamptz NOT NULL`, `created_at timestamptz`, `updated_at timestamptz` | Standard Better Auth verification tokens. |

### 3.2 Core Cricket Domain Tables

#### `matches`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `text PK` | e.g., `'demo'` |
| `title` | `text NOT NULL` | e.g., `'IND vs AUS — Live T20'` |
| `team_a_name` / `team_a_code` | `text NOT NULL` | e.g., `'India'` / `'IND'` |
| `team_b_name` / `team_b_code` | `text NOT NULL` | e.g., `'Australia'` / `'AUS'` |
| `format` | `text NOT NULL DEFAULT 'T20'` | `'T20'`, `'ODI'`, `'DEMO'` |
| `max_overs` | `integer NOT NULL DEFAULT 20` | Legal overs per innings |
| `status` | `text NOT NULL DEFAULT 'scheduled'` | `'scheduled' \| 'live' \| 'innings_break' \| 'completed'` |
| `current_innings` | `integer NOT NULL DEFAULT 1` | `1` or `2` |
| `last_seq` | `integer NOT NULL DEFAULT 0` | Denormalized highest committed `deliveries.seq` |
| `target` | `integer` | Set when innings 1 completes (`inn1 + 1`) |
| `result_summary` | `text` | Populated on completion |
| `created_at` / `updated_at` | `timestamptz NOT NULL` | |

#### `innings`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `text PK` | e.g., `'demo:1'`, `'demo:2'` |
| `match_id` | `text NOT NULL FK → matches(id)` | `UNIQUE (match_id, number)` |
| `number` | `integer NOT NULL` | `1` or `2` |
| `batting_team_code` | `text NOT NULL` | |
| `bowling_team_code` | `text NOT NULL` | |
| `total_runs` | `integer NOT NULL DEFAULT 0` | Authoritative committed total |
| `wickets` | `integer NOT NULL DEFAULT 0` | `0..10` |
| `legal_balls` | `integer NOT NULL DEFAULT 0` | Legal deliveries only (`overs = floor/mod 6`) |
| `extras_wide` / `extras_no_ball` / `extras_bye` / `extras_leg_bye` | `integer NOT NULL DEFAULT 0` | Breakdown |
| `status` | `text NOT NULL DEFAULT 'pending'` | `'pending' \| 'in_progress' \| 'completed'` |
| `summary_highlights` | `jsonb` | Optional G2 3-highlight AI innings summary |

#### `players`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `text PK` | |
| `match_id` | `text NOT NULL FK → matches(id)` | |
| `team_code` | `text NOT NULL` | |
| `name` | `text NOT NULL` | |
| `role` | `text NOT NULL` | `'batter' \| 'bowler' \| 'all_rounder' \| 'keeper'` |
| `batting_order` | `integer NOT NULL` | `1..11` |

#### `deliveries`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `text PK` | UUID or `${match_id}:${seq}` |
| `match_id` | `text NOT NULL FK → matches(id)` | |
| `innings_id` | `text NOT NULL FK → innings(id)` | |
| `seq` | `integer NOT NULL` | **Monotonic integer per match (`UNIQUE (match_id, seq)`)** |
| `innings_number` | `integer NOT NULL` | `1` or `2` |
| `over_number` | `integer NOT NULL` | 1-indexed (`1..max_overs`) |
| `ball_in_over` | `integer NOT NULL` | Legal ball position (`1..6`); repeats on extras |
| `is_legal` | `boolean NOT NULL` | `false` for `wide` and `no_ball` |
| `striker_id` | `text NOT NULL FK → players(id)` | |
| `non_striker_id` | `text NOT NULL FK → players(id)` | |
| `bowler_id` | `text NOT NULL FK → players(id)` | |
| `batter_runs` | `integer NOT NULL DEFAULT 0` | Runs off bat |
| `extra_type` | `text NOT NULL DEFAULT 'none'` | `'none' \| 'wide' \| 'no_ball' \| 'bye' \| 'leg_bye'` |
| `extra_runs` | `integer NOT NULL DEFAULT 0` | Total extra runs on this ball |
| `total_runs` | `integer NOT NULL DEFAULT 0` | `batter_runs + extra_runs` |
| `is_wicket` | `boolean NOT NULL DEFAULT false` | |
| `wicket_type` | `text` | `'bowled' \| 'caught' \| 'lbw' \| 'stumped' \| 'run_out' \| 'hit_wicket'` |
| `dismissed_player_id` | `text FK → players(id)` | Nullable |
| `display_label` | `text NOT NULL` | e.g., `'4'`, `'W'`, `'1wd'`, `'•'` |
| `snapshot_runs` | `integer NOT NULL` | Cumulative innings runs after this ball |
| `snapshot_wickets` | `integer NOT NULL` | Cumulative innings wickets after this ball |
| `snapshot_legal_balls` | `integer NOT NULL` | Cumulative legal balls after this ball |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

**Critical Index:** `CREATE UNIQUE INDEX idx_deliveries_match_seq ON deliveries (match_id, seq);`  
**Over Query Index:** `CREATE INDEX idx_deliveries_match_innings_over ON deliveries (match_id, innings_number, over_number);`

### 3.3 Engagement Tables (`M4`, `M5`)

#### `predictions`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `text PK` | |
| `match_id` | `text NOT NULL FK → matches(id)` | |
| `user_id` | `text NOT NULL FK → users(id)` | |
| `innings` | `integer NOT NULL` | `1` or `2` |
| `over` | `integer NOT NULL` | 1-indexed target over |
| `bucket` | `text NOT NULL` | `'0-5' \| '6-10' \| '11+'` |
| `actual_runs` | `integer` | Set on settlement |
| `actual_bucket` | `text` | Set on settlement |
| `points_awarded` | `integer` | `10`, `3`, or `0` |
| `settled_at` | `timestamptz` | Null while pending |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

**Critical Constraint:** `UNIQUE (match_id, innings, over, user_id)`

#### `chat_messages`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `text PK` | |
| `match_id` | `text NOT NULL FK → matches(id)` | |
| `user_id` | `text NOT NULL FK → users(id)` | |
| `display_name` | `text NOT NULL` | Snapshot at send time (no email!) |
| `text` | `text NOT NULL` | **Only persisted after AI moderation passes** |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

**Index:** `CREATE INDEX idx_chat_match_created ON chat_messages (match_id, created_at DESC);`

### 3.4 AI & Simulation Control Tables

#### `ai_commentary`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `text PK` | |
| `delivery_id` | `text NOT NULL UNIQUE FK → deliveries(id)` | Ensures 1 line per delivery, never regenerated |
| `match_id` | `text NOT NULL FK → matches(id)` | |
| `seq` | `integer NOT NULL` | Matches `deliveries.seq` |
| `line` | `text NOT NULL` | One-line commentary |
| `model` | `text NOT NULL` | Model ID used |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

#### `ai_jobs`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `text PK` | |
| `match_id` | `text NOT NULL FK → matches(id)` | |
| `user_id` | `text FK → users(id)` | Nullable (set for `ask` / `moderation`) |
| `kind` | `text NOT NULL` | `'commentary_batch' \| 'ask' \| 'moderation' \| 'innings_summary'` |
| `status` | `text NOT NULL DEFAULT 'queued'` | `'queued' \| 'running' \| 'completed' \| 'failed'` |
| `payload` | `jsonb NOT NULL` | e.g., delivery IDs or metadata (never raw secrets) |
| `model` | `text` | |
| `input_tokens` | `integer NOT NULL DEFAULT 0` | |
| `output_tokens` | `integer NOT NULL DEFAULT 0` | |
| `estimated_cost_usd` | `numeric(12, 6) NOT NULL DEFAULT 0` | Computed from pricing config |
| `error_message` | `text` | Populated on failure |
| `attempts` | `integer NOT NULL DEFAULT 0` | |
| `created_at` / `completed_at` | `timestamptz` | |

#### `simulation_controls`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `match_id` | `text PK FK → matches(id)` | Anchors single-simulator lock |
| `mode` | `text NOT NULL DEFAULT 'MANUAL'` | `'AUTO' \| 'ALWAYS' \| 'MANUAL'` |
| `is_running` | `boolean NOT NULL DEFAULT false` | Desired/active run state |
| `interval_ms` | `integer NOT NULL DEFAULT 2500` | Demo requires `<= 3000` (≥1 ball / 3 s) |
| `lease_owner` | `text` | Unique process/instance ID holding lease |
| `lease_expires_at` | `timestamptz` | Renewed on heartbeat |
| `started_at` | `timestamptz` | For uptime calculation |
| `last_viewer_at` | `timestamptz` | For `AUTO` 20-minute idle shutdown |
| `last_error` | `text` | Last simulator error |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` | |

---

## 4. Stage 1 Starter Schema vs Full Stage 3 Migrations

In Stage 1.4, `apps/api/src/db/schema.ts` configures Drizzle ORM and exports the initial core tables (`matches`, `innings`, `deliveries`, `simulation_controls`) plus a clean PostgreSQL connection pool wired to `DATABASE_URL`. Remaining domain, auth, engagement, and AI tables are added progressively in Stages 3–5 via `drizzle-kit` migrations, following this specification verbatim.
