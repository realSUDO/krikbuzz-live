import { describe, expect, it } from "vitest";
import { DEMO_PLAYERS } from "../../apps/api/src/db/seed.js";
import {
  applyDelivery,
  computeCompletedOversByBowler,
  generateDeliveryOutcome,
  getBowlingRotation,
  isNextBallFreeHit,
  type InningsState,
  type PersistedDeliveryLike,
} from "../../apps/api/src/domain/cricket.js";

function makeRng(initialSeed: number): () => number {
  let seed = initialSeed;
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function simulateFullInnings(seed: number) {
  const rng = makeRng(seed);
  const ind = DEMO_PLAYERS.filter((p) => p.teamCode === "IND").sort(
    (a, b) => a.battingOrder - b.battingOrder
  );
  const aus = DEMO_PLAYERS.filter((p) => p.teamCode === "AUS").sort(
    (a, b) => a.battingOrder - b.battingOrder
  );
  const playersById = new Map(DEMO_PLAYERS.map((p) => [p.id, p]));
  const rotation = getBowlingRotation(aus);

  let state: InningsState = {
    number: 1,
    battingTeamCode: "IND",
    bowlingTeamCode: "AUS",
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    extrasWide: 0,
    extrasNoBall: 0,
    extrasBye: 0,
    extrasLegBye: 0,
    maxOvers: 20,
    target: null,
    strikerId: ind[0]!.id,
    nonStrikerId: ind[1]!.id,
    bowlerId: rotation[0]!,
    lastBowlerId: null,
    battingOrder: ind.map((p) => p.id),
    bowlingRotation: rotation,
    dismissedIds: new Set<string>(),
    oversBowledByBowler: new Map<string, number>(),
  };

  const deliveries: PersistedDeliveryLike[] = [];
  let middleRuns = 0;
  let middleBalls = 0;
  let deathRuns = 0;
  let deathBalls = 0;
  let extras = 0;
  let prevOverBowler: string | null = null;
  let currentOverBowler: string | null = null;
  let sawConsecutiveBowler = false;

  let seq = 0;
  let overRuns = 0;
  while (state.legalBalls < 120 && state.wickets < 10) {
    seq += 1;
    const isFreeHit = isNextBallFreeHit(deliveries);
    const strikerBallsFaced = deliveries.filter(
      (d) => d.strikerId === state.strikerId && d.extraType !== "wide"
    ).length;

    const outcome = generateDeliveryOutcome(rng, {
      inningsNumber: 1,
      legalBalls: state.legalBalls,
      maxOvers: 20,
      totalRuns: state.totalRuns,
      wickets: state.wickets,
      target: null,
      strikerRole: playersById.get(state.strikerId)?.role ?? "batter",
      strikerBallsFaced,
      isFreeHit,
    });

    if (isFreeHit && outcome.isWicket) {
      expect(outcome.wicketType).toBe("run_out");
    }

    const applied = applyDelivery(state, seq, outcome, overRuns);
    const overIdx = applied.overNumber - 1;
    if (overIdx >= 6 && overIdx < 15) {
      middleRuns += applied.totalRuns;
      if (applied.isLegal) middleBalls += 1;
    } else if (overIdx >= 15) {
      deathRuns += applied.totalRuns;
      if (applied.isLegal) deathBalls += 1;
    }
    extras += applied.extraRuns;

    if (currentOverBowler === null) {
      currentOverBowler = applied.bowlerId;
    }
    if (applied.overCompleted) {
      if (prevOverBowler !== null && prevOverBowler === currentOverBowler) {
        sawConsecutiveBowler = true;
      }
      prevOverBowler = currentOverBowler;
      currentOverBowler = null;
      overRuns = 0;
    } else {
      overRuns += applied.totalRuns;
    }

    deliveries.push({
      seq: applied.seq,
      inningsNumber: applied.inningsNumber,
      overNumber: applied.overNumber,
      ballInOver: applied.ballInOver,
      isLegal: applied.isLegal,
      strikerId: applied.strikerId,
      nonStrikerId: applied.nonStrikerId,
      bowlerId: applied.bowlerId,
      batterRuns: applied.batterRuns,
      extraType: applied.extraType,
      extraRuns: applied.extraRuns,
      totalRuns: applied.totalRuns,
      isWicket: applied.isWicket,
      wicketType: applied.wicketType,
      dismissedPlayerId: applied.dismissedPlayerId,
      displayLabel: applied.displayLabel,
      createdAt: new Date(),
    });

    const dismissedIds = new Set(state.dismissedIds);
    if (applied.dismissedPlayerId) dismissedIds.add(applied.dismissedPlayerId);

    state = {
      ...state,
      totalRuns: applied.snapshotRuns,
      wickets: applied.snapshotWickets,
      legalBalls: applied.snapshotLegalBalls,
      strikerId: applied.nextStrikerId,
      nonStrikerId: applied.nextNonStrikerId,
      bowlerId: applied.nextBowlerId,
      dismissedIds,
      oversBowledByBowler: computeCompletedOversByBowler(deliveries),
    };
  }

  const maxBowlerOvers = Math.max(
    0,
    ...computeCompletedOversByBowler(deliveries).values()
  );

  return {
    totalRuns: state.totalRuns,
    wickets: state.wickets,
    extras,
    middleRuns,
    middleBalls,
    deathRuns,
    deathBalls,
    maxBowlerOvers,
    sawConsecutiveBowler,
  };
}

describe("Stage 6.5 Session 3 — Realistic T20 Cricket Simulator", () => {
  it("produces realistic T20 totals, wickets, phase curves & enforces 4-over bowler quota across 200 innings", () => {
    const runsList: number[] = [];
    let totalWickets = 0;
    let totalExtras = 0;
    let totalRunsAll = 0;
    let midRuns = 0;
    let midBalls = 0;
    let dRuns = 0;
    let dBalls = 0;

    for (let i = 1; i <= 200; i += 1) {
      const res = simulateFullInnings(1000 + i * 37);
      runsList.push(res.totalRuns);
      totalWickets += res.wickets;
      totalExtras += res.extras;
      totalRunsAll += res.totalRuns;
      midRuns += res.middleRuns;
      midBalls += res.middleBalls;
      dRuns += res.deathRuns;
      dBalls += res.deathBalls;

      expect(res.maxBowlerOvers, `Bowler exceeded 4 overs in innings #${i}`).toBeLessThanOrEqual(4);
      expect(res.sawConsecutiveBowler, `Consecutive overs bowled in innings #${i}`).toBe(false);
    }

    runsList.sort((a, b) => a - b);
    const medianRuns = runsList[Math.floor(runsList.length / 2)]!;
    const avgWickets = totalWickets / runsList.length;
    const extrasPct = totalExtras / totalRunsAll;
    const middleRpo = midRuns / (midBalls / 6);
    const deathRpo = dRuns / (dBalls / 6);

    expect(medianRuns).toBeGreaterThanOrEqual(140);
    expect(medianRuns).toBeLessThanOrEqual(195);
    expect(avgWickets).toBeGreaterThanOrEqual(4.0);
    expect(avgWickets).toBeLessThanOrEqual(9.5);
    expect(extrasPct).toBeGreaterThanOrEqual(0.02);
    expect(extrasPct).toBeLessThanOrEqual(0.11);
    expect(deathRpo).toBeGreaterThan(middleRpo);
  });

  it("distinguishes tailenders from top-order batters and respects free-hit rules", () => {
    const rng = makeRng(777);
    let batterRuns = 0;
    let batterWickets = 0;
    let tailRuns = 0;
    let tailWickets = 0;

    for (let i = 0; i < 1000; i += 1) {
      const b = generateDeliveryOutcome(rng, {
        legalBalls: 48,
        strikerRole: "batter",
        strikerBallsFaced: 14,
      });
      batterRuns += b.batterRuns;
      if (b.isWicket) batterWickets += 1;

      const t = generateDeliveryOutcome(rng, {
        legalBalls: 48,
        strikerRole: "bowler",
        strikerBallsFaced: 2,
      });
      tailRuns += t.batterRuns;
      if (t.isWicket) tailWickets += 1;
    }

    expect(batterRuns).toBeGreaterThan(tailRuns);
    expect(tailWickets).toBeGreaterThan(batterWickets);

    // Free-hit check: zero non-run-out dismissals & wides preserve free hit
    for (let i = 0; i < 500; i += 1) {
      const fh = generateDeliveryOutcome(rng, {
        legalBalls: 60,
        isFreeHit: true,
      });
      if (fh.isWicket) {
        expect(fh.wicketType).toBe("run_out");
      }
    }

    const base: PersistedDeliveryLike = {
      seq: 1,
      inningsNumber: 1,
      overNumber: 1,
      ballInOver: 1,
      isLegal: false,
      strikerId: "p1",
      nonStrikerId: "p2",
      bowlerId: "b1",
      batterRuns: 0,
      extraType: "no_ball",
      extraRuns: 1,
      totalRuns: 1,
      isWicket: false,
      wicketType: null,
      dismissedPlayerId: null,
      displayLabel: "1nb",
      createdAt: new Date(),
    };
    expect(isNextBallFreeHit([base])).toBe(true);
    expect(
      isNextBallFreeHit([
        base,
        { ...base, seq: 2, extraType: "wide", displayLabel: "1wd" },
      ])
    ).toBe(true);
    expect(
      isNextBallFreeHit([
        base,
        { ...base, seq: 2, isLegal: true, extraType: "none", extraRuns: 0, displayLabel: "4" },
      ])
    ).toBe(false);
  });
});
