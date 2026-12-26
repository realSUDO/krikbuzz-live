import type { PlayerRole } from '@krikbuzz/shared';

export type FixturePlayerSpec = {
  name: string;
  role: PlayerRole;
};

export type MatchFixtureSpec = {
  key: string;
  title: string;
  series: string;
  venue: string;
  tossSummary: string;
  teamA: {
    code: string;
    name: string;
    squad: FixturePlayerSpec[];
  };
  teamB: {
    code: string;
    name: string;
    squad: FixturePlayerSpec[];
  };
};

const SQUADS: Record<string, { name: string; squad: FixturePlayerSpec[] }> = {
  IND: {
    name: 'India',
    squad: [
      { name: 'Rohit Sharma', role: 'batter' },
      { name: 'Yashasvi Jaiswal', role: 'batter' },
      { name: 'Virat Kohli', role: 'batter' },
      { name: 'Suryakumar Yadav', role: 'batter' },
      { name: 'Rishabh Pant', role: 'keeper' },
      { name: 'Hardik Pandya', role: 'all_rounder' },
      { name: 'Ravindra Jadeja', role: 'all_rounder' },
      { name: 'Axar Patel', role: 'all_rounder' },
      { name: 'Kuldeep Yadav', role: 'bowler' },
      { name: 'Jasprit Bumrah', role: 'bowler' },
      { name: 'Arshdeep Singh', role: 'bowler' },
    ],
  },
  AUS: {
    name: 'Australia',
    squad: [
      { name: 'Travis Head', role: 'batter' },
      { name: 'Mitchell Marsh', role: 'all_rounder' },
      { name: 'Steve Smith', role: 'batter' },
      { name: 'Glenn Maxwell', role: 'all_rounder' },
      { name: 'Marcus Stoinis', role: 'all_rounder' },
      { name: 'Josh Inglis', role: 'keeper' },
      { name: 'Tim David', role: 'batter' },
      { name: 'Pat Cummins', role: 'bowler' },
      { name: 'Mitchell Starc', role: 'bowler' },
      { name: 'Adam Zampa', role: 'bowler' },
      { name: 'Josh Hazlewood', role: 'bowler' },
    ],
  },
  ENG: {
    name: 'England',
    squad: [
      { name: 'Phil Salt', role: 'keeper' },
      { name: 'Jos Buttler', role: 'batter' },
      { name: 'Will Jacks', role: 'all_rounder' },
      { name: 'Harry Brook', role: 'batter' },
      { name: 'Liam Livingstone', role: 'all_rounder' },
      { name: 'Moeen Ali', role: 'all_rounder' },
      { name: 'Sam Curran', role: 'all_rounder' },
      { name: 'Jofra Archer', role: 'bowler' },
      { name: 'Adil Rashid', role: 'bowler' },
      { name: 'Mark Wood', role: 'bowler' },
      { name: 'Reece Topley', role: 'bowler' },
    ],
  },
  SA: {
    name: 'South Africa',
    squad: [
      { name: 'Quinton de Kock', role: 'keeper' },
      { name: 'Reeza Hendricks', role: 'batter' },
      { name: 'Aiden Markram', role: 'all_rounder' },
      { name: 'Heinrich Klaasen', role: 'batter' },
      { name: 'David Miller', role: 'batter' },
      { name: 'Tristan Stubbs', role: 'batter' },
      { name: 'Marco Jansen', role: 'all_rounder' },
      { name: 'Keshav Maharaj', role: 'bowler' },
      { name: 'Kagiso Rabada', role: 'bowler' },
      { name: 'Anrich Nortje', role: 'bowler' },
      { name: 'Tabraiz Shamsi', role: 'bowler' },
    ],
  },
  NZ: {
    name: 'New Zealand',
    squad: [
      { name: 'Devon Conway', role: 'keeper' },
      { name: 'Finn Allen', role: 'batter' },
      { name: 'Kane Williamson', role: 'batter' },
      { name: 'Daryl Mitchell', role: 'all_rounder' },
      { name: 'Glenn Phillips', role: 'all_rounder' },
      { name: 'Mark Chapman', role: 'batter' },
      { name: 'Mitchell Santner', role: 'all_rounder' },
      { name: 'Tim Southee', role: 'bowler' },
      { name: 'Trent Boult', role: 'bowler' },
      { name: 'Lockie Ferguson', role: 'bowler' },
      { name: 'Ish Sodhi', role: 'bowler' },
    ],
  },
  PAK: {
    name: 'Pakistan',
    squad: [
      { name: 'Mohammad Rizwan', role: 'keeper' },
      { name: 'Babar Azam', role: 'batter' },
      { name: 'Fakhar Zaman', role: 'batter' },
      { name: 'Iftikhar Ahmed', role: 'all_rounder' },
      { name: 'Shadab Khan', role: 'all_rounder' },
      { name: 'Imad Wasim', role: 'all_rounder' },
      { name: 'Saim Ayub', role: 'batter' },
      { name: 'Shaheen Afridi', role: 'bowler' },
      { name: 'Naseem Shah', role: 'bowler' },
      { name: 'Haris Rauf', role: 'bowler' },
      { name: 'Abrar Ahmed', role: 'bowler' },
    ],
  },
};

function buildFixture(
  codeA: keyof typeof SQUADS,
  codeB: keyof typeof SQUADS,
  venue: string,
): MatchFixtureSpec {
  const teamA = SQUADS[codeA]!;
  const teamB = SQUADS[codeB]!;
  return {
    key: `${codeA}-${codeB}`,
    title: `${codeA} vs ${codeB} — Live T20`,
    series: 'Simulated T20 · Demo Series',
    venue,
    tossSummary: `${teamA.name} won the toss and opted to bat first`,
    teamA: { code: codeA, name: teamA.name, squad: teamA.squad },
    teamB: { code: codeB, name: teamB.name, squad: teamB.squad },
  };
}

export const MATCH_FIXTURE_POOL: MatchFixtureSpec[] = [
  buildFixture('IND', 'AUS', 'Wankhede Stadium, Mumbai'),
  buildFixture('SA', 'ENG', 'Newlands, Cape Town'),
  buildFixture('PAK', 'NZ', 'Gaddafi Stadium, Lahore'),
  buildFixture('AUS', 'ENG', 'Melbourne Cricket Ground, Melbourne'),
  buildFixture('IND', 'SA', 'M. Chinnaswamy Stadium, Bengaluru'),
  buildFixture('NZ', 'ENG', 'Eden Park, Auckland'),
];

/**
 * Picks a random fixture from the pool avoiding any title currently in `excludeTitles`
 * (e.g., active `demo` + queued `queue-1`), preventing back-to-back duplicate matchups.
 */
export function pickNextFixture(
  excludeTitles: string[] = [],
  rng: () => number = Math.random,
): MatchFixtureSpec {
  const excluded = new Set(excludeTitles.map((t) => t.trim().toLowerCase()));
  const eligible = MATCH_FIXTURE_POOL.filter(
    (f) => !excluded.has(f.title.trim().toLowerCase()),
  );
  const candidates = eligible.length > 0 ? eligible : MATCH_FIXTURE_POOL;
  const idx = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[idx]!;
}

export function findFixtureByTeams(
  teamACode: string,
  teamBCode: string,
): MatchFixtureSpec {
  const match = MATCH_FIXTURE_POOL.find(
    (f) => f.teamA.code === teamACode && f.teamB.code === teamBCode,
  );
  if (match) return match;
  return buildFixture(
    (teamACode in SQUADS ? teamACode : 'IND') as keyof typeof SQUADS,
    (teamBCode in SQUADS ? teamBCode : 'AUS') as keyof typeof SQUADS,
    'Simulated Ground',
  );
}

export function buildMatchRowsForFixture(
  matchId: string,
  fixture: MatchFixtureSpec,
) {
  return {
    match: {
      id: matchId,
      title: fixture.title,
      teamAName: fixture.teamA.name,
      teamACode: fixture.teamA.code,
      teamBName: fixture.teamB.name,
      teamBCode: fixture.teamB.code,
      format: 'T20',
      maxOvers: 20,
      status: 'scheduled' as const,
      currentInnings: 1,
      lastSeq: 0,
      target: null as number | null,
      resultSummary: null as string | null,
      series: fixture.series,
      venue: fixture.venue,
      tossSummary: fixture.tossSummary,
    },
    innings: [
      {
        id: `${matchId}:1`,
        matchId,
        number: 1,
        battingTeamCode: fixture.teamA.code,
        bowlingTeamCode: fixture.teamB.code,
        totalRuns: 0,
        wickets: 0,
        legalBalls: 0,
        extrasWide: 0,
        extrasNoBall: 0,
        extrasBye: 0,
        extrasLegBye: 0,
        status: 'in_progress' as const,
      },
      {
        id: `${matchId}:2`,
        matchId,
        number: 2,
        battingTeamCode: fixture.teamB.code,
        bowlingTeamCode: fixture.teamA.code,
        totalRuns: 0,
        wickets: 0,
        legalBalls: 0,
        extrasWide: 0,
        extrasNoBall: 0,
        extrasBye: 0,
        extrasLegBye: 0,
        status: 'pending' as const,
      },
    ],
    players: [
      ...fixture.teamA.squad.map((p, idx) => ({
        id: `${matchId}:${fixture.teamA.code}:${idx + 1}`,
        matchId,
        teamCode: fixture.teamA.code,
        name: p.name,
        role: p.role,
        battingOrder: idx + 1,
      })),
      ...fixture.teamB.squad.map((p, idx) => ({
        id: `${matchId}:${fixture.teamB.code}:${idx + 1}`,
        matchId,
        teamCode: fixture.teamB.code,
        name: p.name,
        role: p.role,
        battingOrder: idx + 1,
      })),
    ],
  };
}
