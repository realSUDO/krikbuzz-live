import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { matches } from './matches.js';

export const predictions = pgTable(
  'predictions',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    innings: integer('innings').notNull(),
    over: integer('over').notNull(),
    bucket: text('bucket').notNull(),
    actualRuns: integer('actual_runs'),
    actualBucket: text('actual_bucket'),
    pointsAwarded: integer('points_awarded'),
    settledAt: timestamp('settled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_predictions_match_innings_over_user').on(
      table.matchId,
      table.innings,
      table.over,
      table.userId,
    ),
    index('idx_predictions_match_over').on(table.matchId, table.innings, table.over),
    index('idx_predictions_match_user').on(table.matchId, table.userId),
    check('chk_predictions_innings', sql`${table.innings} IN (1, 2)`),
    check('chk_predictions_over', sql`${table.over} > 0`),
    check(
      'chk_predictions_bucket',
      sql`${table.bucket} IN ('0-5', '6-10', '11+')`,
    ),
    check(
      'chk_predictions_actual_bucket',
      sql`${table.actualBucket} IS NULL OR ${table.actualBucket} IN ('0-5', '6-10', '11+')`,
    ),
    check(
      'chk_predictions_points',
      sql`${table.pointsAwarded} IS NULL OR ${table.pointsAwarded} IN (0, 3, 10)`,
    ),
  ],
);
