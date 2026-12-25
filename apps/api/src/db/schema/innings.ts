import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { matches } from './matches.js';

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
    check('chk_innings_number', sql`${table.number} IN (1, 2)`),
    check(
      'chk_innings_status',
      sql`${table.status} IN ('pending', 'in_progress', 'completed')`,
    ),
    check('chk_innings_wickets', sql`${table.wickets} BETWEEN 0 AND 10`),
    check('chk_innings_legal_balls', sql`${table.legalBalls} >= 0`),
    check('chk_innings_total_runs', sql`${table.totalRuns} >= 0`),
  ],
);
