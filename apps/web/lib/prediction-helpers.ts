import type {
  LeaderboardEntry,
  MatchStatus,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from "@krikbuzz/shared";
import type { BallDetail } from "@/components/match-centre/types";

export type PredictionSettlementSummary = {
  innings: number;
  over: number;
  predictedBucket: PredictionBucket;
  actualRuns: number;
  actualBucket: PredictionBucket;
  pointsAwarded: 0 | 3 | 10;
  outcome: "exact" | "adjacent" | "miss";
};

export type ActiveInProgressPrediction = {
  innings: number;
  over: number;
  bucket: PredictionBucket;
  runsSoFar: number;
  legalBallsBowled: number;
};

export type UserPredictionStanding = {
  ranked: boolean;
  rank: number | null;
  points: number;
  exactHits: number;
  predictionsCount: number;
};

export type PredictionTimingInfo = {
  currentOverInProgress: number;
  currentOversDisplay: string;
  ballsToLock: number | null;
  lockCountdownLabel: string;
  subtitle: string;
};

export function parseLegalBallsFromOvers(overs: string): number {
  const [completedStr, remStr] = overs.split(".");
  const completed = Math.max(0, Number.parseInt(completedStr ?? "0", 10) || 0);
  const rem = Math.max(0, Math.min(5, Number.parseInt(remStr ?? "0", 10) || 0));
  return completed * 6 + rem;
}

export function formatBucketLabel(bucket: PredictionBucket): string {
  if (bucket === "0-5") return "0–5";
  if (bucket === "6-10") return "6–10";
  return "11+";
}

export function getBucketScoringExplanation(
  bucket: PredictionBucket,
  targetOver: number
): string {
  if (bucket === "0-5") {
    return `You win +10 if Over ${targetOver} finishes 0–5 runs, +3 if 6–10, 0 if 11+.`;
  }
  if (bucket === "6-10") {
    return `You win +10 if Over ${targetOver} finishes 6–10 runs, +3 if 0–5 or 11+.`;
  }
  return `You win +10 if Over ${targetOver} finishes 11+ runs, +3 if 6–10, 0 if 0–5.`;
}

export function computeOpenPredictionOver(params: {
  legalBalls: number;
  hasAnyInningsDelivery: boolean;
  maxOvers: number;
}): number | null {
  const nextOver = !params.hasAnyInningsDelivery
    ? 1
    : Math.floor(params.legalBalls / 6) + 2;
  return nextOver <= params.maxOvers ? nextOver : null;
}

export function getPredictionTimingInfo(params: {
  targetInnings: number;
  targetOver: number;
  currentInnings: number;
  currentOversDisplay: string;
  hasAnyInningsDelivery: boolean;
  matchStatus?: MatchStatus;
  isOpen: boolean;
}): PredictionTimingInfo {
  const legalBalls = parseLegalBallsFromOvers(params.currentOversDisplay);
  const currentOverInProgress = Math.floor(legalBalls / 6) + 1;

  if (!params.isOpen) {
    return {
      currentOverInProgress,
      currentOversDisplay: params.currentOversDisplay,
      ballsToLock: null,
      lockCountdownLabel: "Locked",
      subtitle: `Over ${params.targetOver} has started (locked)`,
    };
  }

  if (params.targetOver === 1 && !params.hasAnyInningsDelivery) {
    const prePlayLabel =
      params.matchStatus === "scheduled" || params.targetInnings === 1
        ? "Not started yet"
        : `Inn ${params.targetInnings} starts next`;
    return {
      currentOverInProgress: 1,
      currentOversDisplay: params.currentOversDisplay,
      ballsToLock: 0,
      lockCountdownLabel: "1st ball locks",
      subtitle: `${prePlayLabel} · Locks on 1st ball`,
    };
  }

  if (params.targetInnings !== params.currentInnings) {
    return {
      currentOverInProgress,
      currentOversDisplay: params.currentOversDisplay,
      ballsToLock: null,
      lockCountdownLabel: "Open",
      subtitle: `Current: Inn ${params.currentInnings} (${params.currentOversDisplay} ov)`,
    };
  }

  const ballsToLock =
    params.targetOver <= currentOverInProgress
      ? 0
      : (params.targetOver - currentOverInProgress - 1) * 6 +
        (6 - (legalBalls % 6));

  if (ballsToLock === 0) {
    return {
      currentOverInProgress,
      currentOversDisplay: params.currentOversDisplay,
      ballsToLock: 0,
      lockCountdownLabel: "Next ball locks",
      subtitle: `Current: ${params.currentOversDisplay} ov · Locks on next ball`,
    };
  }

  if (ballsToLock === 1) {
    return {
      currentOverInProgress,
      currentOversDisplay: params.currentOversDisplay,
      ballsToLock: 1,
      lockCountdownLabel: "1 ball left",
      subtitle: `Current: ${params.currentOversDisplay} ov · Locks in 1 ball`,
    };
  }

  return {
    currentOverInProgress,
    currentOversDisplay: params.currentOversDisplay,
    ballsToLock,
    lockCountdownLabel: `${ballsToLock} balls left`,
    subtitle: `Current: ${params.currentOversDisplay} ov · Locks in ${ballsToLock} balls`,
  };
}

export function getLatestSettlement(
  predictions: PredictionRecord[]
): PredictionSettlementSummary | null {
  const latest = [...predictions]
    .filter(
      (p) =>
        p.settledAt !== null &&
        p.actualRuns !== null &&
        p.actualBucket !== null
    )
    .sort((a, b) => {
      const timeCmp = (b.settledAt ?? "").localeCompare(a.settledAt ?? "");
      if (timeCmp !== 0) return timeCmp;
      if (b.innings !== a.innings) return b.innings - a.innings;
      return b.over - a.over;
    })[0];

  if (!latest || latest.actualRuns === null || latest.actualBucket === null) {
    return null;
  }

  const pts =
    latest.pointsAwarded === 10 ? 10 : latest.pointsAwarded === 3 ? 3 : 0;

  return {
    innings: latest.innings,
    over: latest.over,
    predictedBucket: latest.bucket,
    actualRuns: latest.actualRuns,
    actualBucket: latest.actualBucket,
    pointsAwarded: pts,
    outcome: pts === 10 ? "exact" : pts === 3 ? "adjacent" : "miss",
  };
}

export function getActiveInProgressPrediction(
  predictions: PredictionRecord[],
  balls: BallDetail[],
  currentInnings: number,
  targetWindowOver: number | null
): ActiveInProgressPrediction | null {
  const candidate = [...predictions]
    .filter(
      (p) =>
        p.innings === currentInnings &&
        p.settledAt === null &&
        (targetWindowOver === null || p.over < targetWindowOver)
    )
    .sort((a, b) => b.over - a.over)[0];

  if (!candidate) return null;

  const overBalls = balls.filter(
    (b) => b.innings === candidate.innings && b.over === candidate.over
  );
  if (overBalls.length === 0) return null;

  const runsSoFar = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
  const legalBallsBowled = overBalls.filter((b) => b.isLegal).length;

  return {
    innings: candidate.innings,
    over: candidate.over,
    bucket: candidate.bucket,
    runsSoFar,
    legalBallsBowled,
  };
}

export function getUserPredictionStanding(
  currentUser: PublicUser | null,
  leaderboard: LeaderboardEntry[],
  predictions: PredictionRecord[]
): UserPredictionStanding | null {
  if (!currentUser) return null;

  const entry = leaderboard.find((e) => e.userId === currentUser.id);
  if (entry) {
    return {
      ranked: true,
      rank: entry.rank,
      points: entry.points,
      exactHits: entry.exactHits,
      predictionsCount: entry.predictionsCount,
    };
  }

  let points = 0;
  let exactHits = 0;
  for (const pred of predictions) {
    if (pred.settledAt !== null && pred.pointsAwarded !== null) {
      points += pred.pointsAwarded;
      if (pred.pointsAwarded === 10) exactHits += 1;
    }
  }

  return {
    ranked: false,
    rank: null,
    points,
    exactHits,
    predictionsCount: predictions.length,
  };
}
