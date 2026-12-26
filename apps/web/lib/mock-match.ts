import type {
  BallEvent,
  ExtraType,
  LeaderboardEntry,
  PredictionBucket,
  ScoreSnapshot,
  WicketType,
} from "@krikbuzz/shared";
import type {
  BallDetail,
  InningsSummary,
  MatchCardSummary,
  MockDataset,
  RecentOverSummary,
} from "@/components/match-centre/types";

interface RawBallSpec {
  seq: number;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  batterRuns: number;
  extraType: ExtraType;
  extraRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  displayLabel: string;
  batter: string;
  bowler: string;
  commentary: string | null;
  createdAt: string;
}

function computeScore(
  runs: number,
  wickets: number,
  legalBalls: number
): ScoreSnapshot {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInOver = legalBalls % 6;
  const runRate =
    legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0;

  return {
    runs,
    wickets,
    overs: `${completedOvers}.${ballsInOver}`,
    runRate,
  };
}

function buildBalls(
  matchId: string,
  innings: number,
  startRuns: number,
  startWickets: number,
  startLegalBalls: number,
  specs: RawBallSpec[]
): BallDetail[] {
  let runs = startRuns;
  let wickets = startWickets;
  let legalBalls = startLegalBalls;

  return specs.map((spec) => {
    const totalRuns = spec.batterRuns + spec.extraRuns;
    runs += totalRuns;
    if (spec.isWicket) wickets += 1;
    if (spec.isLegal) legalBalls += 1;

    return {
      type: "ball",
      seq: spec.seq,
      matchId,
      innings,
      over: spec.over,
      ballInOver: spec.ballInOver,
      isLegal: spec.isLegal,
      batterRuns: spec.batterRuns,
      extraType: spec.extraType,
      extraRuns: spec.extraRuns,
      totalRuns,
      isWicket: spec.isWicket,
      wicketType: spec.wicketType,
      displayLabel: spec.displayLabel,
      score: computeScore(runs, wickets, legalBalls),
      commentary: spec.commentary,
      createdAt: spec.createdAt,
      batter: spec.batter,
      bowler: spec.bowler,
    };
  });
}

function buildRecentOvers(balls: BallDetail[]): RecentOverSummary[] {
  const map = new Map<number, RecentOverSummary>();

  for (const ball of balls) {
    let summary = map.get(ball.over);
    if (!summary) {
      summary = {
        innings: ball.innings,
        over: ball.over,
        bowler: ball.bowler,
        totalRuns: 0,
        wickets: 0,
        balls: [],
      };
      map.set(ball.over, summary);
    }

    summary.totalRuns += ball.totalRuns;
    if (ball.isWicket) summary.wickets += 1;
    summary.balls.push({
      seq: ball.seq,
      label: ball.displayLabel,
      isLegal: ball.isLegal,
      isWicket: ball.isWicket,
      batterRuns: ball.batterRuns,
      extraType: ball.extraType,
    });
  }

  const list = Array.from(map.values()).sort((a, b) => a.over - b.over);
  if (list.length > 0) {
    const last = list[list.length - 1];
    const legalCount = last.balls.filter((b) => b.isLegal).length;
    last.isCurrent = legalCount < 6;
  }
  return list;
}

export function getBucketForRuns(totalRuns: number): PredictionBucket {
  if (totalRuns <= 5) return "0-5";
  if (totalRuns <= 10) return "6-10";
  return "11+";
}

export function scorePrediction(
  predicted: PredictionBucket,
  actual: PredictionBucket
): { points: 0 | 3 | 10; outcome: "exact" | "adjacent" | "miss" } {
  if (predicted === actual) return { points: 10, outcome: "exact" };
  const order: PredictionBucket[] = ["0-5", "6-10", "11+"];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actual));
  if (diff === 1) return { points: 3, outcome: "adjacent" };
  return { points: 0, outcome: "miss" };
}

const MATCH_ID = "demo";

// Base state right after 11.0 overs in Innings 2: IND 101/3 (66 legal balls).
// Runs in overs 12–15 sum exactly to 10 + 13 + 9 + 9 = 41 -> 142/4 in 14.3 ov (87 legal balls).
const INNINGS_2_SPECS: RawBallSpec[] = [
  // Over 12 (A. Zampa) — 10 runs (incl. 1wd)
  {
    seq: 193,
    over: 12,
    ballInOver: 1,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "V. Kohli",
    bowler: "A. Zampa",
    commentary: "Floated up outside off, Kohli eases a single down to long-off.",
    createdAt: "2026-12-25T16:12:08.000Z",
  },
  {
    seq: 194,
    over: 12,
    ballInOver: 2,
    isLegal: true,
    batterRuns: 4,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "4",
    batter: "S. Yadav",
    bowler: "A. Zampa",
    commentary: "Shortish leg-break and Surya whips it cleanly behind square for four.",
    createdAt: "2026-12-25T16:12:34.000Z",
  },
  {
    seq: 195,
    over: 12,
    ballInOver: 3,
    isLegal: false,
    batterRuns: 0,
    extraType: "wide",
    extraRuns: 1,
    isWicket: false,
    wicketType: null,
    displayLabel: "1wd",
    batter: "S. Yadav",
    bowler: "A. Zampa",
    commentary: "Fired down the leg side; umpire stretches arms for a wide.",
    createdAt: "2026-12-25T16:13:02.000Z",
  },
  {
    seq: 196,
    over: 12,
    ballInOver: 3,
    isLegal: true,
    batterRuns: 0,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "•",
    batter: "S. Yadav",
    bowler: "A. Zampa",
    commentary: "Good length googly, defended back calmly to the bowler.",
    createdAt: "2026-12-25T16:13:26.000Z",
  },
  {
    seq: 197,
    over: 12,
    ballInOver: 4,
    isLegal: true,
    batterRuns: 2,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "2",
    batter: "S. Yadav",
    bowler: "A. Zampa",
    commentary: "Tucked into the deep mid-wicket gap; quick two between the wickets.",
    createdAt: "2026-12-25T16:13:55.000Z",
  },
  {
    seq: 198,
    over: 12,
    ballInOver: 5,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "S. Yadav",
    bowler: "A. Zampa",
    commentary: "Worked gently to square leg to keep the scoreboard ticking.",
    createdAt: "2026-12-25T16:14:21.000Z",
  },
  {
    seq: 199,
    over: 12,
    ballInOver: 6,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "V. Kohli",
    bowler: "A. Zampa",
    commentary: "Punched to deep cover; 10 runs off the 12th over.",
    createdAt: "2026-12-25T16:14:49.000Z",
  },

  // Over 13 (P. Cummins) — 13 runs, 1 wicket (incl. 1nb + 4 off bat = 5)
  {
    seq: 200,
    over: 13,
    ballInOver: 1,
    isLegal: true,
    batterRuns: 0,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "•",
    batter: "V. Kohli",
    bowler: "P. Cummins",
    commentary: "Hard length on fourth stump, Kohli lets the bat face open straight to point.",
    createdAt: "2026-12-25T16:15:30.000Z",
  },
  {
    seq: 201,
    over: 13,
    ballInOver: 2,
    isLegal: true,
    batterRuns: 0,
    extraType: "none",
    extraRuns: 0,
    isWicket: true,
    wicketType: "caught",
    displayLabel: "W",
    batter: "S. Yadav",
    bowler: "P. Cummins",
    commentary: "WICKET! Extra bounce off a back-of-a-length seam delivery; thin edge taken cleanly by Inglis.",
    createdAt: "2026-12-25T16:16:08.000Z",
  },
  {
    seq: 202,
    over: 13,
    ballInOver: 3,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "H. Pandya",
    bowler: "P. Cummins",
    commentary: "Pandya gets off the mark straight away with a firm push past mid-on.",
    createdAt: "2026-12-25T16:16:52.000Z",
  },
  {
    seq: 203,
    over: 13,
    ballInOver: 4,
    isLegal: false,
    batterRuns: 4,
    extraType: "no_ball",
    extraRuns: 1,
    isWicket: false,
    wicketType: null,
    displayLabel: "5nb",
    batter: "V. Kohli",
    bowler: "P. Cummins",
    commentary: "NO BALL and FOUR! Cummins oversteps and Kohli crunches the width through extra cover.",
    createdAt: "2026-12-25T16:17:20.000Z",
  },
  {
    seq: 204,
    over: 13,
    ballInOver: 4,
    isLegal: true,
    batterRuns: 0,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "•",
    batter: "V. Kohli",
    bowler: "P. Cummins",
    commentary: "Free-hit yorker nailed at the toes; only a dot ball escaped.",
    createdAt: "2026-12-25T16:17:50.000Z",
  },
  {
    seq: 205,
    over: 13,
    ballInOver: 5,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "V. Kohli",
    bowler: "P. Cummins",
    commentary: "Guided down to third man to rotate strike back to Pandya.",
    createdAt: "2026-12-25T16:18:18.000Z",
  },
  {
    seq: 206,
    over: 13,
    ballInOver: 6,
    isLegal: true,
    batterRuns: 6,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "6",
    batter: "H. Pandya",
    bowler: "P. Cummins",
    commentary: "SIX! Length ball in the slot, Pandya holds his shape and sends it high over long-on.",
    createdAt: "2026-12-25T16:18:46.000Z",
  },

  // Over 14 (J. Hazlewood) — 9 runs (incl. 1lb) -> settled bucket '6-10'
  {
    seq: 207,
    over: 14,
    ballInOver: 1,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "V. Kohli",
    bowler: "J. Hazlewood",
    commentary: "Clipped off the pads to deep backward square leg for a brisk single.",
    createdAt: "2026-12-25T16:19:22.000Z",
  },
  {
    seq: 208,
    over: 14,
    ballInOver: 2,
    isLegal: true,
    batterRuns: 0,
    extraType: "leg_bye",
    extraRuns: 1,
    isWicket: false,
    wicketType: null,
    displayLabel: "1lb",
    batter: "H. Pandya",
    bowler: "J. Hazlewood",
    commentary: "Deflects off the thigh pad towards fine leg; batters cross for a leg-bye.",
    createdAt: "2026-12-25T16:19:50.000Z",
  },
  {
    seq: 209,
    over: 14,
    ballInOver: 3,
    isLegal: true,
    batterRuns: 2,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "2",
    batter: "V. Kohli",
    bowler: "J. Hazlewood",
    commentary: "Vintage wrists placing it wide of mid-wicket; easy two for Kohli.",
    createdAt: "2026-12-25T16:20:17.000Z",
  },
  {
    seq: 210,
    over: 14,
    ballInOver: 4,
    isLegal: true,
    batterRuns: 4,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "4",
    batter: "V. Kohli",
    bowler: "J. Hazlewood",
    commentary: "FOUR! Full and wide, Kohli leans in and threads the cover drive to the rope.",
    createdAt: "2026-12-25T16:20:46.000Z",
  },
  {
    seq: 211,
    over: 14,
    ballInOver: 5,
    isLegal: true,
    batterRuns: 0,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "•",
    batter: "V. Kohli",
    bowler: "J. Hazlewood",
    commentary: "Back-of-length cutter holds in the surface; punched straight to cover.",
    createdAt: "2026-12-25T16:21:14.000Z",
  },
  {
    seq: 212,
    over: 14,
    ballInOver: 6,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "V. Kohli",
    bowler: "J. Hazlewood",
    commentary: "Steered behind point to keep strike; 9 runs off the 14th over.",
    createdAt: "2026-12-25T16:21:41.000Z",
  },

  // Over 15 (M. Starc — in progress, 14.3 ov) — 9 runs so far, latest commentary pending
  {
    seq: 213,
    over: 15,
    ballInOver: 1,
    isLegal: true,
    batterRuns: 6,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "6",
    batter: "V. Kohli",
    bowler: "M. Starc",
    commentary: "SIX! Picked up off his pads at 142 kph and launched deep into the square-leg tier.",
    createdAt: "2026-12-25T16:22:18.000Z",
  },
  {
    seq: 214,
    over: 15,
    ballInOver: 2,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "V. Kohli",
    bowler: "M. Starc",
    commentary: null, // Demonstrates non-blocking async AI commentary pending state
    createdAt: "2026-12-25T16:22:47.000Z",
  },
  {
    seq: 215,
    over: 15,
    ballInOver: 3,
    isLegal: true,
    batterRuns: 2,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "2",
    batter: "H. Pandya",
    bowler: "M. Starc",
    commentary: null,
    createdAt: "2026-12-25T16:23:15.000Z",
  },
];

// Optional next mock deliveries for the Stage 2 "Advance ball" preview action
const UPCOMING_SPECS: RawBallSpec[] = [
  {
    seq: 216,
    over: 15,
    ballInOver: 4,
    isLegal: true,
    batterRuns: 4,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "4",
    batter: "H. Pandya",
    bowler: "M. Starc",
    commentary: "FOUR! Full outside off and Pandya slams it cleanly inside-out over extra cover.",
    createdAt: "2026-12-25T16:23:44.000Z",
  },
  {
    seq: 217,
    over: 15,
    ballInOver: 5,
    isLegal: true,
    batterRuns: 0,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "•",
    batter: "H. Pandya",
    bowler: "M. Starc",
    commentary: "Speared in at 146 kph on leg stump; Pandya digs it out to mid-on.",
    createdAt: "2026-12-25T16:24:12.000Z",
  },
  {
    seq: 218,
    over: 15,
    ballInOver: 6,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    isWicket: false,
    wicketType: null,
    displayLabel: "1",
    batter: "H. Pandya",
    bowler: "M. Starc",
    commentary: "Short ball pulled down to deep square leg for one to close the 15th over.",
    createdAt: "2026-12-25T16:24:40.000Z",
  },
];

const INITIAL_BALLS = buildBalls(MATCH_ID, 2, 101, 3, 66, INNINGS_2_SPECS);
const UPCOMING_BALLS = buildBalls(MATCH_ID, 2, 142, 4, 87, UPCOMING_SPECS);

const INNINGS_1_SUMMARY: InningsSummary = {
  innings: 1,
  battingTeam: { code: "AUS", name: "Australia", shortName: "AUS" },
  bowlingTeam: { code: "IND", name: "India", shortName: "IND" },
  score: { runs: 186, wickets: 6, overs: "20.0", runRate: 9.3 },
  extras: { total: 8, wide: 4, noBall: 1, bye: 1, legBye: 2 },
  batters: [
    {
      id: "aus-head",
      name: "T. Head",
      dismissal: "c Pandya b Bumrah",
      runs: 48,
      balls: 27,
      fours: 6,
      sixes: 2,
      isOut: true,
    },
    {
      id: "aus-marsh",
      name: "M. Marsh",
      dismissal: "b Arshdeep",
      runs: 22,
      balls: 16,
      fours: 3,
      sixes: 1,
      isOut: true,
    },
    {
      id: "aus-smith",
      name: "S. Smith",
      dismissal: "c Rahul b Kuldeep",
      runs: 34,
      balls: 28,
      fours: 3,
      sixes: 0,
      isOut: true,
    },
    {
      id: "aus-maxwell",
      name: "G. Maxwell",
      dismissal: "not out",
      runs: 41,
      balls: 21,
      fours: 4,
      sixes: 2,
      isOut: false,
    },
    {
      id: "aus-inglis",
      name: "J. Inglis",
      dismissal: "lbw b Bumrah",
      runs: 14,
      balls: 12,
      fours: 1,
      sixes: 0,
      isOut: true,
    },
    {
      id: "aus-david",
      name: "T. David",
      dismissal: "c Kohli b Arshdeep",
      runs: 12,
      balls: 9,
      fours: 0,
      sixes: 1,
      isOut: true,
    },
    {
      id: "aus-cummins",
      name: "P. Cummins",
      dismissal: "run out (Jadeja)",
      runs: 7,
      balls: 8,
      fours: 1,
      sixes: 0,
      isOut: true,
    },
  ],
  bowlers: [
    {
      id: "ind-bumrah",
      name: "J. Bumrah",
      overs: "4.0",
      legalBalls: 24,
      maidens: 0,
      runs: 26,
      wickets: 2,
      dots: 11,
    },
    {
      id: "ind-arshdeep",
      name: "A. Singh",
      overs: "4.0",
      legalBalls: 24,
      maidens: 0,
      runs: 41,
      wickets: 2,
      dots: 8,
    },
    {
      id: "ind-kuldeep",
      name: "K. Yadav",
      overs: "4.0",
      legalBalls: 24,
      maidens: 0,
      runs: 34,
      wickets: 1,
      dots: 7,
    },
    {
      id: "ind-pandya",
      name: "H. Pandya",
      overs: "4.0",
      legalBalls: 24,
      maidens: 0,
      runs: 42,
      wickets: 0,
      dots: 6,
    },
    {
      id: "ind-jadeja",
      name: "R. Jadeja",
      overs: "4.0",
      legalBalls: 24,
      maidens: 0,
      runs: 40,
      wickets: 0,
      dots: 6,
    },
  ],
};

// Exact reconciliation: batter runs 28+31+19+42+8+9 = 137; extras 2wd+1nb+1b+1lb = 5 -> 142/4.
// Balls faced: 19+22+15+23+6+3 = 88 (87 legal balls + 1 no-ball faced = 88).
const INNINGS_2_SUMMARY: InningsSummary = {
  innings: 2,
  battingTeam: { code: "IND", name: "India", shortName: "IND" },
  bowlingTeam: { code: "AUS", name: "Australia", shortName: "AUS" },
  score: INITIAL_BALLS[INITIAL_BALLS.length - 1].score,
  extras: { total: 5, wide: 2, noBall: 1, bye: 1, legBye: 1 },
  batters: [
    {
      id: "ind-rohit",
      name: "R. Sharma",
      dismissal: "c Maxwell b Starc",
      runs: 28,
      balls: 19,
      fours: 4,
      sixes: 1,
      isOut: true,
    },
    {
      id: "ind-jaiswal",
      name: "Y. Jaiswal",
      dismissal: "lbw b Hazlewood",
      runs: 31,
      balls: 22,
      fours: 5,
      sixes: 0,
      isOut: true,
    },
    {
      id: "ind-gill",
      name: "S. Gill",
      dismissal: "b Zampa",
      runs: 19,
      balls: 15,
      fours: 2,
      sixes: 0,
      isOut: true,
    },
    {
      id: "ind-kohli",
      name: "V. Kohli",
      dismissal: "not out",
      runs: 42,
      balls: 23,
      fours: 4,
      sixes: 1,
      isNonStriker: true,
      isOut: false,
    },
    {
      id: "ind-sky",
      name: "S. Yadav",
      dismissal: "c Inglis b Cummins",
      runs: 8,
      balls: 6,
      fours: 1,
      sixes: 0,
      isOut: true,
    },
    {
      id: "ind-pandya",
      name: "H. Pandya",
      dismissal: "not out",
      runs: 9,
      balls: 3,
      fours: 0,
      sixes: 1,
      isStriker: true,
      isOut: false,
    },
  ],
  bowlers: [
    {
      id: "aus-starc",
      name: "M. Starc",
      overs: "3.3",
      legalBalls: 21,
      maidens: 0,
      runs: 38,
      wickets: 1,
      dots: 6,
      isCurrent: true,
    },
    {
      id: "aus-hazlewood",
      name: "J. Hazlewood",
      overs: "4.0",
      legalBalls: 24,
      maidens: 0,
      runs: 31,
      wickets: 1,
      dots: 9,
    },
    {
      id: "aus-cummins",
      name: "P. Cummins",
      overs: "3.0",
      legalBalls: 18,
      maidens: 0,
      runs: 32,
      wickets: 1,
      dots: 5,
    },
    {
      id: "aus-zampa",
      name: "A. Zampa",
      overs: "4.0",
      legalBalls: 24,
      maidens: 0,
      runs: 39,
      wickets: 1,
      dots: 6,
    },
  ],
};

const LEADERBOARD: LeaderboardEntry[] = [
  {
    rank: 1,
    userId: "usr-ananya",
    name: "Ananya R.",
    points: 83,
    exactHits: 7,
    predictionsCount: 12,
  },
  {
    rank: 2,
    userId: "usr-karthik",
    name: "Karthik M.",
    points: 76,
    exactHits: 6,
    predictionsCount: 12,
  },
  {
    rank: 3,
    userId: "usr-riya",
    name: "Riya Verma",
    points: 69,
    exactHits: 5,
    predictionsCount: 11,
  },
  {
    rank: 4,
    userId: "usr-vikram",
    name: "Vikram S.",
    points: 63,
    exactHits: 5,
    predictionsCount: 10,
  },
  {
    rank: 5,
    userId: "usr-dev",
    name: "Dev Patel",
    points: 59,
    exactHits: 4,
    predictionsCount: 11,
  },
  {
    rank: 6,
    userId: "usr-mohan",
    name: "Mohan",
    points: 56,
    exactHits: 4,
    predictionsCount: 9,
  },
  {
    rank: 7,
    userId: "usr-sneha",
    name: "Sneha K.",
    points: 49,
    exactHits: 3,
    predictionsCount: 10,
  },
];

export const MOCK_DATASET: MockDataset = {
  match: {
    id: MATCH_ID,
    series: "Border-Gavaskar T20 Series · Match 3 of 5",
    title: "India vs Australia",
    venue: "M. Chinnaswamy Stadium, Bengaluru",
    format: "T20",
    maxOvers: 20,
    status: "live",
    currentInnings: 2,
    toss: "AUS won the toss and elected to bat first",
    target: 187,
    resultSummary: null,
    teamA: { code: "AUS", name: "Australia", shortName: "AUS" },
    teamB: { code: "IND", name: "India", shortName: "IND" },
    activeViewers: 1248,
    lastSyncedAt: "2026-12-25T16:23:15.000Z",
    lastSeq: INITIAL_BALLS[INITIAL_BALLS.length - 1].seq,
    currentPartnership: { runs: 27, balls: 9 },
    lastWicket: "S. Yadav c Inglis b Cummins 8 (6) · 112/4 (12.2 ov)",
  },
  inningsList: [INNINGS_1_SUMMARY, INNINGS_2_SUMMARY],
  recentOvers: buildRecentOvers(INITIAL_BALLS),
  balls: INITIAL_BALLS,
  upcomingBalls: UPCOMING_BALLS,
  predictionWindow: {
    innings: 2,
    over: 16,
    status: "open",
    previousSettlement: {
      over: 14,
      predictedBucket: "6-10",
      actualRuns: 9,
      actualBucket: "6-10",
      pointsAwarded: 10,
      outcome: "exact",
    },
  },
  leaderboard: LEADERBOARD,
  chatMessages: [
    {
      id: "chat-1",
      matchId: MATCH_ID,
      userId: "usr-ananya",
      displayName: "Ananya R.",
      text: "That cover drive off Hazlewood was pure timing. Kohli looks completely locked in.",
      createdAt: "2026-12-25T16:20:58.000Z",
    },
    {
      id: "chat-2",
      matchId: MATCH_ID,
      userId: "usr-karthik",
      displayName: "Karthik M.",
      text: "Called 6-10 on over 14! Back up to #2 on the board.",
      createdAt: "2026-12-25T16:21:52.000Z",
    },
    {
      id: "chat-3",
      matchId: MATCH_ID,
      userId: "usr-dev",
      displayName: "Dev Patel",
      text: "45 off 33 with Pandya swinging — Chinnaswamy is electric right now.",
      createdAt: "2026-12-25T16:22:32.000Z",
    },
    {
      id: "chat-4",
      matchId: MATCH_ID,
      userId: "usr-riya",
      displayName: "Riya Verma",
      text: "Going bold with 11+ for over 16 if Starc keeps missing his yorker length.",
      createdAt: "2026-12-25T16:23:05.000Z",
    },
  ],
  demoUser: {
    id: "usr-mohan",
    name: "Mohan",
    email: "mohan@example.com",
    role: "fan",
  },
  quickAskPrompts: [
    "Who is the top scorer?",
    "How many runs does India need?",
    "What is the current run rate?",
    "Who will win this match?",
  ],
  askCatalog: {
    "who is the top scorer?": {
      question: "Who is the top scorer?",
      answer:
        "For Australia in innings 1, T. Head top-scored with 48 off 27 balls. For India in the live chase, V. Kohli leads with 42* off 23 balls (4 fours, 1 six).",
      groundedSeq: 215,
      refused: false,
      factsUsed: ["innings_1.batters[0]", "innings_2.batters[3]"],
      latencyMs: 420,
    },
    "how many runs does india need?": {
      question: "How many runs does India need?",
      answer:
        "India need 45 runs from 33 remaining legal balls (5.3 overs) to chase Australia's target of 187. Required run rate is 8.18.",
      groundedSeq: 215,
      refused: false,
      factsUsed: ["match.target=187", "innings_2.score=142/4 (14.3)"],
      latencyMs: 310,
    },
    "what is the current run rate?": {
      question: "What is the current run rate?",
      answer:
        "India's current run rate is 9.79 (142 runs from 14.3 overs / 87 legal balls), compared to the required rate of 8.18.",
      groundedSeq: 215,
      refused: false,
      factsUsed: ["innings_2.score.runRate=9.79", "innings_2.legalBalls=87"],
      latencyMs: 280,
    },
    "who will win this match?": {
      question: "Who will win this match?",
      answer:
        "I can only answer using recorded match statistics and cannot predict future match outcomes or declare a winner while the chase is in progress.",
      groundedSeq: 215,
      refused: true,
      factsUsed: ["policy:no_future_predictions"],
      latencyMs: 190,
    },
  },
};

export function recomputeOversFromBalls(
  balls: BallDetail[]
): RecentOverSummary[] {
  return buildRecentOvers(balls);
}

function parseLegalBallsCount(overs: string): number {
  const [completedStr, ballsStr] = overs.split(".");
  return (
    (Number.parseInt(completedStr ?? "0", 10) || 0) * 6 +
    (Number.parseInt(ballsStr ?? "0", 10) || 0)
  );
}

/**
 * Single source of truth for MatchFeed cards and the desktop Multi-Match Ticker Strip.
 * The featured `demo` card always mirrors the live ScoreSnapshot so scores never drift.
 */
export function buildMatchFeedCards(
  liveScore: ScoreSnapshot = INITIAL_BALLS[INITIAL_BALLS.length - 1].score
): MatchCardSummary[] {
  const legalBalls = parseLegalBallsCount(liveScore.overs);
  const ballsLeft = Math.max(0, MOCK_DATASET.match.maxOvers * 6 - legalBalls);
  const runsNeeded = Math.max(0, MOCK_DATASET.match.target - liveScore.runs);

  const inn2 = MOCK_DATASET.inningsList[1];
  const striker = inn2.batters.find((b) => b.isStriker);
  const nonStriker = inn2.batters.find((b) => b.isNonStriker);
  const creaseNote = [nonStriker, striker]
    .filter((b): b is NonNullable<typeof b> => Boolean(b))
    .map((b) => `${b.name} ${b.runs}* (${b.balls})`)
    .join("  ·  ");

  return [
    {
      id: MATCH_ID,
      format: "t20",
      status: "live",
      series: MOCK_DATASET.match.series,
      venue: MOCK_DATASET.match.venue,
      pastel: "bg-pastel-sky",
      isInteractive: true,
      team1: { code: "AUS", name: "Australia", avatarPastel: "bg-pastel-butter" },
      team2: { code: "IND", name: "India", avatarPastel: "bg-pastel-sky" },
      team1Score: "186/6 (20.0)",
      team2Score: `${liveScore.runs}/${liveScore.wickets}`,
      team2Batting: true,
      statusLine: `India need ${runsNeeded} runs in ${ballsLeft} balls`,
      creaseNote,
      crr: `CRR ${liveScore.runRate.toFixed(2)}`,
    },
    {
      id: "m2",
      format: "odi",
      status: "live",
      series: "ENG tour of SA · 1st ODI · Cape Town",
      venue: "Newlands, Cape Town",
      pastel: "bg-pastel-periwinkle",
      team1: { code: "SA", name: "South Africa", avatarPastel: "bg-pastel-mint" },
      team2: { code: "ENG", name: "England", avatarPastel: "bg-pastel-sky" },
      team1Score: "241/5 (42.3)",
      statusLine: "South Africa elected to bat first",
      creaseNote: "D. Miller 78* (82)  ·  K. Maharaj 12* (8)",
      crr: "CRR 5.67",
    },
    {
      id: "m3",
      format: "t20",
      status: "upcoming",
      series: "IPL 2026 · Match 15 · Mumbai",
      venue: "Wankhede Stadium",
      pastel: "bg-pastel-peach",
      team1: { code: "MI", name: "Mumbai Indians", avatarPastel: "bg-pastel-sky" },
      team2: { code: "RCB", name: "RCB", avatarPastel: "bg-pastel-rose" },
      statusLine: "Match starts soon",
      time: "Today, 7:30 PM IST",
    },
    {
      id: "m4",
      format: "test",
      status: "result",
      series: "Border-Gavaskar · 3rd Test · Brisbane",
      venue: "Gabba, Brisbane",
      pastel: "bg-pastel-mint",
      team1: { code: "AUS", name: "Australia", avatarPastel: "bg-pastel-butter" },
      team2: { code: "IND", name: "India", avatarPastel: "bg-pastel-sky" },
      team1Score: "318 & 234",
      team2Score: "356 & 197/6",
      statusLine: "India won by 4 wickets",
    },
    {
      id: "m5",
      format: "odi",
      status: "upcoming",
      series: "NZ tour of PAK · 2nd ODI · Karachi",
      venue: "National Stadium, Karachi",
      pastel: "bg-pastel-butter",
      team1: { code: "PAK", name: "Pakistan", avatarPastel: "bg-pastel-mint" },
      team2: { code: "NZ", name: "New Zealand", avatarPastel: "bg-pastel-sky" },
      statusLine: "Match starts soon",
      time: "Tomorrow, 2:00 PM PKT",
    },
    {
      id: "m6",
      format: "t20",
      status: "result",
      series: "Asia Cup · Final · Colombo",
      venue: "R. Premadasa Stadium",
      pastel: "bg-pastel-rose",
      team1: { code: "IND", name: "India", avatarPastel: "bg-pastel-sky" },
      team2: { code: "SL", name: "Sri Lanka", avatarPastel: "bg-pastel-mint" },
      team1Score: "178/4 (20.0)",
      team2Score: "164/8 (20.0)",
      statusLine: "India won by 14 runs",
    },
  ];
}

// Type-level sanity check that BallDetail stays assignable to @krikbuzz/shared BallEvent
export type _AssertBallEventCompatibility =
  BallDetail extends BallEvent ? true : never;
