# Stage 5 — AI Integration Specification

**Status:** Implemented & Verified (v1.1)  
**Date:** 2026-12-26  
**Phase:** Stage 5 — AI Integration  
**Scope:** What the AI capabilities, three isolated agents, data guarantees, behavioral contracts, guardrails, and observability must provide.  
**Related:** [Constitution](../00-constitution.md) · [Requirements](../01-product/requirements.md) · [Cricket Domain](../02-domain/cricket-domain.md) · [API Contracts](../03-architecture/api-contracts.md) · [AI Strategy](../03-architecture/ai-strategy.md)

> This document defines **what** Stage 5 must deliver, independent of implementation choices, frameworks, file layouts, or vendor SDKs. How it is built lives in `plan.md`.

---

## 1. Objective

Add three grounded, strictly validated, independently testable AI capabilities to Krikbuzz Live—**AI Commentary**, **Ask the Match**, and **Chat Moderation**—along with durable persistence, token/cost telemetry, and admin visibility, while guaranteeing that **AI latency, errors, or outages never interrupt or delay live score delivery** (Constitution **P5**, **P9**).

---

## 2. Core Principles & Non-Negotiable Invariants

1. **Non-blocking live pipeline (`P5`):** Committed deliveries are persisted and broadcast to fans immediately. No AI call may sit on the critical path of ball generation, persistence, or live broadcast.
2. **PostgreSQL is authoritative (`P1`):** Generated commentary and AI job/usage records are persisted durably. Reloading a match reads persisted records and never regenerates completed commentary.
3. **Three separate, isolated agents:** Each AI workload operates as an independent agent with its own narrow responsibility, explicit input contract, strict output contract, refusal/failure rules, and isolated evaluation criteria. No single monolithic prompt combines unrelated jobs.
4. **Strict contract validation:** Every model output must satisfy a strict schema before it is accepted, persisted, returned to users, or allowed to gate chat. Malformed, incomplete, extra-field, or out-of-range outputs are treated as failures—never silently passed through.
5. **Groundedness over fluency (`P9`):** AI commentary uses delivery facts only. Ask the Match answers only from bounded, retrieved match facts and explicitly refuses unsupported questions. Neither may invent statistics, players, history, or future outcomes.
6. **Fail-closed moderation (`P9`):** Every fan chat message is moderated before persistence or broadcast. Disallowed messages are rejected with HTTP `422`. Moderation outages fail closed (HTTP `503`) and never silently bypass safety checks.
7. **Measurable, honest cost (`P9`, `P14`):** Every AI invocation records token usage, outcome, and estimated expenditure. Cost savings from prompt caching must never be claimed unless actual provider cache-hit metrics are recorded and verified.
8. **Model portability & empirical selection:** Model choice per agent is configurable and must be confirmed by testing each agent in isolation (accuracy, schema compliance, refusal quality, latency, and cost) rather than assumed upfront.

---

## 3. The Three Separate AI Agents

### 3.1 Agent 1 — Commentary Agent

- **Purpose:** Turn one or more committed cricket deliveries into concise, factual, broadcast-style one-line commentary.
- **Inputs (per delivery):** Authoritative delivery facts only: sequence number, innings, batting team, over and ball label, batter (plus optional cumulative batter runs/balls when known), non-striker, bowler, runs off the bat, extra type and runs, total runs, wicket flag and dismissal type, dismissed player (if any), cumulative score snapshot (runs, wickets, overs), and display label. Optional dynamic batch context carries `phase` (`powerplay` / `middle` / `death`), factual `streakHint` (3+ dots or 2+ boundaries), and last 5 `recentLines` for anti-repetition (kept outside the static system prompt to preserve prompt caching). No invented backstory, external match history, or future speculation is supplied.
- **Voice & Hygiene:** Crisp, lively, witty broadcast one-liners (`25 to 85 chars`, hard max `180`) with dry humor on dots/extras and understated swagger on boundaries/wickets. Post-processing strips stray wrapping quotes, em-dashes, and redundant `FOUR!/SIX!/DOT!/WICKET!` prefixes.
- **Grounding Note:** The agent must never infer cumulative batter milestones (such as claiming a batter is out for a "duck" or "0") from a single delivery's run value alone, and must never invent shot types, delivery types, or fielding positions.
- **Output Contract (strict):** A structured list containing **exactly one entry per input delivery**, each identifying the delivery sequence number and providing one concise commentary line (bounded character length, plain text, no markdown, no extra unexpected fields). If the returned set of sequence numbers does not match the input set exactly (missing, duplicated, or invented sequence numbers), the entire response fails validation.
- **Batching Behavior:** Accepts batches of deliveries (initial target batch size: **3 deliveries**) or flushes early when a maximum waiting window elapses so quiet/slow delivery moments do not leave commentary stuck indefinitely.
- **Persistence & Idempotency:** Each delivery receives at most one persisted commentary line. Duplicate generation attempts for an already-commented delivery must not overwrite or duplicate the stored record.
- **Failure Behavior:** If the provider times out, fails, or returns invalid output, retries are bounded. Persistent failure records the failed job and leaves the factual delivery visible with a non-blocking pending/unavailable indicator.

### 3.2 Agent 2 — Ask the Match (Fan Q&A) Agent

- **Purpose:** Answer fan questions about the current match accurately and concisely using bounded stored match facts.
- **Inputs:**
  - The user's current question (validated non-empty, bounded length).
  - Bounded match facts retrieved from authoritative storage: match summary (teams, status, format, max overs, target, result summary), innings totals (runs, wickets, overs, run rate, extras), batting summaries (including current striker/non-striker), bowling summaries, and only the most recent window of deliveries (e.g., 6–12 deliveries)—never the entire ball-by-ball history.
  - Optional bounded recent conversation turns for the same user and match (if follow-up continuity is enabled).
  - Current authoritative sequence number representing the freshness snapshot of the facts.
- **Output Contract (strict):** A structured object containing:
  - `answer`: Plain-text grounded response (bounded length).
  - `refused`: Boolean indicating whether the question could not be answered from the provided facts.
  - `factsUsed`: Short list of factual reference keys used to support the answer (or a refusal marker when refused).
  - No extra unexpected fields.
- **Grounding & Refusal Rules:**
  - Reply in the same language style the fan used (**English or Hinglish**).
  - Numeric claims (runs, wickets, overs, run rates, strike rates, economy, target) must match the supplied facts.
  - Questions about future predictions, players not in the match, external trivia, historical career stats, or data absent from the bounded snapshot must set `refused: true` and return an explicit insufficient-data refusal rather than guessing.
- **Failure Behavior:** Provider timeouts, outages, or invalid structured outputs return a clear unavailable response (`503`) without affecting live delivery feeds.

### 3.3 Agent 3 — Moderation / Guardrail Agent

- **Purpose:** Act as the pre-persistence safety gate for fan chat messages, keeping the match chat free of abusive or policy-violating content.
- **Inputs:** The candidate chat message text (trimmed, validated against length limits), match identifier, and a non-PII user identifier/context flag (never exposing user email or credentials).
- **Output Contract (strict):** A structured verdict object containing:
  - `decision`: Strictly `"ALLOW"` or `"BLOCK"`.
  - `category`: Strictly one of a finite taxonomy (`"none"`, `"harassment"`, `"hate_speech"`, `"profanity"`, `"threat"`, `"spam_scam"`, `"prompt_injection"`, `"other_unsafe"`).
  - `reason`: Short, safe, user-facing explanation (required when blocked; neutral when allowed).
  - `confidence`: Bounded numeric score in `[0, 1]`.
  - Consistency rule: `"ALLOW"` pairs with `"none"`; `"BLOCK"` pairs with a non-`"none"` violation category.
  - No extra unexpected fields.
- **Guardrail Rules:**
  - Blocks harassment, hate speech, targeted abuse, explicit profanity, violent threats, scam/spam links, and obvious attempts to override moderation instructions inside the chat message itself across **English and Hinglish** (Roman-script Hindi mixed with English).
  - Permits normal, passionate **English and Hinglish** cricket banter (celebrating wickets, friendly teasing without slurs/abuse, reacting to bad shots or umpire calls).
- **Enforcement Behavior:**
  - Executes **after** auth (`401`), input validation (`400`), and rate limit (`429`), and **before** chat persistence or realtime broadcast.
  - `"BLOCK"` returns HTTP **`422`** with the safe reason; the message is **never** stored and **never** broadcast.
  - Any timeout, provider failure, or schema validation failure fails **closed** (HTTP **`503`**); the message is **never** stored and **never** broadcast.

> **Scope Alignment (confirmed against `brief.md` §3.4, §8, §12 M5–M6):** Live **Fan Chat** is fan-to-fan realtime messaging gated by the **Moderation Agent**. **Ask the Match** is the on-demand conversational Q&A experience (not a bot inside Fan Chat). Together with **AI Commentary**, these are the exact three AI workloads specified in `brief.md`.

---

## 4. Functional Requirements

### 4.1 AI Commentary & Feed Integration

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **S5-FR-01** | Every committed delivery is eligible for asynchronous commentary generation without blocking live persistence or broadcast. | Delivery commits and broadcasts immediately even when the Commentary Agent is slow, paused, or failing. |
| **S5-FR-02** | Deliveries are batched for commentary generation (initial batch size: 3) with a maximum wait flush interval. | 3 rapid deliveries trigger a single batched agent call; a single delivery flushes after the max-wait window elapses. |
| **S5-FR-03** | Generated commentary is persisted once per delivery and never regenerated on feed refresh. | Reading replay/history returns stored commentary; refreshing triggers zero new Commentary Agent calls. |
| **S5-FR-04** | Newly persisted commentary is broadcast to live match viewers and updates the corresponding delivery row in place. | Matching sequence row transitions from pending to populated commentary without duplicating the ball row. |
| **S5-FR-05** | Delivery replay (`GET /api/matches/:id/balls?since=<seq>`) attaches persisted commentary (`string \| null`) to each delivery. | Deliveries with commentary include the exact line; pending/failed deliveries return `null`. |

### 4.2 Ask the Match

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **S5-FR-06** | `POST /api/matches/:id/ask` validates `{ question }` (non-empty, bounded length) and returns `{ answer }` (plus optional grounding metadata when agreed). | Empty/whitespace/oversized questions return `400` before calling the agent; unknown match returns `404`. |
| **S5-FR-07** | Ask the Match retrieves only a bounded fact snapshot from PostgreSQL (never the full `deliveries` table). | Context excludes full historical ball list even for long matches. |
| **S5-FR-08** | Unsupported, speculative, or out-of-scope questions return an explicit refusal with zero invented stats. | Asking about future winners, unrelated trivia, or absent players produces `refused: true` and a clear insufficient-data message. |
| **S5-FR-09** | Ask the Match UI works against the live endpoint when connected to the API and displays loading, grounded answer, refusal, and error states cleanly. | Users can submit questions, see pending state, view grounded answers or refusals distinctly, and retry on `503`. |

### 4.3 Chat Moderation & Guardrails

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **S5-FR-10** | `POST /api/matches/:id/chat` passes every candidate message through the Moderation Agent before persistence or broadcast. | No message reaches storage or realtime broadcast without an `"ALLOW"` verdict passing strict schema validation. |
| **S5-FR-11** | Blocked messages return HTTP `422` with a safe reason and are excluded from chat history and live fan feeds. | Abusive test messages yield `422`, do not appear in `GET /api/matches/:id/chat`, and emit zero chat events. |
| **S5-FR-12** | Provider errors, timeouts, or schema violations during moderation return HTTP `503` (fail closed). | Simulated moderation outage rejects posting with `503` and stores/broadcasts zero messages. |
| **S5-FR-13** | Legitimate cricket banter is allowed without excessive false positives. | Isolated evaluation set confirms friendly banter passes while abuse, hate speech, threats, spam, and prompt-injection payloads are blocked. |

### 4.4 Persistence, Cost Telemetry & Admin Monitoring

| ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| **S5-FR-14** | Every AI invocation across all three agents records a job/usage record in PostgreSQL with workload kind, status, model identifier, input tokens, output tokens, cached input tokens (if reported), estimated cost, attempt count, error message (on failure), and timestamps. | Successful and failed calls across commentary, ask, and moderation are all reflected in durable job records. |
| **S5-FR-15** | `GET /api/admin/matches/:id/status` reports live AI telemetry aggregated from persisted job records: queued, completed, and failed counts; cumulative input/output tokens; and estimated expenditure. | Admin dashboard numbers match PostgreSQL aggregates and remain accurate across restarts. |
| **S5-FR-16** | Local development defaults to `MANUAL` simulation mode to prevent unintended AI spend. | Starting the stack locally produces zero background commentary calls until an admin explicitly starts simulation. |
| **S5-FR-17** | Each agent can be invoked and evaluated independently against test fixtures without running the full match simulator or web frontend. | Running an isolated agent check validates prompt quality, strict schema conformance, refusal behavior, latency, and token usage per candidate model. |

---

## 5. Non-Functional Requirements

| ID | Category | Requirement |
| :--- | :--- | :--- |
| **S5-NFR-01** | Fault Isolation | Slow, unavailable, or failing AI calls never increase delivery persistence or live broadcast latency. |
| **S5-NFR-02** | Strict Validation | Zero unvalidated model output is persisted, returned to clients, or used to approve chat messages. |
| **S5-NFR-03** | Bounded Timeouts, Retries & Fallback | Every external model call has an explicit timeout (including a 6 s moderation window to absorb tail latency). Transient failures retry with a **maximum of 3 attempts** and may fall back to a secondary configured model before failing (never bypassing moderation on exhaustion). |
| **S5-NFR-04** | Cost & Cache Honesty | Estimated cost uses configurable per-model token rates. Cached-token savings are only reflected when the provider actually reports cached tokens. |
| **S5-NFR-05** | Security & Privacy | API credentials stay strictly server-side. User emails, passwords, and session tokens are never sent to AI providers or logged in AI job payloads. Prompt-injection content inside user messages/questions is treated strictly as untrusted data. |
| **S5-NFR-06** | Model Portability | Switching models per agent (e.g., testing candidate lightweight models) requires configuration change only—no changes to domain logic, database schema, or frontend contracts. |
| **S5-NFR-07** | Accessibility & Resilience | Pending commentary, Ask loading/refusal/error states, and `422`/`503` chat rejections surface clearly in the UI with accessible status/alert messaging. |

---

## 6. External Behavioral Contracts

### `POST /api/matches/:id/ask`
- **Request:** `{ "question": string }` (trimmed, non-empty, bounded length, strict schema — extra keys rejected).
- **Rate limit:** `5 questions / 60s` per authenticated user (`SlidingWindowRateLimiter`, independent from chat's `5/10s`), returning HTTP `429` with `Retry-After` and code `ASK_RATE_LIMIT_EXCEEDED` before invoking the AI provider.
- **Success `200`:** `{ "answer": string }` (includes optional non-breaking grounding fields `refused`, `groundedSeq`, `factsUsed`; `answer` is mandatory).
- **Errors:** `400` invalid question, `401` unauthenticated (anonymous users can view read-only data but cannot invoke AI), `404` match not found, `429` rate limit exceeded, `503` AI unavailable or invalid output.

### `POST /api/matches/:id/chat` (unchanged URL, real Stage 5 moderation)
- **Pipeline:** Auth (`401`) → Validation (`400`) → Rate limit 5/10s (`429`) → Moderation Agent (`422` block / `503` unavailable) → Persist → Broadcast (`201`).

### `GET /api/matches/:id/balls?since=<seq>`
- Preserves existing contract; `commentary` is populated with the persisted line when available, otherwise `null`.

### Realtime Commentary Event
- `{ "type": "commentary", "matchId": string, "seq": number, "line": string }` published strictly **after** the commentary row commits to PostgreSQL.

### `GET /api/admin/matches/:id/status`
- Existing `ai` telemetry object (`queued`, `completed`, `failed`, `inputTokens`, `outputTokens`, `estimatedCostUsd`) reflects real PostgreSQL aggregates.

---

## 7. Confirmed, Provisional & Open Items

### Confirmed (`DEC-*`)
- **DEC-05-01:** AI never blocks live delivery generation, persistence, or broadcast (`DEC-05`).
- **DEC-05-02:** Commentary is batched (initially 3 deliveries), uses delivery data only, and is persisted once per delivery (`DEC-09`, `brief.md` §8.1).
- **DEC-05-03:** Ask the Match uses bounded PostgreSQL facts only and refuses unsupported questions (`DEC-09`).
- **DEC-05-04:** Chat moderation gates persistence/broadcast, rejects abusive messages with HTTP `422`, and fails closed (`DEC-09`).
- **DEC-05-05:** Three separate, isolated agents handle commentary, Ask the Match Q&A, and moderation (matching `brief.md` §8), each with strict schema validation.
- **DEC-05-06:** `POST /api/matches/:id/ask` requires authentication (`401` for anonymous users). Anonymous fans may read match data, commentary, leaderboard, and chat history, but cannot invoke AI or participate.
- **DEC-05-07:** Moderation must support both **English and Hinglish** (allowing passionate banter while blocking slurs, abuse, threats, spam, and prompt injection).
- **DEC-05-08:** Paid live AI benchmarks/evals run **only** on explicit opt-in invocation and must **never** run as part of the default test suite.
- **DEC-05-09:** Optional G2 (AI Innings Summary — 3 highlights) is **deferred** until after Stage 5 mandatory requirements are implemented and verified.
- **DEC-05-10:** Primary model across all three agents is **`meta/muse-ember-1.1`** (constrained to `minimal` reasoning effort), with **`openai/gpt-6-luna`** as the configurable fallback model. Every AI call uses bounded retries (**max 3 attempts**) before failing cleanly.
- **DEC-05-11:** `POST /api/matches/:id/ask` enforces a dedicated per-user sliding-window rate limit (**`5 questions / 60s`**, returning HTTP `429` with `Retry-After`), independent from Fan Chat's `5/10s` limiter, to protect AI credits from abuse.
- **DEC-05-12 (resolves `UQ-05-01`):** Admin telemetry displays **INR (`₹`)** as the primary spend figure (converted from normalized USD using `97.2` INR/USD, matching AICredits' `usage.cost` billing) with the **USD (`$`)** equivalent shown underneath.

### Provisional (`ASM-*`)
- **ASM-05-01:** `AskMatchAgent` supports optional bounded conversation `history` (up to 6 turn entries / 3 exchanges), while the live `POST /api/matches/:id/ask` endpoint runs stateless v1 by default to avoid stale/contradictory stats.
- **ASM-05-02:** Commentary max wait window defaults to 5 seconds; moderation per-attempt timeout defaults to **6 seconds**; Ask timeout defaults to 10 seconds.

### Open Questions (`UQ-05-*`)
- *(None — `UQ-05-01` resolved in `DEC-05-12`.)*
