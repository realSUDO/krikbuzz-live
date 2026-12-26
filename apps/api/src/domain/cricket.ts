import type {
  BatterStats,
  BowlerStats,
  ExtraType,
  FallOfWicket,
  OverSummary,
  PartnershipSnapshot,
  PlayerRecord,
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

export function pickNextBowler(
  rotation: string[],
  currentBowlerId: string,
  completedOvers: number,
): string {
  if (rotation.length === 0) return currentBowlerId;
  if (rotation.length === 1) return rotation[0]!;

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
  const battingOrder = orderedBatters.map((p) => p.id);

  for (const ball of deliveries) {
    strikerId = ball.strikerId;
    nonStrikerId = ball.nonStrikerId;
    bowlerId = ball.bowlerId;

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
      bowlerId = pickNextBowler(
        rotation,
        bowlerId,
        Math.floor(ball.snapshotLegalBalls / 6),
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

export function generateDeliveryOutcome(rng: () => number = Math.random): DeliveryOutcome {
  const roll = rng();

  // Weighted T20 probabilities (~8.1–8.5 RPO, occasional extras & wickets)
  if (roll < 0.28) {
    return { batterRuns: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
  }
  if (roll < 0.60) {
    return { batterRuns: 1, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
  }
  if (roll < 0.70) {
    return { batterRuns: 2, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
  }
  if (roll < 0.72) {
    return { batterRuns: 3, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
  }
  if (roll < 0.84) {
    return { batterRuns: 4, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
  }
  if (roll < 0.90) {
    return { batterRuns: 6, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: null };
  }
  if (roll < 0.935) {
    return { batterRuns: 0, extraType: 'wide', extraRuns: 1, isWicket: false, wicketType: null };
  }
  if (roll < 0.95) {
    const offBat = rng() < 0.35 ? 4 : rng() < 0.65 ? 1 : 0;
    return { batterRuns: offBat, extraType: 'no_ball', extraRuns: 1, isWicket: false, wicketType: null };
  }
  if (roll < 0.96) {
    return { batterRuns: 0, extraType: 'bye', extraRuns: 1, isWicket: false, wicketType: null };
  }
  if (roll < 0.97) {
    return { batterRuns: 0, extraType: 'leg_bye', extraRuns: 1, isWicket: false, wicketType: null };
  }

  const wRoll = rng();
  const wicketType: WicketType =
    wRoll < 0.45
      ? 'caught'
      : wRoll < 0.65
        ? 'bowled'
        : wRoll < 0.78
          ? 'lbw'
          : wRoll < 0.88
            ? 'run_out'
            : wRoll < 0.96
              ? 'stumped'
              : 'hit_wicket';

  return {
    batterRuns: 0,
    extraType: 'none',
    extraRuns: 0,
    isWicket: true,
    wicketType,
    dismissedSide: wicketType === 'run_out' && rng() < 0.4 ? 'non_striker' : 'striker',
  };
}
