// Shared TypeScript contracts between @krikbuzz/web and @krikbuzz/api
// Source-only package — resolved via tsconfig paths (no build step)

export type ApiResponse<T> = {
  data: T;
  error?: string;
};

export type ApiError = {
  error: string;
  code?: string;
};

export type HealthResponse = {
  status: 'ok' | 'degraded';
  database?: 'connected' | 'unconfigured' | 'disconnected';
  valkey?: 'connected' | 'unconfigured' | 'disconnected';
};

// Auth & Roles (M1)
export type UserRole = 'fan' | 'admin';

export const PROFILE_AVATARS = [
  { code: 1, id: 'striker', label: 'Striker', src: '/images/avatars/striker.jpg' },
  { code: 2, id: 'captain', label: 'Captain', src: '/images/avatars/captain.jpg' },
  { code: 3, id: 'spinner', label: 'Spinner', src: '/images/avatars/spinner.jpg' },
  { code: 4, id: 'fastbowler', label: 'Pacer', src: '/images/avatars/fastbowler.jpg' },
  { code: 5, id: 'superfan', label: 'Superfan', src: '/images/avatars/superfan.jpg' },
] as const;

export type ProfileAvatarId = (typeof PROFILE_AVATARS)[number]['id'];
export type AvatarCode = (typeof PROFILE_AVATARS)[number]['code'];
export type AvatarRef = AvatarCode | string | null;

const AVATAR_BY_CODE = new Map<number, (typeof PROFILE_AVATARS)[number]>(
  PROFILE_AVATARS.map((a) => [a.code, a]),
);
const AVATAR_BY_SRC = new Map<string, (typeof PROFILE_AVATARS)[number]>(
  PROFILE_AVATARS.map((a) => [a.src, a]),
);

/**
 * Normalizes a numeric code (1..5), numeric string ("1".."5"), or local asset path
 * strictly to an allowlisted AvatarCode (1..5). Returns null for null/empty, or undefined if invalid.
 */
export function normalizeAvatarCode(
  input: unknown,
): AvatarCode | null | undefined {
  if (input === null || input === '') return null;
  if (typeof input === 'number' && Number.isInteger(input)) {
    return AVATAR_BY_CODE.get(input)?.code;
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      return AVATAR_BY_CODE.get(Number(trimmed))?.code;
    }
    return AVATAR_BY_SRC.get(trimmed)?.code;
  }
  return undefined;
}

export function resolveAvatarSrc(input: AvatarRef | undefined): string | null {
  if (input === undefined || input === null) return null;
  const code = normalizeAvatarCode(input);
  if (code === undefined || code === null) return null;
  return AVATAR_BY_CODE.get(code)?.src ?? null;
}

export const ALLOWED_AVATAR_SRCS: ReadonlySet<string> = new Set(
  PROFILE_AVATARS.map((a) => a.src),
);

export type UpdateProfileRequest = {
  name?: string;
  image?: AvatarRef;
};

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  image?: AvatarRef;
};

export type AuthResponse = {
  token: string;
  user: PublicUser;
};

// Match & Cricket Domain (M2)
export type MatchStatus = 'scheduled' | 'live' | 'innings_break' | 'completed';
export type InningsStatus = 'pending' | 'in_progress' | 'completed';
export type PlayerRole = 'batter' | 'bowler' | 'all_rounder' | 'keeper';
export type SimulationMode = 'AUTO' | 'ALWAYS' | 'MANUAL';
export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
export type WicketType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'stumped'
  | 'run_out'
  | 'hit_wicket';

export type TeamSummary = {
  code: string;
  name: string;
};

export type ScoreSnapshot = {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
};

export type ExtrasBreakdown = {
  total: number;
  wide: number;
  noBall: number;
  bye: number;
  legBye: number;
};

export type PlayerRecord = {
  id: string;
  matchId: string;
  teamCode: string;
  name: string;
  role: PlayerRole;
  battingOrder: number;
};

export type BatterStats = {
  playerId: string;
  name: string;
  teamCode: string;
  battingOrder: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
  isStriker: boolean;
  isNonStriker: boolean;
};

export type BowlerStats = {
  playerId: string;
  name: string;
  teamCode: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  dots: number;
  economy: number;
  isCurrent: boolean;
};

export type OverSummary = {
  innings: number;
  over: number;
  bowlerId: string;
  bowlerName: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  isComplete: boolean;
  balls: Array<{
    seq: number;
    label: string;
    isLegal: boolean;
    isWicket: boolean;
    batterRuns: number;
    extraType: ExtraType;
  }>;
};

export type BallEvent = {
  type: 'ball';
  seq: number;
  matchId: string;
  innings: number;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  batterRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  displayLabel: string;
  score: ScoreSnapshot;
  commentary: string | null;
  createdAt: string;
  strikerId?: string;
  nonStrikerId?: string;
  bowlerId?: string;
  dismissedPlayerId?: string | null;
  strikerName?: string;
  bowlerName?: string;
};

export type BallsReplayResponse = {
  matchId: string;
  since: number;
  balls: BallEvent[];
};

export type PartnershipSnapshot = {
  runs: number;
  balls: number;
  batter1Name: string;
  batter2Name: string;
};

export type FallOfWicket = {
  wicketNumber: number;
  score: number;
  overs: string;
  batterName: string;
  dismissal: string;
};

export type InningsSnapshot = {
  id: string;
  number: number;
  battingTeam: TeamSummary;
  bowlingTeam: TeamSummary;
  status: InningsStatus;
  score: ScoreSnapshot;
  legalBalls: number;
  extras: ExtrasBreakdown;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  recentOvers: OverSummary[];
  currentPartnership?: PartnershipSnapshot | null;
  lastWicket?: FallOfWicket | null;
  fallOfWickets?: FallOfWicket[];
};

export type MatchSummary = {
  id: string;
  title: string;
  teamA: TeamSummary;
  teamB: TeamSummary;
  format: string;
  maxOvers: number;
  status: MatchStatus;
  currentInnings: number;
  lastSeq: number;
  target: number | null;
  resultSummary: string | null;
  series?: string | null;
  venue?: string | null;
  tossSummary?: string | null;
  score: ScoreSnapshot | null;
  requiredRunRate: number | null;
  activeViewers: number;
  updatedAt: string;
};

export type MatchListResponse = {
  matches: MatchSummary[];
};

export type MatchDetailResponse = {
  match: MatchSummary;
  innings: InningsSnapshot[];
  currentInnings: InningsSnapshot | null;
  recentBalls: BallEvent[];
  simulation: SimulationStatus;
  openPredictionWindow: {
    innings: number;
    over: number;
    isOpen: boolean;
  } | null;
};

export type ScorecardResponse = {
  matchId: string;
  status: MatchStatus;
  target: number | null;
  resultSummary: string | null;
  innings: InningsSnapshot[];
};

export type CommentaryEvent = {
  type: 'commentary';
  matchId: string;
  seq: number;
  line: string;
};

export type ChatMessage = {
  id: string;
  matchId: string;
  userId: string;
  displayName: string;
  image?: AvatarRef;
  text: string;
  createdAt: string;
};

export type ChatEvent = {
  type: 'chat';
  matchId: string;
  message: Omit<ChatMessage, 'matchId'>;
};

// Predictions & Leaderboard (M4)
export type PredictionBucket = '0-5' | '6-10' | '11+';

export type PredictionInput = {
  innings: number;
  over: number;
  bucket: PredictionBucket;
};

export type PredictionRecord = {
  id: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number | null;
  settledAt: string | null;
  createdAt: string;
};

export type PredictionsMeResponse = {
  matchId: string;
  predictions: PredictionRecord[];
};

export type ChatHistoryResponse = {
  matchId: string;
  messages: ChatMessage[];
};

export const APPROX_INR_PER_USD = 97.2;

export type AiJobKind =
  | 'commentary_batch'
  | 'ask'
  | 'moderation'
  | 'innings_summary';

export type AiJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export type ModerationCategory =
  | 'none'
  | 'harassment'
  | 'hate_speech'
  | 'profanity'
  | 'threat'
  | 'spam_scam'
  | 'prompt_injection'
  | 'other_unsafe';

export type AdminMatchStatusResponse = {
  matchId: string;
  simulation: SimulationStatus;
  uptimeSeconds: number | null;
  ai: {
    queued: number;
    completed: number;
    failed: number;
    inputTokens: number;
    cachedInputTokens?: number;
    outputTokens: number;
    estimatedCostUsd: number;
    byKind?: Record<
      AiJobKind,
      { queued: number; completed: number; failed: number }
    >;
  };
};

export type LeaderboardEntry = {
  rank: number;
  userId: string;
  name: string;
  image?: AvatarRef;
  points: number;
  exactHits: number;
  predictionsCount: number;
};

export type LeaderboardUpdatedEvent = {
  type: 'leaderboard_updated';
  matchId: string;
  innings: number;
  over: number;
  actualRuns: number;
  actualBucket: PredictionBucket;
};

export type MatchStatusEvent = {
  type: 'match_status';
  matchId: string;
  status: MatchStatus;
  currentInnings: number;
  target?: number | null;
  resultSummary?: string | null;
};

export type RealtimeEvent =
  | BallEvent
  | CommentaryEvent
  | ChatEvent
  | LeaderboardUpdatedEvent
  | MatchStatusEvent;

// Ask the Match (M6)
export type AskRequest = {
  question: string;
};

export type AskResponse = {
  answer: string;
  refused?: boolean;
  groundedSeq?: number;
  factsUsed?: string[];
};

export const AUTO_IDLE_STOP_OPTIONS_MS = [
  60_000,    // 1 min
  300_000,   // 5 min
  600_000,   // 10 min
  1_200_000, // 20 min
] as const;

export type AutoIdleStopOptionMs = (typeof AUTO_IDLE_STOP_OPTIONS_MS)[number];

// Simulation Control (Admin)
export type SimulateRequest = {
  action: 'start' | 'stop' | 'set_mode' | 'reset';
  mode?: SimulationMode;
  intervalMs?: number;
  autoIdleStopMs?: number;
};

export type SimulationStatus = {
  matchId: string;
  mode: SimulationMode;
  isRunning: boolean;
  intervalMs: number;
  autoIdleStopMs?: number;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  startedAt: string | null;
  lastViewerAt: string | null;
  lastSeq: number;
  activeViewers: number;
  lastError: string | null;
};
