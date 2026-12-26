import type { MatchDetailResponse } from "@krikbuzz/shared";
import type { BallDetail } from "@/components/match-centre/types";

export const OFFLINE_CACHE_VERSION = 1;
export const OFFLINE_CACHE_KEY_PREFIX = "krikbuzz_match_cache_v1:";
export const MAX_CACHED_BALLS = 120;

export type CachedMatchSnapshot = {
  version: typeof OFFLINE_CACHE_VERSION;
  matchId: string;
  savedAt: string;
  lastSeq: number;
  detail: MatchDetailResponse;
  balls: BallDetail[];
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function getOfflineMatchCacheKey(matchId: string): string {
  return `${OFFLINE_CACHE_KEY_PREFIX}${matchId}`;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Strips any unexpected fields from `detail` and caps `balls` so only public
 * match data (never auth tokens, user emails, or private responses) is stored.
 */
function sanitizePublicBall(ball: BallDetail): BallDetail {
  return {
    type: "ball",
    seq: ball.seq,
    matchId: ball.matchId,
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    isLegal: ball.isLegal,
    batterRuns: ball.batterRuns,
    extraType: ball.extraType,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    displayLabel: ball.displayLabel,
    score: {
      runs: ball.score.runs,
      wickets: ball.score.wickets,
      overs: ball.score.overs,
      runRate: ball.score.runRate,
    },
    commentary: ball.commentary ?? null,
    createdAt: ball.createdAt,
    strikerId: ball.strikerId,
    nonStrikerId: ball.nonStrikerId,
    bowlerId: ball.bowlerId,
    dismissedPlayerId: ball.dismissedPlayerId,
    strikerName: ball.strikerName,
    bowlerName: ball.bowlerName,
    batter: ball.batter,
    bowler: ball.bowler,
  };
}

function sanitizePublicDetail(
  detail: MatchDetailResponse,
  lastSeq: number
): MatchDetailResponse {
  return {
    match: {
      id: detail.match.id,
      title: detail.match.title,
      teamA: {
        name: detail.match.teamA.name,
        code: detail.match.teamA.code,
      },
      teamB: {
        name: detail.match.teamB.name,
        code: detail.match.teamB.code,
      },
      format: detail.match.format,
      maxOvers: detail.match.maxOvers,
      status: detail.match.status,
      currentInnings: detail.match.currentInnings,
      lastSeq: Math.max(detail.match.lastSeq, lastSeq),
      target: detail.match.target,
      resultSummary: detail.match.resultSummary,
      series: detail.match.series ?? null,
      venue: detail.match.venue ?? null,
      tossSummary: detail.match.tossSummary ?? null,
      score: detail.match.score
        ? {
            runs: detail.match.score.runs,
            wickets: detail.match.score.wickets,
            overs: detail.match.score.overs,
            runRate: detail.match.score.runRate,
          }
        : null,
      requiredRunRate: detail.match.requiredRunRate,
      activeViewers: detail.match.activeViewers,
      updatedAt: detail.match.updatedAt,
    },
    innings: detail.innings,
    currentInnings: detail.currentInnings,
    recentBalls: detail.recentBalls.slice(-MAX_CACHED_BALLS),
    openPredictionWindow: detail.openPredictionWindow,
    simulation: {
      matchId: detail.simulation.matchId,
      mode: detail.simulation.mode,
      isRunning: detail.simulation.isRunning,
      intervalMs: detail.simulation.intervalMs,
      activeViewers: detail.simulation.activeViewers,
      lastSeq: Math.max(detail.simulation.lastSeq, lastSeq),
      startedAt: detail.simulation.startedAt,
      lastViewerAt: detail.simulation.lastViewerAt,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastError: null,
    },
  };
}

export function normalizeCachedBalls(
  balls: BallDetail[],
  maxBalls = MAX_CACHED_BALLS
): BallDetail[] {
  const bySeq = new Map<number, BallDetail>();
  for (const ball of balls) {
    if (!Number.isInteger(ball.seq) || ball.seq <= 0) continue;
    const prev = bySeq.get(ball.seq);
    const sanitized = sanitizePublicBall(ball);
    bySeq.set(ball.seq, {
      ...sanitized,
      commentary: sanitized.commentary ?? prev?.commentary ?? null,
    });
  }
  const sorted = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
  return sorted.length > maxBalls ? sorted.slice(-maxBalls) : sorted;
}

export function buildCachedMatchSnapshot(input: {
  matchId: string;
  detail: MatchDetailResponse;
  balls: BallDetail[];
  lastSeq: number;
  savedAt?: string;
}): CachedMatchSnapshot {
  const boundedBalls = normalizeCachedBalls(input.balls);
  const highestBallSeq = boundedBalls[boundedBalls.length - 1]?.seq ?? 0;
  const lastSeq = Math.max(
    0,
    Math.floor(input.lastSeq),
    Math.floor(input.detail.match.lastSeq),
    highestBallSeq
  );

  return {
    version: OFFLINE_CACHE_VERSION,
    matchId: input.matchId,
    savedAt: input.savedAt ?? new Date().toISOString(),
    lastSeq,
    detail: sanitizePublicDetail(input.detail, lastSeq),
    balls: boundedBalls,
  };
}

export function parseCachedMatchSnapshot(
  raw: string | null,
  expectedMatchId: string
): CachedMatchSnapshot | null {
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isObject(parsed)) return null;
  if (parsed.version !== OFFLINE_CACHE_VERSION) return null;
  if (parsed.matchId !== expectedMatchId) return null;
  if (typeof parsed.savedAt !== "string") return null;
  if (
    typeof parsed.lastSeq !== "number" ||
    !Number.isInteger(parsed.lastSeq) ||
    parsed.lastSeq < 0
  ) {
    return null;
  }
  if (!isObject(parsed.detail) || !isObject(parsed.detail.match)) return null;
  if (parsed.detail.match.id !== expectedMatchId) return null;
  if (!Array.isArray(parsed.detail.innings)) return null;
  if (!Array.isArray(parsed.balls)) return null;

  const balls = parsed.balls.filter(
    (item): item is BallDetail =>
      isObject(item) &&
      typeof item.seq === "number" &&
      Number.isInteger(item.seq) &&
      item.seq > 0 &&
      isObject(item.score) &&
      typeof item.displayLabel === "string"
  );

  return {
    version: OFFLINE_CACHE_VERSION,
    matchId: expectedMatchId,
    savedAt: parsed.savedAt,
    lastSeq: parsed.lastSeq,
    detail: parsed.detail as unknown as MatchDetailResponse,
    balls: normalizeCachedBalls(balls),
  };
}

export function readCachedMatchSnapshot(
  matchId: string,
  storage: StorageLike | null = getDefaultStorage()
): CachedMatchSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(getOfflineMatchCacheKey(matchId));
    return parseCachedMatchSnapshot(raw, matchId);
  } catch {
    return null;
  }
}

export function writeCachedMatchSnapshot(
  snapshot: CachedMatchSnapshot,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    const safeSnapshot = buildCachedMatchSnapshot({
      matchId: snapshot.matchId,
      detail: snapshot.detail,
      balls: snapshot.balls,
      lastSeq: snapshot.lastSeq,
      savedAt: snapshot.savedAt,
    });
    storage.setItem(
      getOfflineMatchCacheKey(snapshot.matchId),
      JSON.stringify(safeSnapshot)
    );
    return true;
  } catch {
    return false;
  }
}

export function clearCachedMatchSnapshot(
  matchId: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(getOfflineMatchCacheKey(matchId));
  } catch {
    // Ignore storage access errors (private browsing, restricted storage)
  }
}
