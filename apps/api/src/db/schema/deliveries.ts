import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { innings } from './innings.js';
import { matches } from './matches.js';
import { players } from './players.js';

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
    strikerId: text('striker_id')
      .notNull()
      .references(() => players.id, { onDelete: 'restrict' }),
    nonStrikerId: text('non_striker_id')
      .notNull()
      .references(() => players.id, { onDelete: 'restrict' }),
    bowlerId: text('bowler_id')
      .notNull()
      .references(() => players.id, { onDelete: 'restrict' }),
    batterRuns: integer('batter_runs').notNull().default(0),
    extraType: text('extra_type').notNull().default('none'),
    extraRuns: integer('extra_runs').notNull().default(0),
    totalRuns: integer('total_runs').notNull().default(0),
    isWicket: boolean('is_wicket').notNull().default(false),
    wicketType: text('wicket_type'),
    dismissedPlayerId: text('dismissed_player_id').references(() => players.id, {
      onDelete: 'restrict',
    }),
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
    index('idx_deliveries_striker').on(table.strikerId),
    index('idx_deliveries_bowler').on(table.bowlerId),
    check('chk_deliveries_seq', sql`${table.seq} > 0`),
    check('chk_deliveries_innings_number', sql`${table.inningsNumber} IN (1, 2)`),
    check('chk_deliveries_over_number', sql`${table.overNumber} > 0`),
    check('chk_deliveries_ball_in_over', sql`${table.ballInOver} BETWEEN 1 AND 6`),
    check(
      'chk_deliveries_extra_type',
      sql`${table.extraType} IN ('none', 'wide', 'no_ball', 'bye', 'leg_bye')`,
    ),
    check(
      'chk_deliveries_wicket_type',
      sql`${table.wicketType} IS NULL OR ${table.wicketType} IN ('bowled', 'caught', 'lbw', 'stumped', 'run_out', 'hit_wicket')`,
    ),
    check('chk_deliveries_total_runs', sql`${table.totalRuns} = ${table.batterRuns} + ${table.extraRuns}`),
  ],
);
