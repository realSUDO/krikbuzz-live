import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { matches } from './matches.js';

export const simulationControls = pgTable(
  'simulation_controls',
  {
    matchId: text('match_id')
      .primaryKey()
      .references(() => matches.id, { onDelete: 'cascade' }),
    mode: text('mode').notNull().default('MANUAL'),
    isRunning: boolean('is_running').notNull().default(false),
    intervalMs: integer('interval_ms').notNull().default(2500),
    autoIdleStopMs: integer('auto_idle_stop_ms').notNull().default(1200000),
    leaseOwner: text('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    lastViewerAt: timestamp('last_viewer_at', { withTimezone: true }),
    lastError: text('last_error'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_simulation_controls_mode',
      sql`${table.mode} IN ('AUTO', 'ALWAYS', 'MANUAL')`,
    ),
    check('chk_simulation_controls_interval', sql`${table.intervalMs} >= 250`),
    check(
      'chk_simulation_controls_auto_idle_stop',
      sql`${table.autoIdleStopMs} IN (60000, 300000, 600000, 1200000)`,
    ),
  ],
);
