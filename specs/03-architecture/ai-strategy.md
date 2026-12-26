# Krikbuzz Live — AI Workload & Cost Strategy

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md) §5, §8, §12 M5–M6  
**Gateway:** AICredits  
**Commentary Model:** `meta/muse-ember-1.1` *(primary, `reasoning: { effort: "minimal" }`)* + `openai/gpt-6-luna` *(configurable fallback — see `specs/05-stage-5-ai-integration/spec.md` `DEC-05-10`)*

---

## 1. Three Distinct AI Workloads

| Workload | Trigger | Blocking? | Persistence | Key Guardrail |
| :--- | :--- | :---: | :--- | :--- |
| **1. AI Commentary** | New delivery committed | **No** (async worker) | `ai_commentary` (1 line per `delivery_id`) | Uses **delivery data only**; never regenerated on refresh |
| **2. Ask the Match** | `POST /api/matches/:id/ask` | HTTP request only (never blocks live feed!) | `ai_jobs` usage record | **Bounded PostgreSQL context**; never invents stats; refuses unsupported Qs |
| **3. Chat Moderation** | `POST /api/matches/:id/chat` | Pre-persist gate (HTTP only) | `ai_jobs` usage record (message stored **only if allowed**) | Rejects abusive content with **HTTP `422`**, never persists or broadcasts |

*(Optional G2: AI Innings Summary — 3 highlights triggered once when an innings ends.)*

---

## 2. AI Commentary Pipeline (Batched & Non-Blocking)

```text
1. Delivery commits to PostgreSQL
2. Live { type: "ball", seq } broadcasts to Valkey/WS immediately (zero AI wait!)
3. Delivery ID is queued for commentary worker
4. Worker flushes batch when:
   - batch size reaches 3 deliveries (initial setting per brief.md §8.1), OR
   - max waiting interval elapses (e.g., 5 seconds, configurable via env)
5. Worker calls AICredits with structured delivery data ONLY for those deliveries
6. Worker persists each 1-line commentary to ai_commentary (UNIQUE delivery_id)
7. Worker publishes { type: "commentary", seq, line } to Valkey
8. Frontend updates delivery row in place
```

### Cost & Reliability Rules
- **Never regenerate on page refresh:** Feed reads join `deliveries` + `ai_commentary` directly from PostgreSQL.
- **No prompt-caching assumptions:** Prompt caching may be benchmarked in Stage 5, but cost savings must **not** be claimed until actual cache-hit metrics are verified (`brief.md` §8.1).
- **Graceful failure:** On timeout or error, log error in `ai_jobs`, retry up to a small bounded limit (e.g., 2 retries with backoff), and leave factual delivery visible without blocking the simulator.
- **Strict grounding with broadcast flavor:** Prompt passes exact delivery fields (batter, bowler, batterRuns, extraType, extraRuns, wicketType, score snapshot, overs) plus dynamic rolling context (`phase`: `powerplay` / `middle` / `death`, `streakHint` for dot/boundary streaks, and last 5 `recentLines` outside the static system prompt to preserve prompt caching and avoid repetition). Produces punchy, witty Test Match Special style lines (`25 to 85 chars`) with zero invented shots, fielders, delivery types, `"duck"` claims, emojis, or em-dashes. Post-generation `sanitizeCommentaryLine()` strips stray quotes, em-dashes, and redundant outcome prefixes.

---

## 3. Ask the Match Pipeline (Bounded Context & Zero Hallucination)

When a user sends `POST /api/matches/:id/ask` with `{ question }`:
1. **Validate** question (non-empty, bounded length).
2. **Retrieve bounded context from PostgreSQL** — **never dump the entire `deliveries` table into the prompt!** Context includes:
   - Match summary (teams, status, format, target, result).
   - Innings totals (runs, wickets, overs, run rate, extras).
   - Top batters (runs, balls, 4s, 6s, strike rate, out/not out) and current striker/non-striker.
   - Bowler summaries (overs, runs, wickets, economy).
   - Last 6–12 deliveries (recent context only).
3. **Construct strict grounded prompt:**
   - Instruct model to answer **only** from provided JSON facts.
   - If the answer cannot be computed from those facts (e.g., future prediction, player not in match, unrelated trivia), explicitly refuse: *"I don't have enough data from this match to answer that."*
4. **Record usage** in `ai_jobs` (`input_tokens`, `output_tokens`, `estimated_cost_usd`, `status`).
5. **Return** `{ "answer": "..." }`.

---

## 4. Chat Moderation Pipeline (HTTP `422` Gate)

When a user sends `POST /api/matches/:id/chat` with `{ text }`:
1. Auth check (`401`).
2. Validation (`400`: empty, whitespace, > max length e.g., 300 chars).
3. Rate limit check (`429`: **5 messages per 10 seconds** per user).
4. **AI Moderation call** (bounded short timeout, e.g., 4 s):
   - Classifies message as `ALLOW` or `BLOCK` (abuse, hate speech, harassment, explicit profanity, threats, spam scams).
   - Records token usage & status in `ai_jobs`.
   - If `BLOCK` → return **`422 Unprocessable Entity`** immediately. Message is **never** inserted into `chat_messages` and **never** published to Valkey.
5. If `ALLOW` → insert into `chat_messages` → publish `{ type: "chat", ... }` to Valkey → return `201`.

*Note: Fail-closed vs fail-open on moderator outage should be explicitly documented in Stage 5; default recommendation for safety/contract clarity is a deterministic basic filter + clear `503` if AI moderation is unreachable (never bypass moderation silently for known abusive text).*

---

## 5. AI Cost Management & Telemetry

Every AI call persists an `ai_jobs` row tracking:
- `kind` (`commentary_batch`, `ask`, `moderation`, `innings_summary`)
- `status` (`queued`, `running`, `completed`, `failed`)
- `model`
- `input_tokens`
- `output_tokens`
- `estimated_cost_usd` (calculated from env-configurable per-1M-token rates once `Mistral 5 Nano` / AICredits pricing is confirmed)
- `attempts`, `error_message`, `created_at`, `completed_at`

**Development safeguard:** Default simulation mode is **`MANUAL`** so local development incurs zero runaway AI spend.

**Admin Dashboard surfaces:** queued/completed/failed job counts, cumulative input/output tokens, and estimated spend.
