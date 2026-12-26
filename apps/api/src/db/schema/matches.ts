import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const matches = pgTable(
  'matches',
  {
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
    series: text('series'),
    venue: text('venue'),
    tossSummary: text('toss_summary'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_matches_status',
      sql`${table.status} IN ('scheduled', 'live', 'innings_break', 'completed')`,
    ),
    check(
      'chk_matches_current_innings',
      sql`${table.currentInnings} IN (1, 2)`,
    ),
    check('chk_matches_max_overs', sql`${table.maxOvers} > 0`),
    check('chk_matches_last_seq', sql`${table.lastSeq} >= 0`),
  ],
);
