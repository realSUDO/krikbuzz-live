import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { LeaderboardEntry, PredictionRecord } from "@krikbuzz/shared";
import { getOpenPredictionOver } from "../../apps/api/src/domain/predictions.js";
import type { BallDetail } from "../../apps/web/components/match-centre/types.js";
import {
  computeOpenPredictionOver,
  getActiveInProgressPrediction,
  getBucketScoringExplanation,
  getLatestSettlement,
  getPredictionTimingInfo,
  getUserPredictionStanding,
  parseLegalBallsFromOvers,
} from "../../apps/web/lib/prediction-helpers.js";

const ROOT = resolve(import.meta.dirname, "../..");

describe("Stage 6.5 Session 4 — Predictions UX Overhaul", () => {
  it("computes open prediction over identically on API and web across innings boundaries", () => {
    const cases = [
      // Pre-match innings 1
      { legalBalls: 0, hasAnyInningsDelivery: false, maxOvers: 20, expected: 1 },
      // Start of innings 2 before first delivery (P1-10 fix)
      { legalBalls: 0, hasAnyInningsDelivery: false, maxOvers: 20, expected: 1 },
      // After wide on ball 1 (0 legal balls, delivery exists in Over 1)
      { legalBalls: 0, hasAnyInningsDelivery: true, maxOvers: 20, expected: 2 },
      // Mid Over 1
      { legalBalls: 4, hasAnyInningsDelivery: true, maxOvers: 20, expected: 2 },
      // End of Over 1 (1.0 overs complete)
      { legalBalls: 6, hasAnyInningsDelivery: true, maxOvers: 20, expected: 3 },
      // 18.5 overs (1 ball left before Over 20 locks)
      { legalBalls: 113, hasAnyInningsDelivery: true, maxOvers: 20, expected: 20 },
      // 19.0 overs (Over 20 next/in progress; no Over 21)
      { legalBalls: 114, hasAnyInningsDelivery: true, maxOvers: 20, expected: null },
      // 20.0 overs completed
      { legalBalls: 120, hasAnyInningsDelivery: true, maxOvers: 20, expected: null },
    ];

    for (const c of cases) {
      expect(getOpenPredictionOver(c)).toBe(c.expected);
      expect(computeOpenPredictionOver(c)).toBe(c.expected);
    }
  });

  it("formats live target-over vs current-over balls-to-lock countdown accurately", () => {
    expect(parseLegalBallsFromOvers("0.0")).toBe(0);
    expect(parseLegalBallsFromOvers("13.4")).toBe(82);
    expect(parseLegalBallsFromOvers("20.0")).toBe(120);

    const preMatch = getPredictionTimingInfo({
      targetInnings: 1,
      targetOver: 1,
      currentInnings: 1,
      currentOversDisplay: "0.0",
      hasAnyInningsDelivery: false,
      matchStatus: "scheduled",
      isOpen: true,
    });
    expect(preMatch.lockCountdownLabel).toBe("1st ball locks");
    expect(preMatch.subtitle).toBe("Not started yet · Locks on 1st ball");

    const inn2Start = getPredictionTimingInfo({
      targetInnings: 2,
      targetOver: 1,
      currentInnings: 2,
      currentOversDisplay: "0.0",
      hasAnyInningsDelivery: false,
      matchStatus: "live",
      isOpen: true,
    });
    expect(inn2Start.subtitle).toBe("Inn 2 starts next · Locks on 1st ball");

    const midOver = getPredictionTimingInfo({
      targetInnings: 1,
      targetOver: 15,
      currentInnings: 1,
      currentOversDisplay: "13.4",
      hasAnyInningsDelivery: true,
      matchStatus: "live",
      isOpen: true,
    });
    expect(midOver.ballsToLock).toBe(2);
    expect(midOver.lockCountdownLabel).toBe("2 balls left");
    expect(midOver.subtitle).toBe("Current: 13.4 ov · Locks in 2 balls");

    const lastBall = getPredictionTimingInfo({
      targetInnings: 1,
      targetOver: 15,
      currentInnings: 1,
      currentOversDisplay: "13.5",
      hasAnyInningsDelivery: true,
      matchStatus: "live",
      isOpen: true,
    });
    expect(lastBall.ballsToLock).toBe(1);
    expect(lastBall.lockCountdownLabel).toBe("1 ball left");
    expect(lastBall.subtitle).toBe("Current: 13.5 ov · Locks in 1 ball");

    const freshOver = getPredictionTimingInfo({
      targetInnings: 1,
      targetOver: 3,
      currentInnings: 1,
      currentOversDisplay: "1.0",
      hasAnyInningsDelivery: true,
      matchStatus: "live",
      isOpen: true,
    });
    expect(freshOver.ballsToLock).toBe(6);
    expect(freshOver.lockCountdownLabel).toBe("6 balls left");

    const locked = getPredictionTimingInfo({
      targetInnings: 1,
      targetOver: 15,
      currentInnings: 1,
      currentOversDisplay: "14.1",
      hasAnyInningsDelivery: true,
      matchStatus: "live",
      isOpen: false,
    });
    expect(locked.ballsToLock).toBeNull();
    expect(locked.lockCountdownLabel).toBe("Locked");
  });

  it("provides plain-English scoring previews for every bucket", () => {
    expect(getBucketScoringExplanation("0-5", 7)).toBe(
      "You win +10 if Over 7 finishes 0–5 runs, +3 if 6–10, 0 if 11+."
    );
    expect(getBucketScoringExplanation("6-10", 7)).toBe(
      "You win +10 if Over 7 finishes 6–10 runs, +3 if 0–5 or 11+."
    );
    expect(getBucketScoringExplanation("11+", 7)).toBe(
      "You win +10 if Over 7 finishes 11+ runs, +3 if 6–10, 0 if 0–5."
    );
  });

  it("selects real previous-over settlement, live in-progress pick, and user standing", () => {
    const predictions: PredictionRecord[] = [
      {
        id: "p1",
        matchId: "demo",
        innings: 1,
        over: 12,
        bucket: "6-10",
        actualRuns: 8,
        actualBucket: "6-10",
        pointsAwarded: 10,
        settledAt: "2026-12-26T10:12:00.000Z",
        createdAt: "2026-12-26T10:10:00.000Z",
      },
      {
        id: "p2",
        matchId: "demo",
        innings: 1,
        over: 13,
        bucket: "11+",
        actualRuns: 7,
        actualBucket: "6-10",
        pointsAwarded: 3,
        settledAt: "2026-12-26T10:15:00.000Z",
        createdAt: "2026-12-26T10:13:00.000Z",
      },
      {
        id: "p3",
        matchId: "demo",
        innings: 1,
        over: 14,
        bucket: "6-10",
        actualRuns: null,
        actualBucket: null,
        pointsAwarded: null,
        settledAt: null,
        createdAt: "2026-12-26T10:16:00.000Z",
      },
    ];

    expect(getLatestSettlement(predictions)).toEqual({
      innings: 1,
      over: 13,
      predictedBucket: "11+",
      actualRuns: 7,
      actualBucket: "6-10",
      pointsAwarded: 3,
      outcome: "adjacent",
    });

    const sampleBall = (
      seq: number,
      isLegal: boolean,
      totalRuns: number
    ): BallDetail => ({
      type: "ball",
      seq,
      matchId: "demo",
      innings: 1,
      over: 14,
      ballInOver: isLegal ? seq : 1,
      isLegal,
      batterRuns: isLegal ? totalRuns : 0,
      extraType: isLegal ? "none" : "wide",
      extraRuns: isLegal ? 0 : totalRuns,
      totalRuns,
      isWicket: false,
      wicketType: null,
      displayLabel: isLegal ? String(totalRuns) : "1wd",
      score: { runs: 100 + seq, wickets: 2, overs: "13.2", runRate: 7.5 },
      commentary: null,
      createdAt: "2026-12-26T10:17:00.000Z",
      batter: "Kohli",
      bowler: "Cummins",
    });

    const active = getActiveInProgressPrediction(
      predictions,
      [sampleBall(1, true, 4), sampleBall(2, false, 1), sampleBall(3, true, 2)],
      1,
      15
    );
    expect(active).toEqual({
      innings: 1,
      over: 14,
      bucket: "6-10",
      runsSoFar: 7,
      legalBallsBowled: 2,
    });

    const leaderboard: LeaderboardEntry[] = [
      {
        rank: 2,
        userId: "u1",
        name: "Mohan",
        points: 13,
        exactHits: 1,
        predictionsCount: 3,
      },
    ];

    expect(
      getUserPredictionStanding(
        { id: "u1", name: "Mohan", email: "m@example.com", role: "fan" },
        leaderboard,
        predictions
      )
    ).toEqual({
      ranked: true,
      rank: 2,
      points: 13,
      exactHits: 1,
      predictionsCount: 3,
    });

    expect(
      getUserPredictionStanding(
        { id: "u2", name: "Priya", email: "p@example.com", role: "fan" },
        leaderboard,
        []
      )
    ).toEqual({
      ranked: false,
      rank: null,
      points: 0,
      exactHits: 0,
      predictionsCount: 0,
    });

    expect(getUserPredictionStanding(null, leaderboard, predictions)).toBeNull();
  });

  it("removes cryptic scoring copy and preserves selected bucket across sign-in", () => {
    const panelSrc = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/prediction-panel.tsx"),
      "utf8"
    );
    const centreSrc = readFileSync(
      resolve(ROOT, "apps/web/components/match-centre/match-centre.tsx"),
      "utf8"
    );

    expect(panelSrc).not.toMatch(/10 exact · 3 adj/);
    expect(panelSrc).toMatch(/Exact: \+10 pts/);
    expect(panelSrc).toMatch(/Next bucket: \+3 pts/);
    expect(panelSrc).toMatch(/Miss: 0 pts/);
    expect(panelSrc).toMatch(/Sign in to play/);
    expect(panelSrc).toMatch(/disabled=\{!canSelectBucket\}/);
    expect(panelSrc).toMatch(/tone="peach"/);

    // Selected bucket state lives in MatchCentre (not reset on sign-in!)
    expect(centreSrc).toMatch(/selectedPredictionBucket/);
    expect(centreSrc).toMatch(/handleSelectPredictionBucket/);
  });
});
