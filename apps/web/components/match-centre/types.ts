import type {
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchStatus,
  PredictionBucket,
  PublicUser,
  ScoreSnapshot,
} from "@krikbuzz/shared";

export type ConnectionState = "live" | "reconnecting" | "offline" | "stale";
export type ViewState = "ready" | "loading" | "empty" | "error";
export type DesktopNavTab = "matches" | "match" | "leaderboard";
export type MobileNavTab = "feed" | "predict" | "fans" | "ask";
export type MatchFeedStatus = "live" | "upcoming" | "result";
export type MatchFeedFormat = "t20" | "odi" | "test";

export interface MatchCardSummary {
  id: string;
  format: MatchFeedFormat;
  status: MatchFeedStatus;
  series: string;
  venue: string;
  pastel: string;
  isInteractive?: boolean;
  team1: { code: string; name: string; avatarPastel: string };
  team2: { code: string; name: string; avatarPastel: string };
  team1Score?: string;
  team2Score?: string;
  team2Batting?: boolean;
  statusLine: string;
  time?: string;
  creaseNote?: string;
  crr?: string;
}
export type RailTab = "chat" | "ask";
export type BallFilter = "all" | "boundaries" | "wickets";
export type PredictionStatus = "open" | "locked" | "submitted" | "settled";

export interface TeamInfo {
  code: string;
  name: string;
  shortName: string;
}

export interface BatterRow {
  id: string;
  name: string;
  dismissal: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isStriker?: boolean;
  isNonStriker?: boolean;
  isOut: boolean;
}

export interface BowlerRow {
  id: string;
  name: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  dots: number;
  isCurrent?: boolean;
}

export interface RecentOverSummary {
  innings: number;
  over: number;
  bowler: string;
  totalRuns: number;
  wickets: number;
  isCurrent?: boolean;
  balls: Array<{
    seq: number;
    label: string;
    isLegal: boolean;
    isWicket: boolean;
    batterRuns: number;
    extraType: BallEvent["extraType"];
  }>;
}

export interface InningsSummary {
  innings: number;
  battingTeam: TeamInfo;
  bowlingTeam: TeamInfo;
  score: ScoreSnapshot;
  extras: {
    total: number;
    wide: number;
    noBall: number;
    bye: number;
    legBye: number;
  };
  batters: BatterRow[];
  bowlers: BowlerRow[];
  currentPartnership?: {
    runs: number;
    balls: number;
    batter1Name: string;
    batter2Name: string;
  } | null;
  lastWicket?: {
    wicketNumber: number;
    score: number;
    overs: string;
    batterName: string;
    dismissal: string;
  } | null;
  fallOfWickets?: Array<{
    wicketNumber: number;
    score: number;
    overs: string;
    batterName: string;
    dismissal: string;
  }>;
}

export interface MatchMeta {
  id: string;
  series: string;
  title: string;
  venue: string;
  format: string;
  maxOvers: number;
  status: MatchStatus;
  currentInnings: number;
  toss: string;
  target: number;
  resultSummary: string | null;
  teamA: TeamInfo;
  teamB: TeamInfo;
  activeViewers: number;
  lastSyncedAt: string;
  lastSeq: number;
  currentPartnership: {
    runs: number;
    balls: number;
    batter1Name?: string;
    batter2Name?: string;
  } | null;
  lastWicket: string | null;
}

export interface BallDetail extends BallEvent {
  batter: string;
  bowler: string;
}

export interface MockAskItem {
  id: string;
  question: string;
  answer: string;
  groundedSeq: number;
  refused: boolean;
  factsUsed: string[];
  latencyMs: number;
}

export interface PredictionWindow {
  innings: number;
  over: number;
  status: PredictionStatus;
  previousSettlement: {
    innings?: number;
    over: number;
    predictedBucket: PredictionBucket;
    actualRuns: number;
    actualBucket: PredictionBucket;
    pointsAwarded: 0 | 3 | 10;
    outcome: "exact" | "adjacent" | "miss";
  } | null;
}

export interface MockDataset {
  match: MatchMeta;
  inningsList: InningsSummary[];
  recentOvers: RecentOverSummary[];
  balls: BallDetail[];
  upcomingBalls: BallDetail[];
  predictionWindow: PredictionWindow;
  leaderboard: LeaderboardEntry[];
  chatMessages: ChatMessage[];
  demoUser: PublicUser;
  quickAskPrompts: string[];
  askCatalog: Record<string, Omit<MockAskItem, "id">>;
}
