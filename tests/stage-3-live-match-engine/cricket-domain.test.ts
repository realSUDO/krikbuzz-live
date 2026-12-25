import { describe, expect, it } from 'vitest';
import type { PlayerRecord } from '@krikbuzz/shared';
import {
  applyDelivery,
  buildDisplayLabel,
  calculateRequiredRunRate,
  calculateRunRate,
  computeBatterStats,
  computeBowlerStats,
  computeRecentOvers,
  deriveActiveCrease,
  formatOvers,
  generateDeliveryOutcome,
  getBowlingRotation,
  getPredictionBucket,
  isBowlerCreditedWicket,
  isLegalExtra,
  type DeliveryOutcome,
  type InningsState,
  type PersistedDeliveryLike,
} from '../../apps/api/src/domain/cricket.js';

function makeTeam(code: string): PlayerRecord[] {
  return Array.from({ length: 11 }, (_, i) => ({
    id: `${code}:${i + 1}`,
    matchId: 'test',
    teamCode: code,
    name: `${code} Player ${i + 1}`,
    role: i === 4 ? 'keeper' : i >= 7 ? 'bowler' : i >= 5 ? 'all_rounder' : 'batter',
    battingOrder: i + 1,
  }));
}

function makeBaseState(overrides: Partial<InningsState> = {}): InningsState {
  const ind = makeTeam('IND');
  const aus = makeTeam('AUS');
  return {
    number: 1,
    battingTeamCode: 'IND',
    bowlingTeamCode: 'AUS',
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    extrasWide: 0,
    extrasNoBall: 0,
    extrasBye: 0,
    extrasLegBye: 0,
    maxOvers: 2,
    target: null,
    strikerId: ind[0]!.id,
    nonStrikerId: ind[1]!.id,
    bowlerId: getBowlingRotation(aus)[0]!,
    lastBowlerId: null,
    battingOrder: ind.map((p) => p.id),
    bowlingRotation: getBowlingRotation(aus),
    dismissedIds: new Set<string>(),
    ...overrides,
  };
}

function toPersisted(
  applied: ReturnType<typeof applyDelivery>,
  inningsId = 'test:1',
): PersistedDeliveryLike {
  return {
    id: `test:${applied.seq}`,
    matchId: 'test',
    inningsId,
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
    snapshotRuns: applied.snapshotRuns,
    snapshotWickets: applied.snapshotWickets,
    snapshotLegalBalls: applied.snapshotLegalBalls,
    createdAt: new Date(),
  };
}

describe('Stage 3 — Cricket domain engine', () => {
  it('formats overs and calculates CRR / RRR strictly from legal balls', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(119)).toBe('19.5');
    expect(formatOvers(120)).toBe('20.0');

    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(12, 6)).toBe(12);
    expect(calculateRunRate(9, 12)).toBe(4.5);

    expect(calculateRequiredRunRate(null, 50, 30, 20)).toBeNull();
    expect(calculateRequiredRunRate(150, 120, 108, 20)).toBe(15); // 30 off 12 balls
    expect(calculateRequiredRunRate(150, 150, 114, 20)).toBe(0);
    expect(calculateRequiredRunRate(150, 140, 120, 20)).toBeNull();
  });

  it('classifies legal vs illegal deliveries, display labels, and wicket credits', () => {
    expect(isLegalExtra('none')).toBe(true);
    expect(isLegalExtra('bye')).toBe(true);
    expect(isLegalExtra('leg_bye')).toBe(true);
    expect(isLegalExtra('wide')).toBe(false);
    expect(isLegalExtra('no_ball')).toBe(false);

    expect(isBowlerCreditedWicket('bowled')).toBe(true);
    expect(isBowlerCreditedWicket('caught')).toBe(true);
    expect(isBowlerCreditedWicket('lbw')).toBe(true);
    expect(isBowlerCreditedWicket('stumped')).toBe(true);
    expect(isBowlerCreditedWicket('hit_wicket')).toBe(true);
    expect(isBowlerCreditedWicket('run_out')).toBe(false);
    expect(isBowlerCreditedWicket(null)).toBe(false);

    expect(buildDisplayLabel({ batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null })).toBe('•');
    expect(buildDisplayLabel({ batterRuns: 4, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null })).toBe('4');
    expect(buildDisplayLabel({ batterRuns: 0, extraType: 'wide', extraRuns: 1, isWicket: false, wicketType: null })).toBe('1wd');
    expect(buildDisplayLabel({ batterRuns: 4, extraType: 'no_ball', extraRuns: 1, isWicket: false, wicketType: null })).toBe('5nb');
    expect(buildDisplayLabel({ batterRuns: 0, extraType: 'bye', extraRuns: 2, isWicket: false, wicketType: null })).toBe('2b');
    expect(buildDisplayLabel({ batterRuns: 0, extraType: 'leg_bye', extraRuns: 1, isWicket: false, wicketType: null })).toBe('1lb');
    expect(buildDisplayLabel({ batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: true, wicketType: 'caught' })).toBe('W');
  });

  it('handles wides and no-balls without advancing legal_balls or over count', () => {
    const state = makeBaseState();

    // Wide on ball 1 of over 1
    const r1 = applyDelivery(state, 1, {
      batterRuns: 0,
      extraType: 'wide',
      extraRuns: 1,
      isWicket: false,
      wicketType: null,
    }, 0);

    expect(r1.isLegal).toBe(false);
    expect(r1.overNumber).toBe(1);
    expect(r1.ballInOver).toBe(1);
    expect(r1.snapshotRuns).toBe(1);
    expect(r1.snapshotLegalBalls).toBe(0);
    expect(r1.score.overs).toBe('0.0');
    expect(r1.extrasWideDelta).toBe(1);

    // No-ball with boundary (4 off bat + 1 penalty = 5 total)
    const r2 = applyDelivery(
      { ...state, totalRuns: r1.snapshotRuns, extrasWide: 1 },
      2,
      { batterRuns: 4, extraType: 'no_ball', extraRuns: 1, isWicket: false, wicketType: null },
      1,
    );

    expect(r2.isLegal).toBe(false);
    expect(r2.overNumber).toBe(1);
    expect(r2.ballInOver).toBe(1);
    expect(r2.totalRuns).toBe(5);
    expect(r2.snapshotRuns).toBe(6);
    expect(r2.snapshotLegalBalls).toBe(0);
    expect(r2.score.overs).toBe('0.0');
    expect(r2.extrasNoBallDelta).toBe(1);
  });

  it('computes ICC batter balls faced & bowler economy accurately across extras and run outs', () => {
    const ind = makeTeam('IND');
    const aus = makeTeam('AUS');
    const playersById = new Map([...ind, ...aus].map((p) => [p.id, p]));
    let state = makeBaseState();
    const history: PersistedDeliveryLike[] = [];

    const outcomes: DeliveryOutcome[] = [
      { batterRuns: 0, extraType: 'wide', extraRuns: 1, isWicket: false, wicketType: null }, // NOT ball faced, charged to bowler
      { batterRuns: 4, extraType: 'no_ball', extraRuns: 1, isWicket: false, wicketType: null }, // IS ball faced, +4 batter, +5 bowler
      { batterRuns: 0, extraType: 'bye', extraRuns: 2, isWicket: false, wicketType: null }, // legal, NOT charged to bowler
      { batterRuns: 1, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null }, // legal, strike swaps
      { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: true, wicketType: 'run_out' }, // NOT credited to bowler
      { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: true, wicketType: 'bowled' }, // credited to bowler
    ];

    outcomes.forEach((outcome, i) => {
      const applied = applyDelivery(state, i + 1, outcome, 0);
      history.push(toPersisted(applied));
      state = {
        ...state,
        totalRuns: applied.snapshotRuns,
        wickets: applied.snapshotWickets,
        legalBalls: applied.snapshotLegalBalls,
        strikerId: applied.nextStrikerId,
        nonStrikerId: applied.nextNonStrikerId,
        bowlerId: applied.nextBowlerId,
        dismissedIds: applied.dismissedPlayerId
          ? new Set([...state.dismissedIds, applied.dismissedPlayerId])
          : state.dismissedIds,
      };
    });

    const batters = computeBatterStats(
      ind,
      history,
      playersById,
      state.strikerId,
      state.nonStrikerId,
      false,
    );
    const opener1 = batters.find((b) => b.playerId === ind[0]!.id)!;
    // Opener 1 faced: NB(4), bye(2), single(1) -> wide excluded -> 3 balls, 5 runs, 1 four
    expect(opener1.runs).toBe(5);
    expect(opener1.balls).toBe(3);
    expect(opener1.fours).toBe(1);

    const bowlers = computeBowlerStats(history, playersById, state.bowlerId, false);
    const bowler = bowlers[0]!;
    expect(bowler.legalBalls).toBe(4);
    // Charged: 1 (wide) + 5 (no-ball) + 0 (bye!) + 1 + 0 + 0 = 7
    expect(bowler.runsConceded).toBe(7);
    // Only bowled counts, not run out
    expect(bowler.wickets).toBe(1);
    expect(bowler.overs).toBe('0.4');
  });

  it('rotates strike on odd runs, end of over, and prevents consecutive overs by same bowler', () => {
    const ind = makeTeam('IND');
    const aus = makeTeam('AUS');
    let state = makeBaseState();
    const firstBowler = state.bowlerId;
    const history: PersistedDeliveryLike[] = [];

    // Over 1: 1, 0, 0, 0, 0, 0
    const seq: DeliveryOutcome[] = [
      { batterRuns: 1, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
    ];

    let overRuns = 0;
    seq.forEach((outcome, i) => {
      const applied = applyDelivery(state, i + 1, outcome, overRuns);
      overRuns += applied.totalRuns;
      history.push(toPersisted(applied));
      state = {
        ...state,
        totalRuns: applied.snapshotRuns,
        wickets: applied.snapshotWickets,
        legalBalls: applied.snapshotLegalBalls,
        strikerId: applied.nextStrikerId,
        nonStrikerId: applied.nextNonStrikerId,
        bowlerId: applied.nextBowlerId,
      };
      if (i === 0) {
        // After single, non-striker takes strike
        expect(applied.nextStrikerId).toBe(ind[1]!.id);
      }
      if (i === 5) {
        // Over completed: strike swaps back to opener 1, bowler changes
        expect(applied.overCompleted).toBe(true);
        expect(applied.completedOverRuns).toBe(1);
        expect(applied.nextStrikerId).toBe(ind[0]!.id);
        expect(applied.nextBowlerId).not.toBe(firstBowler);
      }
    });

    // Deriving active crease purely from DB history must match state exactly
    const derived = deriveActiveCrease(ind, aus, history);
    expect(derived.strikerId).toBe(state.strikerId);
    expect(derived.nonStrikerId).toBe(state.nonStrikerId);
    expect(derived.bowlerId).toBe(state.bowlerId);

    const overs = computeRecentOvers(
      history,
      new Map([...ind, ...aus].map((p) => [p.id, p])),
      false,
    );
    expect(overs).toHaveLength(1);
    expect(overs[0]!.isComplete).toBe(true);
    expect(overs[0]!.totalRuns).toBe(1);
  });

  it('transitions innings 1 -> innings 2 and resolves chase, tie, and win by runs', () => {
    // 1-over innings 1 ending with 10 runs -> target 11
    const inn1State = makeBaseState({ maxOvers: 1, legalBalls: 5, totalRuns: 4 });
    const endInn1 = applyDelivery(
      inn1State,
      6,
      { batterRuns: 6, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      4,
    );
    expect(endInn1.inningsEnded).toBe(true);
    expect(endInn1.matchEnded).toBe(false);
    expect(endInn1.targetSet).toBe(11);

    // Chase victory
    const inn2Chase = makeBaseState({
      number: 2,
      battingTeamCode: 'AUS',
      bowlingTeamCode: 'IND',
      maxOvers: 1,
      target: 11,
      totalRuns: 8,
      wickets: 2,
      legalBalls: 3,
    });
    const chased = applyDelivery(
      inn2Chase,
      10,
      { batterRuns: 4, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      8,
    );
    expect(chased.inningsEnded).toBe(true);
    expect(chased.matchEnded).toBe(true);
    expect(chased.resultSummary).toBe('AUS won by 8 wickets');

    // Tie on final ball
    const inn2Tie = makeBaseState({
      number: 2,
      battingTeamCode: 'AUS',
      bowlingTeamCode: 'IND',
      maxOvers: 1,
      target: 11,
      totalRuns: 10,
      legalBalls: 5,
    });
    const tied = applyDelivery(
      inn2Tie,
      12,
      { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      10,
    );
    expect(tied.matchEnded).toBe(true);
    expect(tied.resultSummary).toBe('Match tied');

    // Win by runs (defending team)
    const inn2Short = makeBaseState({
      number: 2,
      battingTeamCode: 'AUS',
      bowlingTeamCode: 'IND',
      maxOvers: 1,
      target: 11,
      totalRuns: 7,
      legalBalls: 5,
    });
    const defended = applyDelivery(
      inn2Short,
      12,
      { batterRuns: 1, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null },
      7,
    );
    expect(defended.matchEnded).toBe(true);
    expect(defended.resultSummary).toBe('IND won by 2 runs');
  });

  it('rejects invalid outcome combinations and maps prediction buckets cleanly', () => {
    const state = makeBaseState();
    expect(() =>
      applyDelivery(
        state,
        1,
        { batterRuns: 4, extraType: 'wide', extraRuns: 1, isWicket: false, wicketType: null },
        0,
      ),
    ).toThrow(/wide/);

    expect(() =>
      applyDelivery(
        state,
        1,
        { batterRuns: 0, extraType: 'no_ball', extraRuns: 1, isWicket: true, wicketType: 'bowled' },
        0,
      ),
    ).toThrow(/no_ball/);

    expect(getPredictionBucket(0)).toBe('0-5');
    expect(getPredictionBucket(5)).toBe('0-5');
    expect(getPredictionBucket(6)).toBe('6-10');
    expect(getPredictionBucket(10)).toBe('6-10');
    expect(getPredictionBucket(11)).toBe('11+');
  });

  it('generates valid outcomes across 1000 deterministic ticks', () => {
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const state = makeBaseState({ maxOvers: 20 });
    for (let i = 0; i < 1000; i++) {
      const outcome = generateDeliveryOutcome(rng);
      const res = applyDelivery(state, i + 1, outcome, 0);
      expect(res.totalRuns).toBe(outcome.batterRuns + outcome.extraRuns);
      expect(res.ballInOver).toBeGreaterThanOrEqual(1);
      expect(res.ballInOver).toBeLessThanOrEqual(6);
    }
  });
});
