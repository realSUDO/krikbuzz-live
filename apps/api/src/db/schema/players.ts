import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { matches } from './matches.js';

export const players = pgTable(
  'players',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    teamCode: text('team_code').notNull(),
    name: text('name').notNull(),
    role: text('role').notNull(),
    battingOrder: integer('batting_order').notNull(),
  },
  (table) => [
    uniqueIndex('idx_players_match_team_order').on(
      table.matchId,
      table.teamCode,
      table.battingOrder,
    ),
    index('idx_players_match_team').on(table.matchId, table.teamCode),
    check(
      'chk_players_role',
      sql`${table.role} IN ('batter', 'bowler', 'all_rounder', 'keeper')`,
    ),
    check('chk_players_batting_order', sql`${table.battingOrder} BETWEEN 1 AND 11`),
  ],
);
