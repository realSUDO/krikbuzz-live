import type {
  BatterStats,
  BowlerStats,
  ExtraType,
  FallOfWicket,
  OverSummary,
  PartnershipSnapshot,
  PlayerRecord,
  PlayerRole,
  PredictionBucket,
  ScoreSnapshot,
  WicketType,
} from '@krikbuzz/shared';

export type DeliveryOutcome = {
  batterRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedSide?: 'striker' | 'non_striker';
};

export type DeliveryContext = {
  inningsNumber?: 1 | 2;
  legalBalls?: number;
  maxOvers?: number;
  totalRuns?: number;
  wickets?: number;
  target?: number | null;
  strikerRole?: PlayerRole;
  strikerBallsFaced?: number;
  isFreeHit?: boolean;
};

export type PersistedDeliveryLike = {
  id: string;
  matchId: string;
  inningsId: string;
  seq: number;
  inningsNumber: number;
  overNumber: number;
  ballInOver: number;
  isLegal: boolean;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batterRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
  displayLabel: string;
  snapshotRuns: number;
  snapshotWickets: number;
  snapshotLegalBalls: number;
  createdAt: Date;
};

export type InningsState = {
  number: 1 | 2;
  battingTeamCode: string;
  bowlingTeamCode: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  extrasWide: number;
  extrasNoBall: number;
  extrasBye: number;
  extrasLegBye: number;
  maxOvers: number;
  target: number | null;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  lastBowlerId: string | null;
  battingOrder: string[];
  bowlingRotation: string[];
  dismissedIds: Set<string>;
  oversBowledByBowler?: Map<string, number>;
};

export type AppliedDeliveryResult = {
  seq: number;
  inningsNumber: 1 | 2;
  overNumber: number;
  ballInOver: number;
  isLegal: boolean;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batterRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
  displayLabel: string;
  snapshotRuns: number;
  snapshotWickets: number;
  snapshotLegalBalls: number;
  extrasWideDelta: number;
  extrasNoBallDelta: number;
  extrasByeDelta: number;
  extrasLegByeDelta: number;
  score: ScoreSnapshot;
  overCompleted: boolean;
  completedOverRuns: number | null;
  inningsEnded: boolean;
  matchEnded: boolean;
  targetSet: number | null;
  resultSummary: string | null;
  nextStrikerId: string;
  nextNonStrikerId: string;
  nextBowlerId: string;
};

export function isLegalExtra(extraType: ExtraType): boolean {
  return extraType !== 'wide' && extraType !== 'no_ball';
}

export function isBowlerCreditedWicket(wicketType: WicketType | null): boolean {
  return wicketType !== null && wicketType !== 'run_out';
}

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safe / 6);
  const ballsInOver = safe % 6;
  return `${completedOvers}.${ballsInOver}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number((runs / (legalBalls / 6)).toFixed(2));
}

export function calculateRequiredRunRate(
  target: number | null,
  runs: number,
  legalBalls: number,
  maxOvers: number,
): number | null {
  if (target === null) return null;
  const remainingRuns = Math.max(0, target - runs);
  const remainingBalls = Math.max(0, maxOvers * 6 - legalBalls);
  if (remainingBalls === 0) return null;
  if (remainingRuns === 0) return 0;
  return Number((remainingRuns / (remainingBalls / 6)).toFixed(2));
}

export function buildScoreSnapshot(
  runs: number,
  wickets: number,
  legalBalls: number,
): ScoreSnapshot {
  return {
    runs,
    wickets,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
  };
}

export function getPredictionBucket(overRuns: number): PredictionBucket {
  if (overRuns <= 5) return '0-5';
  if (overRuns <= 10) return '6-10';
  return '11+';
}

export function buildDisplayLabel(outcome: DeliveryOutcome): string {
  const { batterRuns, extraType, extraRuns, isWicket } = outcome;

  if (isWicket) {
    if (extraType === 'wide') return extraRuns > 1 ? `${extraRuns}wdW` : 'wdW';
    if (extraType === 'no_ball') return 'nbW';
    if (batterRuns > 0) return `${batterRuns}W`;
    return 'W';
  }

  switch (extraType) {
    case 'wide':
      return extraRuns > 0 ? `${extraRuns}wd` : 'wd';
    case 'no_ball': {
      const total = batterRuns + extraRuns;
      return total > 0 ? `${total}nb` : 'nb';
    }
    case 'bye':
      return `${extraRuns}b`;
    case 'leg_bye':
      return `${extraRuns}lb`;
    case 'none':
    default:
      return batterRuns === 0 ? '•' : String(batterRuns);
  }
}

export function getBowlingRotation(players: PlayerRecord[]): string[] {
  const sorted = [...players].sort((a, b) => b.battingOrder - a.battingOrder);
  const primary = sorted.filter(
    (p) => p.role === 'bowler' || p.role === 'all_rounder',
  );
  const chosen = primary.length >= 2 ? primary : sorted.filter((p) => p.role !== 'keeper');
  return chosen.slice(0, Math.min(5, chosen.length)).map((p) => p.id);
}

export function getMaxOversPerBowler(maxOvers: number): number {
  return Math.max(1, Math.ceil(maxOvers / 5));
}

export function isNextBallFreeHit(deliveries: PersistedDeliveryLike[]): boolean {
  // Walk backward skipping wides — wides do NOT consume an active free hit.
  for (let i = deliveries.length - 1; i >= 0; i -= 1) {
    const ball = deliveries[i]!;
    if (ball.extraType === 'wide') continue;
    return ball.extraType === 'no_ball';
  }
  return false;
}

export function computeCompletedOversByBowler(
  deliveries: PersistedDeliveryLike[],
): Map<string, number> {
  const legalByBowler = new Map<string, number>();
  for (const ball of deliveries) {
    if (!ball.isLegal) continue;
    legalByBowler.set(
      ball.bowlerId,
      (legalByBowler.get(ball.bowlerId) ?? 0) + 1,
    );
  }
  const overs = new Map<string, number>();
  for (const [id, legal] of legalByBowler) {
    overs.set(id, Math.floor(legal / 6));
  }
  return overs;
}

export function pickNextBowler(
  rotation: string[],
  currentBowlerId: string,
  completedOvers: number,
  options?: {
    oversBowledByBowler?: Map<string, number>;
    maxOversPerBowler?: number;
  },
): string {
  if (rotation.length === 0) return currentBowlerId;
  if (rotation.length === 1) return rotation[0]!;

  const oversMap = options?.oversBowledByBowler;
  const maxPerBowler = options?.maxOversPerBowler;

  // Context-aware T20 rotation: never consecutive overs, enforce 4-over max quota,
  // and balance overs fairly with phase-friendly offset so patterns stay varied.
  if (oversMap && maxPerBowler !== undefined) {
    const eligible = rotation.filter(
      (id) => id !== currentBowlerId && (oversMap.get(id) ?? 0) < maxPerBowler,
    );
    if (eligible.length > 0) {
      const startOffset =
        completedOvers >= 15
          ? 0 // Death: strike pacers at top of rotation
          : completedOvers >= 6
            ? 2 // Middle: vary spin/all-rounders
            : (completedOvers - 1) % eligible.length; // Powerplay: rotate openers cleanly

      let bestId = eligible[startOffset % eligible.length]!;
      let bestOvers = oversMap.get(bestId) ?? 0;

      for (let i = 0; i < eligible.length; i += 1) {
        const candidateId = eligible[(startOffset + i) % eligible.length]!;
        const candidateOvers = oversMap.get(candidateId) ?? 0;
        if (candidateOvers < bestOvers) {
          bestId = candidateId;
          bestOvers = candidateOvers;
        }
      }
      return bestId;
    }

    // Graceful fallback if every bowler in a small roster already hit quota
    const nonConsecutive = rotation.filter((id) => id !== currentBowlerId);
    if (nonConsecutive.length > 0) {
      return nonConsecutive[completedOvers % nonConsecutive.length]!;
    }
  }

  const candidate = rotation[completedOvers % rotation.length]!;
  if (candidate !== currentBowlerId) return candidate;

  const fallback = rotation.find((id) => id !== currentBowlerId);
  return fallback ?? currentBowlerId;
}

function getNextBatterId(
  battingOrder: string[],
  dismissedIds: Set<string>,
  activeIds: Set<string>,
): string | null {
  for (const playerId of battingOrder) {
    if (!dismissedIds.has(playerId) && !activeIds.has(playerId)) {
      return playerId;
    }
  }
  return null;
}

function validateOutcome(outcome: DeliveryOutcome): void {
  if (outcome.batterRuns < 0 || !Number.isInteger(outcome.batterRuns)) {
    throw new Error('batterRuns must be a non-negative integer');
  }
  if (outcome.extraRuns < 0 || !Number.isInteger(outcome.extraRuns)) {
    throw new Error('extraRuns must be a non-negative integer');
  }
  if (outcome.extraType === 'none' && outcome.extraRuns !== 0) {
    throw new Error('extraRuns must be 0 when extraType is none');
  }
  if (outcome.extraType === 'wide' && (outcome.batterRuns !== 0 || outcome.extraRuns < 1)) {
    throw new Error('wide requires batterRuns=0 and extraRuns>=1');
  }
  if (outcome.extraType === 'no_ball' && outcome.extraRuns < 1) {
    throw new Error('no_ball requires extraRuns>=1');
  }
  if (
    (outcome.extraType === 'bye' || outcome.extraType === 'leg_bye') &&
    (outcome.batterRuns !== 0 || outcome.extraRuns < 1)
  ) {
    throw new Error(`${outcome.extraType} requires batterRuns=0 and extraRuns>=1`);
  }
  if (outcome.isWicket && !outcome.wicketType) {
    throw new Error('wicketType is required when isWicket is true');
  }
  if (!outcome.isWicket && outcome.wicketType !== null) {
    throw new Error('wicketType must be null when isWicket is false');
  }
  if (
    outcome.extraType === 'wide' &&
    outcome.isWicket &&
    outcome.wicketType !== 'stumped' &&
    outcome.wicketType !== 'run_out' &&
    outcome.wicketType !== 'hit_wicket'
  ) {
    throw new Error(`Invalid wicketType ${outcome.wicketType} on wide`);
  }
  if (
    outcome.extraType === 'no_ball' &&
    outcome.isWicket &&
    outcome.wicketType !== 'run_out'
  ) {
    throw new Error(`Invalid wicketType ${outcome.wicketType} on no_ball`);
  }
}

export function applyDelivery(
  state: InningsState,
  seq: number,
  outcome: DeliveryOutcome,
  existingRunsInOver: number,
): AppliedDeliveryResult {
  validateOutcome(outcome);

  const isLegal = isLegalExtra(outcome.extraType);
  const overNumber = Math.floor(state.legalBalls / 6) + 1;
  const ballInOver = (state.legalBalls % 6) + 1;

  const totalRunsOnDelivery = outcome.batterRuns + outcome.extraRuns;
  const snapshotRuns = state.totalRuns + totalRunsOnDelivery;
  const snapshotWickets = state.wickets + (outcome.isWicket ? 1 : 0);
  const snapshotLegalBalls = state.legalBalls + (isLegal ? 1 : 0);

  const overCompleted = isLegal && snapshotLegalBalls % 6 === 0;
  const completedOverRuns = overCompleted
    ? existingRunsInOver + totalRunsOnDelivery
    : null;

  const dismissedPlayerId = outcome.isWicket
    ? outcome.dismissedSide === 'non_striker'
      ? state.nonStrikerId
      : state.strikerId
    : null;

  const nextDismissed = new Set(state.dismissedIds);
  if (dismissedPlayerId) {
    nextDismissed.add(dismissedPlayerId);
  }

  // Runs that rotate strike: runs off bat, byes, leg-byes (not wide/no-ball penalty)
  const strikeRuns =
    outcome.extraType === 'bye' || outcome.extraType === 'leg_bye'
      ? outcome.extraRuns
      : outcome.batterRuns;

  let nextStrikerId = state.strikerId;
  let nextNonStrikerId = state.nonStrikerId;

  if (strikeRuns % 2 === 1) {
    [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
  }

  if (dismissedPlayerId) {
    const survivingId =
      dismissedPlayerId === state.strikerId ? state.nonStrikerId : state.strikerId;
    const replacement = getNextBatterId(
      state.battingOrder,
      nextDismissed,
      new Set([survivingId]),
    );
    if (replacement) {
      if (nextStrikerId === dismissedPlayerId) {
        nextStrikerId = replacement;
      } else if (nextNonStrikerId === dismissedPlayerId) {
        nextNonStrikerId = replacement;
      }
    }
  }

  const maxLegalBalls = state.maxOvers * 6;
  const allOut = snapshotWickets >= 10;
  const oversExhausted = snapshotLegalBalls >= maxLegalBalls;
  const targetChased =
    state.number === 2 && state.target !== null && snapshotRuns >= state.target;

  const inningsEnded = allOut || oversExhausted || targetChased;
  const matchEnded = state.number === 2 && inningsEnded;

  let nextBowlerId = state.bowlerId;
  if (overCompleted && !inningsEnded) {
    [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
    nextBowlerId = pickNextBowler(
      state.bowlingRotation,
      state.bowlerId,
      Math.floor(snapshotLegalBalls / 6),
      state.oversBowledByBowler
        ? {
            oversBowledByBowler: state.oversBowledByBowler,
            maxOversPerBowler: getMaxOversPerBowler(state.maxOvers),
          }
        : undefined,
    );
  }

  let targetSet: number | null = null;
  let resultSummary: string | null = null;

  if (state.number === 1 && inningsEnded) {
    targetSet = snapshotRuns + 1;
  } else if (matchEnded && state.target !== null) {
    const firstInningsScore = state.target - 1;
    if (snapshotRuns >= state.target) {
      const wicketsLeft = 10 - snapshotWickets;
      resultSummary = `${state.battingTeamCode} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (snapshotRuns === firstInningsScore) {
      resultSummary = 'Match tied';
    } else {
      const margin = firstInningsScore - snapshotRuns;
      resultSummary = `${state.bowlingTeamCode} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  return {
    seq,
    inningsNumber: state.number,
    overNumber,
    ballInOver,
    isLegal,
    strikerId: state.strikerId,
    nonStrikerId: state.nonStrikerId,
    bowlerId: state.bowlerId,
    batterRuns: outcome.batterRuns,
    extraType: outcome.extraType,
    extraRuns: outcome.extraRuns,
    totalRuns: totalRunsOnDelivery,
    isWicket: outcome.isWicket,
    wicketType: outcome.wicketType,
    dismissedPlayerId,
    displayLabel: buildDisplayLabel(outcome),
    snapshotRuns,
    snapshotWickets,
    snapshotLegalBalls,
    extrasWideDelta: outcome.extraType === 'wide' ? outcome.extraRuns : 0,
    extrasNoBallDelta: outcome.extraType === 'no_ball' ? outcome.extraRuns : 0,
    extrasByeDelta: outcome.extraType === 'bye' ? outcome.extraRuns : 0,
    extrasLegByeDelta: outcome.extraType === 'leg_bye' ? outcome.extraRuns : 0,
    score: buildScoreSnapshot(snapshotRuns, snapshotWickets, snapshotLegalBalls),
    overCompleted,
    completedOverRuns,
    inningsEnded,
    matchEnded,
    targetSet,
    resultSummary,
    nextStrikerId,
    nextNonStrikerId,
    nextBowlerId,
  };
}

export function deriveActiveCrease(
  battingPlayers: PlayerRecord[],
  bowlingPlayers: PlayerRecord[],
  deliveries: PersistedDeliveryLike[],
): {
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  lastBowlerId: string | null;
  dismissedIds: Set<string>;
} {
  const orderedBatters = [...battingPlayers].sort(
    (a, b) => a.battingOrder - b.battingOrder,
  );
  const rotation = getBowlingRotation(bowlingPlayers);

  let strikerId = orderedBatters[0]?.id ?? '';
  let nonStrikerId = orderedBatters[1]?.id ?? orderedBatters[0]?.id ?? '';
  let bowlerId = rotation[0] ?? bowlingPlayers[0]?.id ?? '';
  let lastBowlerId: string | null = null;
  const dismissedIds = new Set<string>();
  const legalByBowler = new Map<string, number>();
  const battingOrder = orderedBatters.map((p) => p.id);

  for (const ball of deliveries) {
    strikerId = ball.strikerId;
    nonStrikerId = ball.nonStrikerId;
    bowlerId = ball.bowlerId;

    if (ball.isLegal) {
      legalByBowler.set(bowlerId, (legalByBowler.get(bowlerId) ?? 0) + 1);
    }

    if (ball.isWicket && ball.dismissedPlayerId) {
      dismissedIds.add(ball.dismissedPlayerId);
    }

    const strikeRuns =
      ball.extraType === 'bye' || ball.extraType === 'leg_bye'
        ? ball.extraRuns
        : ball.batterRuns;

    let nextStriker = strikerId;
    let nextNonStriker = nonStrikerId;

    if (strikeRuns % 2 === 1) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }

    if (ball.isWicket && ball.dismissedPlayerId) {
      const survivingId =
        ball.dismissedPlayerId === strikerId ? nonStrikerId : strikerId;
      const replacement = getNextBatterId(
        battingOrder,
        dismissedIds,
        new Set([survivingId]),
      );
      if (replacement) {
        if (nextStriker === ball.dismissedPlayerId) {
          nextStriker = replacement;
        } else if (nextNonStriker === ball.dismissedPlayerId) {
          nextNonStriker = replacement;
        }
      }
    }

    if (ball.isLegal && ball.snapshotLegalBalls % 6 === 0) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      lastBowlerId = bowlerId;
      const oversBowled = new Map<string, number>();
      for (const [id, legal] of legalByBowler) {
        oversBowled.set(id, Math.floor(legal / 6));
      }
      bowlerId = pickNextBowler(
        rotation,
        bowlerId,
        Math.floor(ball.snapshotLegalBalls / 6),
        { oversBowledByBowler: oversBowled, maxOversPerBowler: 4 },
      );
    }

    strikerId = nextStriker;
    nonStrikerId = nextNonStriker;
  }

  return {
    strikerId,
    nonStrikerId,
    bowlerId,
    lastBowlerId,
    dismissedIds,
  };
}

export function formatDismissal(
  wicketType: WicketType | null,
  bowlerName: string,
): string {
  switch (wicketType) {
    case 'bowled':
      return `b ${bowlerName}`;
    case 'caught':
      return `c field b ${bowlerName}`;
    case 'lbw':
      return `lbw b ${bowlerName}`;
    case 'stumped':
      return `st wk b ${bowlerName}`;
    case 'hit_wicket':
      return `hit wkt b ${bowlerName}`;
    case 'run_out':
      return 'run out';
    default:
      return 'out';
  }
}

export function computeBatterStats(
  battingPlayers: PlayerRecord[],
  deliveries: PersistedDeliveryLike[],
  playersById: Map<string, PlayerRecord>,
  activeStrikerId: string,
  activeNonStrikerId: string,
  inningsCompleted: boolean,
): BatterStats[] {
  const stats = new Map<string, BatterStats>();

  const ensureBatter = (player: PlayerRecord): BatterStats => {
    let row = stats.get(player.id);
    if (!row) {
      row = {
        playerId: player.id,
        name: player.name,
        teamCode: player.teamCode,
        battingOrder: player.battingOrder,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: 'not out',
        isStriker: !inningsCompleted && player.id === activeStrikerId,
        isNonStriker: !inningsCompleted && player.id === activeNonStrikerId,
      };
      stats.set(player.id, row);
    }
    return row;
  };

  for (const ball of deliveries) {
    const striker = playersById.get(ball.strikerId);
    const nonStriker = playersById.get(ball.nonStrikerId);
    if (striker) {
      const row = ensureBatter(striker);
      row.runs += ball.batterRuns;
      // Standard ICC rule: wides do NOT count as a ball faced; no-balls DO.
      if (ball.extraType !== 'wide') {
        row.balls += 1;
      }
      if (ball.batterRuns === 4 && ball.extraType !== 'bye' && ball.extraType !== 'leg_bye') {
        row.fours += 1;
      }
      if (ball.batterRuns === 6 && ball.extraType !== 'bye' && ball.extraType !== 'leg_bye') {
        row.sixes += 1;
      }
    }
    if (nonStriker) {
      ensureBatter(nonStriker);
    }
    if (ball.isWicket && ball.dismissedPlayerId) {
      const dismissedPlayer = playersById.get(ball.dismissedPlayerId);
      if (dismissedPlayer) {
        const dRow = ensureBatter(dismissedPlayer);
        const bowlerName = playersById.get(ball.bowlerId)?.name ?? 'Bowler';
        dRow.isOut = true;
        dRow.dismissal = formatDismissal(ball.wicketType, bowlerName);
        dRow.isStriker = false;
        dRow.isNonStriker = false;
      }
    }
  }

  // Ensure active openers appear even before ball 1 is bowled
  if (deliveries.length === 0) {
    const sorted = [...battingPlayers].sort((a, b) => a.battingOrder - b.battingOrder);
    for (const p of sorted.slice(0, 2)) {
      ensureBatter(p);
    }
  } else {
    const striker = playersById.get(activeStrikerId);
    const nonStriker = playersById.get(activeNonStrikerId);
    if (striker && !stats.get(striker.id)?.isOut) ensureBatter(striker);
    if (nonStriker && !stats.get(nonStriker.id)?.isOut) ensureBatter(nonStriker);
  }

  return [...stats.values()]
    .map((row) => ({
      ...row,
      strikeRate:
        row.balls > 0 ? Number(((row.runs / row.balls) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => a.battingOrder - b.battingOrder);
}

export function computeBowlerStats(
  deliveries: PersistedDeliveryLike[],
  playersById: Map<string, PlayerRecord>,
  currentBowlerId: string,
  inningsCompleted: boolean,
): BowlerStats[] {
  type Accum = {
    playerId: string;
    name: string;
    teamCode: string;
    legalBalls: number;
    runsConceded: number;
    wickets: number;
    dots: number;
    overRuns: Map<number, { legal: number; conceded: number }>;
  };

  const map = new Map<string, Accum>();

  for (const ball of deliveries) {
    let row = map.get(ball.bowlerId);
    if (!row) {
      const player = playersById.get(ball.bowlerId);
      row = {
        playerId: ball.bowlerId,
        name: player?.name ?? 'Bowler',
        teamCode: player?.teamCode ?? '',
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
        dots: 0,
        overRuns: new Map(),
      };
      map.set(ball.bowlerId, row);
    }

    if (ball.isLegal) {
      row.legalBalls += 1;
    }

    // Byes and leg-byes are NOT charged to the bowler.
    const chargedToBowler =
      ball.extraType === 'bye' || ball.extraType === 'leg_bye'
        ? 0
        : ball.batterRuns + ball.extraRuns;
    row.runsConceded += chargedToBowler;

    if (ball.isLegal && chargedToBowler === 0 && !ball.isWicket) {
      row.dots += 1;
    }

    if (ball.isWicket && isBowlerCreditedWicket(ball.wicketType)) {
      row.wickets += 1;
    }

    const overEntry = row.overRuns.get(ball.overNumber) ?? { legal: 0, conceded: 0 };
    if (ball.isLegal) overEntry.legal += 1;
    overEntry.conceded += chargedToBowler;
    row.overRuns.set(ball.overNumber, overEntry);
  }

  return [...map.values()].map((row) => {
    let maidens = 0;
    for (const o of row.overRuns.values()) {
      if (o.legal === 6 && o.conceded === 0) maidens += 1;
    }
    const economy =
      row.legalBalls > 0
        ? Number((row.runsConceded / (row.legalBalls / 6)).toFixed(2))
        : 0;

    return {
      playerId: row.playerId,
      name: row.name,
      teamCode: row.teamCode,
      legalBalls: row.legalBalls,
      overs: formatOvers(row.legalBalls),
      maidens,
      runsConceded: row.runsConceded,
      wickets: row.wickets,
      dots: row.dots,
      economy,
      isCurrent: !inningsCompleted && row.playerId === currentBowlerId,
    };
  });
}

export function computeFallOfWickets(
  deliveries: PersistedDeliveryLike[],
  playersById: Map<string, PlayerRecord>,
): FallOfWicket[] {
  const fow: FallOfWicket[] = [];
  let legalBalls = 0;
  let score = 0;
  let wicketNumber = 0;

  for (const ball of deliveries) {
    score += ball.totalRuns;
    if (ball.isLegal) {
      legalBalls += 1;
    }
    if (ball.isWicket) {
      wicketNumber += 1;
      const dismissedId = ball.dismissedPlayerId ?? ball.strikerId;
      const batterName = playersById.get(dismissedId)?.name ?? 'Batter';
      const bowlerName = playersById.get(ball.bowlerId)?.name ?? 'Bowler';
      const dismissal = formatDismissal(ball.wicketType, bowlerName);
      fow.push({
        wicketNumber,
        score,
        overs: formatOvers(legalBalls),
        batterName,
        dismissal,
      });
    }
  }

  return fow;
}

export function computeCurrentPartnership(
  deliveries: PersistedDeliveryLike[],
  playersById: Map<string, PlayerRecord>,
  activeStrikerId: string,
  activeNonStrikerId: string,
  inningsCompleted: boolean,
): PartnershipSnapshot | null {
  if (inningsCompleted || deliveries.length === 0) return null;

  let runs = 0;
  let balls = 0;
  for (let i = deliveries.length - 1; i >= 0; i -= 1) {
    const ball = deliveries[i]!;
    if (ball.isWicket) break;
    runs += ball.totalRuns;
    if (ball.extraType !== 'wide') {
      balls += 1;
    }
  }

  return {
    runs,
    balls,
    batter1Name: playersById.get(activeStrikerId)?.name ?? 'Batter',
    batter2Name: playersById.get(activeNonStrikerId)?.name ?? 'Batter',
  };
}

export function computeRecentOvers(
  deliveries: PersistedDeliveryLike[],
  playersById: Map<string, PlayerRecord>,
  inningsCompleted: boolean,
): OverSummary[] {
  const map = new Map<string, OverSummary>();

  for (const ball of deliveries) {
    const key = `${ball.inningsNumber}:${ball.overNumber}`;
    let summary = map.get(key);
    if (!summary) {
      summary = {
        innings: ball.inningsNumber,
        over: ball.overNumber,
        bowlerId: ball.bowlerId,
        bowlerName: playersById.get(ball.bowlerId)?.name ?? 'Bowler',
        totalRuns: 0,
        wickets: 0,
        legalBalls: 0,
        isComplete: false,
        balls: [],
      };
      map.set(key, summary);
    }

    summary.totalRuns += ball.totalRuns;
    if (ball.isWicket) summary.wickets += 1;
    if (ball.isLegal) summary.legalBalls += 1;
    summary.isComplete = summary.legalBalls >= 6 || inningsCompleted;
    summary.balls.push({
      seq: ball.seq,
      label: ball.displayLabel,
      isLegal: ball.isLegal,
      isWicket: ball.isWicket,
      batterRuns: ball.batterRuns,
      extraType: ball.extraType,
    });
  }

  return [...map.values()].sort((a, b) =>
    a.innings !== b.innings ? a.innings - b.innings : a.over - b.over,
  );
}

type OutcomeWeights = {
  dot: number;
  one: number;
  two: number;
  three: number;
  four: number;
  six: number;
  wide: number;
  noBall: number;
  bye: number;
  legBye: number;
  wicket: number;
};

function getPhaseWeights(overIndex: number, maxOvers: number): OutcomeWeights {
  const ppEnd = Math.max(1, Math.round(maxOvers * 0.3)); // Over 6 in T20
  const midEnd = Math.max(ppEnd + 1, Math.round(maxOvers * 0.75)); // Over 15 in T20

  // Powerplay (overs 1–6): restrictions up → crisp 4s & dots, moderate wickets
  if (overIndex < ppEnd) {
    return {
      dot: 0.38,
      one: 0.25,
      two: 0.06,
      three: 0.01,
      four: 0.145,
      six: 0.055,
      wide: 0.032,
      noBall: 0.006,
      bye: 0.005,
      legBye: 0.014,
      wicket: 0.043,
    };
  }

  // Middle overs (overs 7–15): rotation squeeze, more 1s/2s, fewer boundaries
  if (overIndex < midEnd) {
    return {
      dot: 0.31,
      one: 0.39,
      two: 0.08,
      three: 0.008,
      four: 0.085,
      six: 0.042,
      wide: 0.026,
      noBall: 0.004,
      bye: 0.005,
      legBye: 0.012,
      wicket: 0.038,
    };
  }

  // Death overs (overs 16–20): aggressive hitting, yorker wickets, extra wides
  return {
    dot: 0.26,
    one: 0.27,
    two: 0.09,
    three: 0.01,
    four: 0.135,
    six: 0.105,
    wide: 0.042,
    noBall: 0.009,
    bye: 0.006,
    legBye: 0.01,
    wicket: 0.063,
  };
}

function normalizePick(weights: OutcomeWeights, roll: number): keyof OutcomeWeights {
  const keys = Object.keys(weights) as Array<keyof OutcomeWeights>;
  const total = keys.reduce((sum, key) => sum + Math.max(0, weights[key]), 0);
  let target = roll * total;
  for (const key of keys) {
    const val = Math.max(0, weights[key]);
    target -= val;
    if (target <= 0) return key;
  }
  return 'dot';
}

export function generateDeliveryOutcome(
  rng: () => number = Math.random,
  context: DeliveryContext = {},
): DeliveryOutcome {
  const maxOvers = context.maxOvers ?? 20;
  const legalBalls = context.legalBalls ?? 0;
  const overIndex = Math.floor(legalBalls / 6);
  const w = getPhaseWeights(overIndex, maxOvers);

  // 1. Batter role adjustment (tailenders don't bat like top-order batters)
  const role = context.strikerRole ?? 'batter';
  if (role === 'bowler') {
    w.dot *= 1.38;
    w.four *= 0.48;
    w.six *= 0.32;
    w.one *= 0.85;
    w.wicket *= 1.75;
  } else if (role === 'all_rounder') {
    w.six *= 1.12;
    w.wicket *= 1.08;
  }

  // 2. Set-batter curve based on balls faced
  const ballsFaced = context.strikerBallsFaced ?? 6;
  if (role !== 'bowler') {
    if (ballsFaced <= 3) {
      w.dot *= 1.18;
      w.wicket *= 1.25;
      w.four *= 0.85;
      w.six *= 0.72;
    } else if (ballsFaced >= 35) {
      // Deep innings: still timing the ball well, but fatigue/slog risk creeps back up
      w.dot *= 0.82;
      w.four *= 1.12;
      w.six *= 1.2;
      w.wicket *= 1.18;
    } else if (ballsFaced >= 22) {
      w.dot *= 0.84;
      w.four *= 1.14;
      w.six *= 1.18;
      w.wicket *= 0.96;
    } else if (ballsFaced >= 11) {
      w.dot *= 0.89;
      w.four *= 1.1;
      w.six *= 1.12;
      w.wicket *= 0.92;
    }
  }

  // 3. Innings 2 chase pressure (required run rate)
  if (
    context.inningsNumber === 2 &&
    context.target !== null &&
    context.target !== undefined &&
    context.totalRuns !== undefined
  ) {
    const ballsLeft = Math.max(1, maxOvers * 6 - legalBalls);
    const runsNeeded = Math.max(0, context.target - context.totalRuns);
    const rrr = runsNeeded / (ballsLeft / 6);

    if (rrr <= 6.5) {
      // Comfortable cruise — minimize silly wickets
      w.one *= 1.14;
      w.dot *= 1.08;
      w.six *= 0.72;
      w.wicket *= 0.78;
    } else if (rrr >= 12.5) {
      // Desperate hitting — high ceiling, steep collapse risk under scoreboard pressure
      w.six *= 1.3;
      w.four *= 1.13;
      w.dot *= 1.04;
      w.one *= 0.78;
      w.wicket *= 1.44;
    } else if (rrr >= 9.5) {
      // Elevated chase pressure — harder to clear the rope cleanly
      w.six *= 1.11;
      w.four *= 1.06;
      w.dot *= 1.02;
      w.wicket *= 1.18;
    }

    // Final-over nerves when a tight chase goes down to the last 6 balls
    if (ballsLeft <= 6 && runsNeeded > 0 && runsNeeded <= 16) {
      w.dot *= 1.12;
      w.wicket *= 1.15;
      w.two *= 1.1;
    }
  }

  // 4. Lower-order caution when wickets have piled up before death overs
  const wicketsLost = context.wickets ?? 0;
  if (wicketsLost >= 5 && overIndex < Math.round(maxOvers * 0.75)) {
    w.dot *= 1.1;
    w.one *= 1.06;
    w.six *= 0.85;
    w.wicket *= 0.92;
  }

  // 5. Free hit after a no-ball: batter swings harder, non-run-out wickets impossible
  if (context.isFreeHit) {
    w.four *= 1.55;
    w.six *= 1.9;
    w.dot *= 0.65;
    w.wicket *= 0.12; // Only run_out allowed below
  }

  const pick = normalizePick(w, rng());

  switch (pick) {
    case 'dot':
      return { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
    case 'one':
      return { batterRuns: 1, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
    case 'two':
      return { batterRuns: 2, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
    case 'three':
      return { batterRuns: 3, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
    case 'four':
      return { batterRuns: 4, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
    case 'six':
      return { batterRuns: 6, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
    case 'wide':
      return {
        batterRuns: 0,
        extraType: 'wide',
        extraRuns: rng() < 0.08 ? 2 : 1,
        isWicket: false,
        wicketType: null,
      };
    case 'noBall': {
      const nbRoll = rng();
      const offBat = nbRoll < 0.4 ? 0 : nbRoll < 0.7 ? 1 : nbRoll < 0.9 ? 4 : 6;
      return {
        batterRuns: offBat,
        extraType: 'no_ball',
        extraRuns: 1,
        isWicket: false,
        wicketType: null,
      };
    }
    case 'bye':
      return {
        batterRuns: 0,
        extraType: 'bye',
        extraRuns: rng() < 0.15 ? 2 : 1,
        isWicket: false,
        wicketType: null,
      };
    case 'legBye':
      return {
        batterRuns: 0,
        extraType: 'leg_bye',
        extraRuns: rng() < 0.18 ? 2 : 1,
        isWicket: false,
        wicketType: null,
      };
    case 'wicket': {
      if (context.isFreeHit) {
        return {
          batterRuns: 0,
          extraType: 'none',
          extraRuns: 0,
          isWicket: true,
          wicketType: 'run_out',
          dismissedSide: rng() < 0.4 ? 'non_striker' : 'striker',
        };
      }

      const wRoll = rng();
      const wicketType: WicketType =
        wRoll < 0.64
          ? 'caught'
          : wRoll < 0.81
            ? 'bowled'
            : wRoll < 0.885
              ? 'lbw'
              : wRoll < 0.965
                ? 'run_out'
                : wRoll < 0.996
                  ? 'stumped'
                  : 'hit_wicket';

      return {
        batterRuns: 0,
        extraType: 'none',
        extraRuns: 0,
        isWicket: true,
        wicketType,
        dismissedSide:
          wicketType === 'run_out' && rng() < 0.4 ? 'non_striker' : 'striker',
      };
    }
  }
}
