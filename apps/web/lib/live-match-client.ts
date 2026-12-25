import type {
  BallEvent,
  BallsReplayResponse,
  InningsSnapshot,
  MatchDetailResponse,
} from "@krikbuzz/shared";
import type {
  BallDetail,
  InningsSummary,
  MatchMeta,
  RecentOverSummary,
} from "@/components/match-centre/types";

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  return (configured && configured.trim() ? configured : "http://localhost:3001").replace(
    /\/+$/,
    ""
  );
}

export function getWsBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL;
  if (configured && configured.trim()) {
    return configured.replace(/\/+$/, "");
  }
  const api = getApiBaseUrl();
  const wsProto = api.startsWith("https://") ? "wss://" : "ws://";
  return `${api.replace(/^https?:\/\//, wsProto)}/ws`;
}

export function buildMatchWsUrl(matchId: string, since: number): string {
  const params = new URLSearchParams({
    matchId,
    since: String(Math.max(0, Math.floor(since))),
  });
  return `${getWsBaseUrl()}?${params.toString()}`;
}

export async function fetchMatchDetail(
  matchId: string,
  signal?: AbortSignal
): Promise<MatchDetailResponse> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/matches/${encodeURIComponent(matchId)}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal,
    }
  );

  if (!res.ok) {
    throw new Error(`Match fetch failed with HTTP ${res.status}`);
  }

  return (await res.json()) as MatchDetailResponse;
}

export async function fetchBallsSince(
  matchId: string,
  since: number,
  signal?: AbortSignal
): Promise<BallsReplayResponse> {
  const params = new URLSearchParams({
    since: String(Math.max(0, Math.floor(since))),
  });
  const res = await fetch(
    `${getApiBaseUrl()}/api/matches/${encodeURIComponent(matchId)}/balls?${params.toString()}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal,
    }
  );

  if (!res.ok) {
    throw new Error(`Balls replay failed with HTTP ${res.status}`);
  }

  return (await res.json()) as BallsReplayResponse;
}

export function mapBallEventToDetail(ball: BallEvent): BallDetail {
  return {
    ...ball,
    batter: ball.strikerName ?? "Batter",
    bowler: ball.bowlerName ?? "Bowler",
  };
}

export function mergeUniqueSortedBalls(
  existing: BallDetail[],
  incoming: BallEvent[]
): BallDetail[] {
  if (incoming.length === 0) return existing;

  const bySeq = new Map<number, BallDetail>();
  for (const ball of existing) {
    bySeq.set(ball.seq, ball);
  }
  for (const ball of incoming) {
    const prev = bySeq.get(ball.seq);
    const mapped = mapBallEventToDetail(ball);
    bySeq.set(ball.seq, {
      ...mapped,
      commentary: mapped.commentary ?? prev?.commentary ?? null,
    });
  }

  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export function mapInningsSnapshotToSummary(
  inn: InningsSnapshot
): InningsSummary {
  return {
    innings: inn.number,
    battingTeam: {
      code: inn.battingTeam.code,
      name: inn.battingTeam.name,
      shortName: inn.battingTeam.code,
    },
    bowlingTeam: {
      code: inn.bowlingTeam.code,
      name: inn.bowlingTeam.name,
      shortName: inn.bowlingTeam.code,
    },
    score: inn.score,
    extras: inn.extras,
    batters: inn.batters.map((b) => ({
      id: b.playerId,
      name: b.name,
      dismissal: b.dismissal,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      isStriker: b.isStriker,
      isNonStriker: b.isNonStriker,
      isOut: b.isOut,
    })),
    bowlers: inn.bowlers.map((b) => ({
      id: b.playerId,
      name: b.name,
      overs: b.overs,
      legalBalls: b.legalBalls,
      maidens: b.maidens,
      runs: b.runsConceded,
      wickets: b.wickets,
      dots: b.dots,
      isCurrent: b.isCurrent,
    })),
  };
}

export function mapOverSnapshotsToRecent(
  detail: MatchDetailResponse
): RecentOverSummary[] {
  const current = detail.currentInnings;
  if (!current) return [];
  return current.recentOvers.map((o, idx, arr) => ({
    innings: o.innings,
    over: o.over,
    bowler: o.bowlerName,
    totalRuns: o.totalRuns,
    wickets: o.wickets,
    isCurrent: !o.isComplete && idx === arr.length - 1,
    balls: o.balls,
  }));
}

export function mapMatchDetailToMeta(
  detail: MatchDetailResponse,
  fallbackMeta: MatchMeta
): MatchMeta {
  const m = detail.match;
  const lastBall = detail.recentBalls[detail.recentBalls.length - 1];
  return {
    id: m.id,
    series: fallbackMeta.series,
    title: m.title,
    venue: fallbackMeta.venue,
    format: "T20",
    maxOvers: m.maxOvers,
    status: m.status,
    currentInnings: m.currentInnings,
    toss: fallbackMeta.toss,
    target: m.target ?? 0,
    teamA: {
      code: m.teamA.code,
      name: m.teamA.name,
      shortName: m.teamA.code,
    },
    teamB: {
      code: m.teamB.code,
      name: m.teamB.name,
      shortName: m.teamB.code,
    },
    activeViewers: m.activeViewers,
    lastSyncedAt: lastBall?.createdAt ?? m.updatedAt,
    lastSeq: m.lastSeq,
    currentPartnership: fallbackMeta.currentPartnership,
    lastWicket: fallbackMeta.lastWicket,
  };
}
