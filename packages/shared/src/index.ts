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
};

// Auth & Roles (M1)
export type UserRole = 'fan' | 'admin';

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

export type AuthResponse = {
  token: string;
  user: PublicUser;
};

// Match & Cricket Domain (M2)
export type MatchStatus = 'scheduled' | 'live' | 'innings_break' | 'completed';
export type SimulationMode = 'AUTO' | 'ALWAYS' | 'MANUAL';
export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
export type WicketType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'stumped'
  | 'run_out'
  | 'hit_wicket';

export type ScoreSnapshot = {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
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

export type LeaderboardEntry = {
  rank: number;
  userId: string;
  name: string;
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
};

// Simulation Control (Admin)
export type SimulateRequest = {
  action: 'start' | 'stop' | 'set_mode';
  mode?: SimulationMode;
  intervalMs?: number;
};
