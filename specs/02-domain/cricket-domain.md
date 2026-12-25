# Krikbuzz Live — Cricket Domain Understanding

**Status:** Approved Baseline v1.0  
**Date:** 2026-12-25  
**Source of Truth:** [`brief.md`](../../brief.md)  
**Related:** [Constitution](../00-constitution.md) · [Requirements](../01-product/requirements.md) · [Database & ERD](../03-architecture/database-and-erd.md)

This document defines the cricket domain glossary, scoring invariants, delivery classification rules, innings transitions, and prediction locking/scoring rules that both the simulator and domain calculation engine must enforce.

---

## 1. Domain Glossary

| Term | Definition |
| :--- | :--- |
| **Match** | A contest between two teams (e.g., `India` vs `Australia`) consisting of 2 innings in limited-overs cricket (`demo` uses T20: 20 overs per innings, 10 wickets). |
| **Innings** | One team's turn to bat (`1` or `2`). Ends when max overs are bowled, 10 wickets fall, or (in innings 2) the batting team surpasses the target. |
| **Over** | A sequence of **6 legal deliveries** bowled by a single bowler. In 0-indexed vs 1-indexed notation: API/predictions use **1-indexed over numbers** (`over = 1` for `0.1–0.6`, `over = 2` for `1.1–1.6`, ..., `over = 20` for `19.1–19.6`). |
| **Delivery (`seq`)** | A single ball bowled — legal or illegal extra. Every delivery persisted for a match receives a strictly increasing integer `seq` (`1, 2, 3, ...`) unique across the entire match (continues across innings 1 → innings 2). |
| **Legal Delivery** | A fair delivery that counts toward the 6-ball over, bowler's over count, and team `legal_balls`. Wides and no-balls are **illegal**. |
| **Extras** | Runs not scored off the bat: **Wide (`WD`)**, **No-Ball (`NB`)**, **Bye (`B`)**, **Leg-Bye (`LB`)**. |
| **Wicket** | Dismissal of a batter. Increases team wickets (`0–10`). Only certain dismissals are credited to the bowler (e.g., Run Out is not). |
| **Striker / Non-Striker** | The two active batters at the crease. Striker faces the next delivery; strike rotates on odd runs scored off the bat/byes/leg-byes and at the end of each completed over. |
| **Run Rate (`CRR`)** | Current Run Rate = `total_runs / (legal_balls / 6)`. Formatted to 2 decimal places (`0.00` when `legal_balls === 0`). |
| **Required Run Rate (`RRR`)** | In innings 2 only: `runs_remaining / (balls_remaining / 6)`. `null` when not applicable or `balls_remaining === 0`. |
| **Target** | In innings 2: `innings_1_total_runs + 1`. |
| **Prediction Bucket** | Predicted total runs scored in a single target over: `0-5`, `6-10`, or `11+`. |
| **Simulation Lease** | PostgreSQL-backed lock row guaranteeing at most one active simulator per match. |

---

## 2. Relevant Cricket Rules & Scoring Math

### 2.1 Scoreboard Format
- Score string: `<total_runs>/<wickets>` (e.g., `142/4`).
- Overs string derived strictly from **legal balls only**:
  ```text
  completedOvers = floor(legalBalls / 6)
  ballsInCurrentOver = legalBalls % 6
  oversDisplay = `${completedOvers}.${ballsInCurrentOver}`
  ```
  - Example: `0` legal balls → `0.0`
  - Example: `5` legal balls → `0.5`
  - Example: `6` legal balls → `1.0`
  - Example: `6` legal balls + `2` wides → **still `1.0`** (wides do not increment `legalBalls`).

### 2.2 Total Runs on a Delivery
```text
totalRunsOnDelivery = batterRuns + extraRuns
```
- Team total adds `totalRunsOnDelivery`.
- Over total (used for prediction settlement!) adds `totalRunsOnDelivery` for every delivery belonging to that `(innings, over)` — **including wides, no-balls, byes, and leg-byes**.
- Batter's individual runs add `batterRuns` only.
- Batter's balls faced increments on every delivery **except wides** (`extraType !== 'wide'`). A no-ball **does** count as a ball faced by the batter (standard ICC rule).
- Bowler runs conceded add `batterRuns + extraRuns` for `wide` and `no_ball` (byes and leg-byes are **not** charged to the bowler).

### 2.3 Strike Rotation
- If `(batterRuns + (isByeOrLegBye ? extraRuns : 0)) % 2 === 1`, swap striker and non-striker.
- When the 6th legal ball completes an over (and innings has not ended), swap striker and non-striker and select a new bowler (cannot bowl consecutive overs in the simulator).
- On a wicket, the dismissed batter leaves and the next batter enters at the vacated crease position (if run out, the crossing rule may swap positions; simplified simulator rule: incoming batter takes striker's end unless the non-striker was run out or odd runs were completed).

---

## 3. Delivery Classification Matrix (Legal, Extras, Wickets)

| Delivery Type | `extraType` | Counts as Legal Ball? (`legal_balls + 1`) | Team Runs | Batter Runs | Batter Ball Faced? | Charged to Bowler? | Possible Wickets? |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :--- |
| Dot ball | `none` | **Yes** | `0` | `0` | Yes | `0` | Bowled, Caught, LBW, Stumped, Run Out, Hit Wicket |
| Runs off bat (`1,2,3,4,6`) | `none` | **Yes** | `batterRuns` | `batterRuns` | Yes | `batterRuns` | Run Out (on running) |
| **Wide** | `wide` | **No** | `1 + extraRuns` (default `1`) | `0` | **No** | Yes (`extraRuns`) | Stumped, Run Out, Hit Wicket |
| **No-Ball** | `no_ball` | **No** | `1 + batterRuns + extraRuns` | `batterRuns` | **Yes** | Yes (`batterRuns + 1` penalty; non-bye extras) | Run Out only |
| **Bye** | `bye` | **Yes** | `extraRuns` | `0` | Yes | **No** | Run Out |
| **Leg-Bye** | `leg_bye` | **Yes** | `extraRuns` | `0` | Yes | **No** | Run Out |

### Wicket Attribution
| Wicket Kind (`wicketType`) | Team Wicket? | Credited to Bowler? |
| :--- | :---: | :---: |
| `bowled` | Yes | **Yes** |
| `caught` | Yes | **Yes** |
| `lbw` | Yes | **Yes** |
| `stumped` | Yes | **Yes** |
| `hit_wicket` | Yes | **Yes** |
| `run_out` | Yes | **No** |

### Ball Display Notation (UI / Feed)
- Legal dot: `•` or `0`
- Runs: `1`, `2`, `3`, `4`, `6`
- Wicket: `W` (or `1W` if run out after a run) — styled in red
- Wide: `1wd` / `2wd` / `wd`
- No-ball: `1nb` / `5nb` (if 4 hit off nb) / `nb`
- Bye / Leg-bye: `1b`, `4b`, `1lb`, `2lb`

---

## 4. Innings & Match State Transitions

```mermaid
stateDiagram-v2
    [*] --> scheduled
    scheduled --> live: First delivery committed (innings 1, over 1)
    live --> innings_break: Innings 1 ends (10 wickets OR max overs bowled)
    innings_break --> live: Innings 2 starts (target = innings1Runs + 1)
    live --> completed: Innings 2 ends (target reached OR 10 wickets OR max overs)
    completed --> [*]
```

### Innings End Conditions
1. **Innings 1 ends when:**
   - `wickets === 10` (all out), **OR**
   - `legalBalls === maxOvers * 6` (e.g., `120` legal balls for T20).
   - Transition: record `innings_1.status = 'completed'`, compute `target = innings_1.totalRuns + 1`, mark match `innings_break` briefly (or start innings 2 on next simulator tick), settle any open predictions for the final over of innings 1.
2. **Innings 2 ends when:**
   - `totalRuns >= target` (chasing team wins by `10 - wickets` wickets), **OR**
   - `wickets === 10` (batting-first team wins by `target - 1 - totalRuns` runs, or `tie` if `totalRuns === target - 1`), **OR**
   - `legalBalls === maxOvers * 6` (compare totals → win by runs or `tie`).
   - Transition: record `innings_2.status = 'completed'`, match `status = 'completed'`, persist `resultSummary`, settle final-over predictions, optionally trigger G2 AI innings summary.

### `seq` Continuity Across Innings
- `seq` is **match-scoped and monotonically increasing** across both innings (never resets to `1` in innings 2).
- Example: If innings 1 ends at `seq = 123` (120 legal balls + 3 extras), the first ball of innings 2 receives `seq = 124` (`innings = 2, over = 1, ballInOver = 1`).
- This guarantees `?since=<seq>` reconnect replay works identically across innings breaks without collisions.

---

## 5. Prediction Rules & Locking Conditions (`M4`)

### 5.1 Prediction Buckets
For a target `(matchId, innings, over)`:

| Bucket | Actual Over Run Total (`overRuns`) |
| :--- | :--- |
| `0-5` | `0 <= overRuns <= 5` |
| `6-10` | `6 <= overRuns <= 10` |
| `11+` | `overRuns >= 11` |

`overRuns` sums **all runs scored on every delivery in that over** (runs off bat + wides + no-balls + byes + leg-byes).

### 5.2 Locking Conditions (Server-Enforced)
A prediction for `(matchId, innings, over)` is **open** if and only if **ALL** of the following hold in PostgreSQL:
1. Match `status` is `scheduled`, `live`, or `innings_break` (not `completed`).
2. `1 <= over <= maxOvers` and `innings ∈ {1, 2}`.
3. Target innings has **not** completed.
4. **No delivery exists yet** for `(matchId, innings, over)` — i.e., **the moment the first delivery of over `N` is committed (even if it is a wide or no-ball), predictions for over `N` are permanently locked.**
5. The current active innings is not already past `innings` (cannot predict innings 1 once innings 2 has started).

### 5.3 Uniqueness
- Strictly **one prediction per fan per over per innings per match**.
- Enforced by database unique index `UNIQUE (match_id, innings, over, user_id)`.
- Duplicate or post-lock submission returns HTTP `409 Conflict` (no upsert/overwrite after submission).

### 5.4 Settlement & Scoring
Triggered automatically and idempotently in PostgreSQL when:
- The **6th legal delivery** of `(innings, over)` commits (over completes), **OR**
- The **innings ends early** during that over (e.g., 10th wicket falls or target chased mid-over — `overRuns` equals runs scored in the partial over).

Scoring table (`brief.md` §12 M4, `ASM-03`):

| Predicted Bucket | Actual Bucket | Points Awarded | Outcome |
| :---: | :---: | :---: | :--- |
| `0-5` | `0-5` | **10** | Exact |
| `6-10` | `6-10` | **10** | Exact |
| `11+` | `11+` | **10** | Exact |
| `0-5` | `6-10` | **3** | Adjacent |
| `6-10` | `0-5` | **3** | Adjacent |
| `6-10` | `11+` | **3** | Adjacent |
| `11+` | `6-10` | **3** | Adjacent |
| `0-5` | `11+` | **0** | Miss |
| `11+` | `0-5` | **0** | Miss |

### 5.5 Leaderboard Ranking
- Aggregated per match from settled predictions (`settled_at IS NOT NULL`):
  - `points = SUM(points_awarded)`
  - `exact_hits = COUNT(*) FILTER (WHERE points_awarded = 10)`
  - `predictions_count = COUNT(*)`
- Default ordering (`UQ-03`): `points DESC, exact_hits DESC, earliest_scored_at ASC, user_id ASC`.
- **Never** expose user email addresses on public leaderboard responses.
