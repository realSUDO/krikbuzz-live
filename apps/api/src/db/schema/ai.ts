import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { deliveries } from './deliveries.js';
import { matches } from './matches.js';

export const aiCommentary = pgTable(
  'ai_commentary',
  {
    id: text('id').primaryKey(),
    deliveryId: text('delivery_id')
      .notNull()
      .references(() => deliveries.id, { onDelete: 'cascade' }),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    line: text('line').notNull(),
    model: text('model').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_ai_commentary_delivery').on(table.deliveryId),
    index('idx_ai_commentary_match_seq').on(table.matchId, table.seq),
    check('chk_ai_commentary_seq', sql`${table.seq} > 0`),
    check(
      'chk_ai_commentary_line_non_empty',
      sql`char_length(trim(${table.line})) > 0`,
    ),
  ],
);

export const aiJobs = pgTable(
  'ai_jobs',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text('kind').notNull(),
    status: text('status').notNull().default('queued'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    model: text('model'),
    inputTokens: integer('input_tokens').notNull().default(0),
    cachedInputTokens: integer('cached_input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    estimatedCostUsd: numeric('estimated_cost_usd', { precision: 12, scale: 6 })
      .notNull()
      .default('0'),
    errorMessage: text('error_message'),
    attempts: integer('attempts').notNull().default(0),
    latencyMs: integer('latency_ms'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_ai_jobs_match_status').on(table.matchId, table.status),
    index('idx_ai_jobs_match_kind').on(table.matchId, table.kind),
    check(
      'chk_ai_jobs_kind',
      sql`${table.kind} IN ('commentary_batch', 'ask', 'moderation', 'innings_summary')`,
    ),
    check(
      'chk_ai_jobs_status',
      sql`${table.status} IN ('queued', 'running', 'completed', 'failed')`,
    ),
    check('chk_ai_jobs_attempts', sql`${table.attempts} >= 0`),
    check('chk_ai_jobs_input_tokens', sql`${table.inputTokens} >= 0`),
    check(
      'chk_ai_jobs_cached_input_tokens',
      sql`${table.cachedInputTokens} >= 0`,
    ),
    check('chk_ai_jobs_output_tokens', sql`${table.outputTokens} >= 0`),
  ],
);
