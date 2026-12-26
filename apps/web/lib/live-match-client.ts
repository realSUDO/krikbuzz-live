import type {
  AdminMatchStatusResponse,
  AskResponse,
  AuthResponse,
  AvatarRef,
  BallEvent,
  BallsReplayResponse,
  ChatHistoryResponse,
  ChatMessage,
  InningsSnapshot,
  LeaderboardEntry,
  MatchDetailResponse,
  MatchListResponse,
  MatchSummary,
  PredictionInput,
  PredictionRecord,
  PredictionsMeResponse,
  PublicUser,
  SimulateRequest,
  SimulationStatus,
  UpdateProfileRequest,
} from "@krikbuzz/shared";
import type {
  BallDetail,
  InningsSummary,
  MatchCardSummary,
  MatchMeta,
} from "@/components/match-centre/types";

export type UrlResolutionEnv = {
  apiUrl?: string;
  wsUrl?: string;
  location?: { protocol: string; host: string; origin: string };
};

export function resolveApiBaseUrl(env: UrlResolutionEnv = {}): string {
  const configured = env.apiUrl?.trim();
  if (configured) {
    if (configured === "/" || configured === "same-origin") {
      return "";
    }
    return configured.replace(/\/+$/, "");
  }
  // In production behind Caddy (or any non-localhost origin), default to same-origin relative /api.
  if (env.location && env.location.origin) {
    const isLocalDevPort =
      env.location.host === "localhost:3000" ||
      env.location.host === "127.0.0.1:3000";
    if (!isLocalDevPort) {
      return "";
    }
  }
  return "http://localhost:3001";
}

export function resolveWsBaseUrl(env: UrlResolutionEnv = {}): string {
  const configured = env.wsUrl?.trim();
  if (configured) {
    if (configured === "same-origin" && env.location) {
      const wsProto = env.location.protocol === "https:" ? "wss://" : "ws://";
      return `${wsProto}${env.location.host}/ws`;
    }
    return configured.replace(/\/+$/, "");
  }
  const api = resolveApiBaseUrl(env);
  if (!api && env.location) {
    const wsProto = env.location.protocol === "https:" ? "wss://" : "ws://";
    return `${wsProto}${env.location.host}/ws`;
  }
  const effectiveApi = api || "http://localhost:3001";
  const wsProto = effectiveApi.startsWith("https://") ? "wss://" : "ws://";
  return `${effectiveApi.replace(/^https?:\/\//, wsProto)}/ws`;
}

export function getApiBaseUrl(): string {
  return resolveApiBaseUrl({
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
    location: typeof window !== "undefined" ? window.location : undefined,
  });
}

export function getWsBaseUrl(): string {
  return resolveWsBaseUrl({
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
    wsUrl: process.env.NEXT_PUBLIC_WS_URL,
    location: typeof window !== "undefined" ? window.location : undefined,
  });
}

export function buildMatchWsUrl(matchId: string, since: number): string {
  const params = new URLSearchParams({
    matchId,
    since: String(Math.max(0, Math.floor(since))),
  });
  return `${getWsBaseUrl()}?${params.toString()}`;
}

export async function fetchMatchList(
  signal?: AbortSignal
): Promise<MatchListResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/matches`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal,
  });

  if (!res.ok) {
    throw new Error(`Match list fetch failed with HTTP ${res.status}`);
  }

  return (await res.json()) as MatchListResponse;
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
    currentPartnership: inn.currentPartnership ?? null,
    lastWicket: inn.lastWicket ?? null,
    fallOfWickets: inn.fallOfWickets ?? [],
  };
}

export function mapMatchDetailToMeta(detail: MatchDetailResponse): MatchMeta {
  const m = detail.match;
  const current = detail.currentInnings;
  const lastBall = detail.recentBalls[detail.recentBalls.length - 1];
  const lastWkt = current?.lastWicket;

  return {
    id: m.id,
    series: m.series ?? `${m.format} Match`,
    title: m.title,
    venue: m.venue ?? "",
    format: m.format,
    maxOvers: m.maxOvers,
    status: m.status,
    currentInnings: m.currentInnings,
    toss: m.tossSummary ?? "",
    target: m.target ?? 0,
    resultSummary: m.resultSummary,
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
    currentPartnership: current?.currentPartnership ?? null,
    lastWicket: lastWkt
      ? `${lastWkt.batterName} ${lastWkt.score}/${lastWkt.wicketNumber} (${lastWkt.overs} ov)`
      : null,
  };
}

export function mapMatchesToFeedCards(
  matches: MatchSummary[]
): MatchCardSummary[] {
  return matches.map((m) => {
    const scoreText =
      m.status !== "scheduled" && m.score
        ? `${m.score.runs}/${m.score.wickets} (${m.score.overs})`
        : undefined;
    const feedStatus =
      m.status === "live" || m.status === "innings_break"
        ? "live"
        : m.status === "completed"
          ? "result"
          : "upcoming";
    const statusLine =
      m.status === "completed"
        ? m.resultSummary ?? "Match completed"
        : m.status === "innings_break"
          ? m.target
            ? `Innings break · Target ${m.target}`
            : "Innings break"
          : m.status === "scheduled"
            ? m.id.startsWith("queue-")
              ? "Up next"
              : "Waiting for first delivery"
            : m.currentInnings === 2 && m.target && m.score
              ? `Target ${m.target} · Need ${Math.max(0, m.target - m.score.runs)}`
              : "Innings 1 in progress";

    return {
      id: m.id,
      format:
        m.format.toLowerCase() === "odi"
          ? "odi"
          : m.format.toLowerCase() === "test"
            ? "test"
            : "t20",
      status: feedStatus,
      series: m.series ?? `${m.format} Match`,
      venue: m.venue ?? "",
      pastel: m.status === "live" ? "bg-pastel-sky" : "bg-surface-elevated",
      isInteractive: !m.id.startsWith("queue-"),
      team1: {
        code: m.teamA.code,
        name: m.teamA.name,
        avatarPastel: "bg-pastel-sky",
      },
      team2: {
        code: m.teamB.code,
        name: m.teamB.name,
        avatarPastel: "bg-pastel-butter",
      },
      team1Score: m.currentInnings === 1 ? scoreText : undefined,
      team2Score: m.currentInnings === 2 ? scoreText : undefined,
      team2Batting: m.currentInnings === 2,
      statusLine,
      crr:
        m.status !== "scheduled" && m.score
          ? `CRR ${m.score.runRate.toFixed(2)}`
          : undefined,
    };
  });
}

// ── Stage 4: Auth, Predictions, Leaderboard, Chat & Admin clients ──────

export type ApiCallResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
      retryAfterSeconds?: number;
    };

async function jsonRequest<T>(
  path: string,
  init: RequestInit = {},
  token?: string | null
): Promise<ApiCallResult<T>> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  try {
    const res = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    if (!res.ok) {
      const retryHeader = res.headers.get("Retry-After");
      const parsedRetry = retryHeader ? Number.parseInt(retryHeader, 10) : NaN;
      return {
        ok: false,
        status: res.status,
        error:
          typeof parsed?.error === "string"
            ? parsed.error
            : `Request failed with HTTP ${res.status}`,
        code: typeof parsed?.code === "string" ? parsed.code : undefined,
        retryAfterSeconds:
          Number.isFinite(parsedRetry) && parsedRetry > 0
            ? parsedRetry
            : undefined,
      };
    }
    return {
      ok: true,
      status: res.status,
      data: parsed as T,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: "Unable to reach the API server",
      code: "NETWORK_ERROR",
    };
  }
}

export function signupUser(input: {
  name: string;
  email: string;
  password: string;
  image?: AvatarRef;
}): Promise<ApiCallResult<AuthResponse>> {
  return jsonRequest<AuthResponse>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function loginUser(input: {
  email: string;
  password: string;
}): Promise<ApiCallResult<AuthResponse>> {
  return jsonRequest<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function logoutUser(token: string): Promise<ApiCallResult<{ ok: boolean }>> {
  return jsonRequest<{ ok: boolean }>(
    "/api/auth/logout",
    { method: "POST" },
    token
  );
}

export function fetchCurrentUser(
  token: string
): Promise<ApiCallResult<{ user: PublicUser }>> {
  return jsonRequest<{ user: PublicUser }>("/api/auth/me", { method: "GET" }, token);
}

export function updateProfileApi(
  token: string,
  input: UpdateProfileRequest
): Promise<ApiCallResult<{ user: PublicUser }>> {
  return jsonRequest<{ user: PublicUser }>(
    "/api/auth/profile",
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
    token
  );
}

export function fetchLeaderboard(
  matchId: string
): Promise<ApiCallResult<LeaderboardEntry[]>> {
  return jsonRequest<LeaderboardEntry[]>(
    `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
  );
}

export function fetchChatHistory(
  matchId: string,
  limit = 50
): Promise<ApiCallResult<ChatHistoryResponse>> {
  return jsonRequest<ChatHistoryResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/chat?limit=${limit}`
  );
}

export function postChatMessage(
  matchId: string,
  token: string,
  text: string
): Promise<ApiCallResult<ChatMessage>> {
  return jsonRequest<ChatMessage>(
    `/api/matches/${encodeURIComponent(matchId)}/chat`,
    {
      method: "POST",
      body: JSON.stringify({ text }),
    },
    token
  );
}

export function askMatch(
  matchId: string,
  token: string,
  question: string
): Promise<ApiCallResult<AskResponse>> {
  return jsonRequest<AskResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/ask`,
    {
      method: "POST",
      body: JSON.stringify({ question }),
    },
    token
  );
}

export function fetchMyPredictions(
  matchId: string,
  token: string
): Promise<ApiCallResult<PredictionsMeResponse>> {
  return jsonRequest<PredictionsMeResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
    { method: "GET" },
    token
  );
}

export function submitPredictionApi(
  matchId: string,
  token: string,
  input: PredictionInput
): Promise<ApiCallResult<PredictionRecord>> {
  return jsonRequest<PredictionRecord>(
    `/api/matches/${encodeURIComponent(matchId)}/predictions`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token
  );
}

export function fetchAdminStatus(
  matchId: string,
  token: string
): Promise<ApiCallResult<AdminMatchStatusResponse>> {
  return jsonRequest<AdminMatchStatusResponse>(
    `/api/admin/matches/${encodeURIComponent(matchId)}/status`,
    { method: "GET" },
    token
  );
}

export function controlSimulation(
  matchId: string,
  token: string,
  body: SimulateRequest
): Promise<ApiCallResult<SimulationStatus>> {
  return jsonRequest<SimulationStatus>(
    `/api/matches/${encodeURIComponent(matchId)}/simulate`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
    token
  );
}
