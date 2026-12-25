import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// Stage 1 core Drizzle schema — full auth, engagement & AI tables follow
// specs/03-architecture/database-and-erd.md in Stages 3-5.

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  teamAName: text('team_a_name').notNull(),
  teamACode: text('team_a_code').notNull(),
  teamBName: text('team_b_name').notNull(),
  teamBCode: text('team_b_code').notNull(),
  format: text('format').notNull().default('T20'),
  maxOvers: integer('max_overs').notNull().default(20),
  status: text('status').notNull().default('scheduled'),
  currentInnings: integer('current_innings').notNull().default(1),
  lastSeq: integer('last_seq').notNull().default(0),
  target: integer('target'),
  resultSummary: text('result_summary'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const innings = pgTable(
  'innings',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    battingTeamCode: text('batting_team_code').notNull(),
    bowlingTeamCode: text('bowling_team_code').notNull(),
    totalRuns: integer('total_runs').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    legalBalls: integer('legal_balls').notNull().default(0),
    extrasWide: integer('extras_wide').notNull().default(0),
    extrasNoBall: integer('extras_no_ball').notNull().default(0),
    extrasBye: integer('extras_bye').notNull().default(0),
    extrasLegBye: integer('extras_leg_bye').notNull().default(0),
    status: text('status').notNull().default('pending'),
    summaryHighlights: jsonb('summary_highlights'),
  },
  (table) => [
    uniqueIndex('idx_innings_match_number').on(table.matchId, table.number),
  ],
);

export const deliveries = pgTable(
  'deliveries',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    inningsId: text('innings_id')
      .notNull()
      .references(() => innings.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    inningsNumber: integer('innings_number').notNull(),
    overNumber: integer('over_number').notNull(),
    ballInOver: integer('ball_in_over').notNull(),
    isLegal: boolean('is_legal').notNull(),
    batterRuns: integer('batter_runs').notNull().default(0),
    extraType: text('extra_type').notNull().default('none'),
    extraRuns: integer('extra_runs').notNull().default(0),
    totalRuns: integer('total_runs').notNull().default(0),
    isWicket: boolean('is_wicket').notNull().default(false),
    wicketType: text('wicket_type'),
    displayLabel: text('display_label').notNull(),
    snapshotRuns: integer('snapshot_runs').notNull(),
    snapshotWickets: integer('snapshot_wickets').notNull(),
    snapshotLegalBalls: integer('snapshot_legal_balls').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_deliveries_match_seq').on(table.matchId, table.seq),
    index('idx_deliveries_match_innings_over').on(
      table.matchId,
      table.inningsNumber,
      table.overNumber,
    ),
  ],
);

export const simulationControls = pgTable('simulation_controls', {
  matchId: text('match_id')
    .primaryKey()
    .references(() => matches.id, { onDelete: 'cascade' }),
  mode: text('mode').notNull().default('MANUAL'),
  isRunning: boolean('is_running').notNull().default(false),
  intervalMs: integer('interval_ms').notNull().default(2500),
  leaseOwner: text('lease_owner'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  lastViewerAt: timestamp('last_viewer_at', { withTimezone: true }),
  lastError: text('last_error'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
