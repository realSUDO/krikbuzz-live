import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { matches } from './matches.js';

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    text: text('text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_chat_match_created').on(table.matchId, table.createdAt),
    check('chk_chat_text_non_empty', sql`char_length(trim(${table.text})) > 0`),
    check('chk_chat_text_max_len', sql`char_length(${table.text}) <= 240`),
  ],
);
