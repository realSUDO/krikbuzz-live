import 'dotenv/config';
import { and, eq, isNull } from 'drizzle-orm';
import type { PlayerRole, SimulationMode } from '@krikbuzz/shared';
import { ensureSeededAdminUser } from '../auth/service.js';
import { buildMatchRowsForFixture, MATCH_FIXTURE_POOL } from './fixtures.js';
import { closeDatabasePool, db } from './index.js';
import {
  innings,
  matches,
  players,
  simulationControls,
} from './schema/index.js';

export type SeedPlayerSpec = {
  id: string;
  matchId: string;
  teamCode: string;
  name: string;
  role: PlayerRole;
  battingOrder: number;
};

export const DEMO_MATCH_ID = 'demo';

export const DEMO_MATCH = {
  id: DEMO_MATCH_ID,
  title: 'IND vs AUS — Live T20',
  teamAName: 'India',
  teamACode: 'IND',
  teamBName: 'Australia',
  teamBCode: 'AUS',
  format: 'T20',
  maxOvers: 20,
  status: 'scheduled' as const,
  currentInnings: 1,
  lastSeq: 0,
  target: null as number | null,
  resultSummary: null as string | null,
  series: 'Simulated T20 · Demo Match',
  venue: 'Wankhede Stadium, Mumbai',
  tossSummary: 'India won the toss and opted to bat first',
};

export const DEMO_INNINGS = [
  {
    id: 'demo:1',
    matchId: DEMO_MATCH_ID,
    number: 1,
    battingTeamCode: 'IND',
    bowlingTeamCode: 'AUS',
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
    id: 'demo:2',
    matchId: DEMO_MATCH_ID,
    number: 2,
    battingTeamCode: 'AUS',
    bowlingTeamCode: 'IND',
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    extrasWide: 0,
    extrasNoBall: 0,
    extrasBye: 0,
    extrasLegBye: 0,
    status: 'pending' as const,
  },
];

const IND_SQUAD: Array<{ name: string; role: PlayerRole }> = [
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
];

const AUS_SQUAD: Array<{ name: string; role: PlayerRole }> = [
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
];

export const DEMO_PLAYERS: SeedPlayerSpec[] = [
  ...IND_SQUAD.map((p, idx) => ({
    id: `demo:IND:${idx + 1}`,
    matchId: DEMO_MATCH_ID,
    teamCode: 'IND',
    name: p.name,
    role: p.role,
    battingOrder: idx + 1,
  })),
  ...AUS_SQUAD.map((p, idx) => ({
    id: `demo:AUS:${idx + 1}`,
    matchId: DEMO_MATCH_ID,
    teamCode: 'AUS',
    name: p.name,
    role: p.role,
    battingOrder: idx + 1,
  })),
];

function resolveInitialMode(): SimulationMode {
  const raw = (process.env.SIMULATION_MODE ?? 'MANUAL').toUpperCase();
  if (raw === 'AUTO' || raw === 'ALWAYS' || raw === 'MANUAL') {
    return raw;
  }
  return 'MANUAL';
}

export async function seedDemoMatch(): Promise<void> {
  if (!db) {
    throw new Error('DATABASE_URL is not configured — cannot seed demo match.');
  }

  const initialMode = resolveInitialMode();

  await db.transaction(async (tx) => {
    await tx
      .insert(matches)
      .values(DEMO_MATCH)
      .onConflictDoNothing({ target: matches.id });

    // Backfill real metadata on already-seeded rows after migration 0005
    await tx
      .update(matches)
      .set({
        series: DEMO_MATCH.series,
        venue: DEMO_MATCH.venue,
        tossSummary: DEMO_MATCH.tossSummary,
      })
      .where(and(eq(matches.id, DEMO_MATCH_ID), isNull(matches.series)));

    // Seed two real upcoming queued matches (queue-1, queue-2) idempotently
    const queuedSpecs = [
      { id: 'queue-1', fixture: MATCH_FIXTURE_POOL[1]! },
      { id: 'queue-2', fixture: MATCH_FIXTURE_POOL[2]! },
    ];
    for (const q of queuedSpecs) {
      const rows = buildMatchRowsForFixture(q.id, q.fixture);
      await tx
        .insert(matches)
        .values(rows.match)
        .onConflictDoNothing({ target: matches.id });
      await tx
        .insert(innings)
        .values(rows.innings)
        .onConflictDoNothing({ target: innings.id });
      await tx
        .insert(players)
        .values(rows.players)
        .onConflictDoNothing({ target: players.id });
    }

    await tx
      .insert(innings)
      .values(DEMO_INNINGS)
      .onConflictDoNothing({ target: innings.id });

    await tx
      .insert(players)
      .values(DEMO_PLAYERS)
      .onConflictDoNothing({ target: players.id });

    await tx
      .insert(simulationControls)
      .values({
        matchId: DEMO_MATCH_ID,
        mode: initialMode,
        isRunning: false,
        intervalMs: 2999,
      })
      .onConflictDoNothing({ target: simulationControls.matchId });
  });

  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    await ensureSeededAdminUser(db, adminEmail, adminPassword);
  }
}

// Run when invoked directly via `pnpm --filter @krikbuzz/api db:seed`
const isDirectExecution =
  process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');

if (isDirectExecution) {
  seedDemoMatch()
    .then(async () => {
      console.log('Seeded demo match (IND vs AUS — Live T20) idempotently.');
      await closeDatabasePool();
    })
    .catch(async (err) => {
      console.error('Failed to seed demo match:', err);
      await closeDatabasePool();
      process.exit(1);
    });
}
