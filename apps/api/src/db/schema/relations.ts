import { relations } from 'drizzle-orm';
import { accounts, sessions, users } from './auth.js';
import { aiCommentary, aiJobs } from './ai.js';
import { chatMessages } from './chat.js';
import { deliveries } from './deliveries.js';
import { innings } from './innings.js';
import { matches } from './matches.js';
import { players } from './players.js';
import { predictions } from './predictions.js';
import { simulationControls } from './simulation-control.js';

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  accounts: many(accounts),
  predictions: many(predictions),
  chatMessages: many(chatMessages),
  aiJobs: many(aiJobs),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
}));

export const matchesRelations = relations(matches, ({ many, one }) => ({
  innings: many(innings),
  players: many(players),
  deliveries: many(deliveries),
  predictions: many(predictions),
  chatMessages: many(chatMessages),
  aiCommentary: many(aiCommentary),
  aiJobs: many(aiJobs),
  simulationControl: one(simulationControls, {
    fields: [matches.id],
    references: [simulationControls.matchId],
  }),
}));

export const inningsRelations = relations(innings, ({ one, many }) => ({
  match: one(matches, {
    fields: [innings.matchId],
    references: [matches.id],
  }),
  deliveries: many(deliveries),
}));

export const playersRelations = relations(players, ({ one }) => ({
  match: one(matches, {
    fields: [players.matchId],
    references: [matches.id],
  }),
}));

export const deliveriesRelations = relations(deliveries, ({ one }) => ({
  match: one(matches, {
    fields: [deliveries.matchId],
    references: [matches.id],
  }),
  innings: one(innings, {
    fields: [deliveries.inningsId],
    references: [innings.id],
  }),
  striker: one(players, {
    fields: [deliveries.strikerId],
    references: [players.id],
    relationName: 'striker',
  }),
  nonStriker: one(players, {
    fields: [deliveries.nonStrikerId],
    references: [players.id],
    relationName: 'nonStriker',
  }),
  bowler: one(players, {
    fields: [deliveries.bowlerId],
    references: [players.id],
    relationName: 'bowler',
  }),
  dismissedPlayer: one(players, {
    fields: [deliveries.dismissedPlayerId],
    references: [players.id],
    relationName: 'dismissedPlayer',
  }),
  commentary: one(aiCommentary, {
    fields: [deliveries.id],
    references: [aiCommentary.deliveryId],
  }),
}));

export const simulationControlsRelations = relations(
  simulationControls,
  ({ one }) => ({
    match: one(matches, {
      fields: [simulationControls.matchId],
      references: [matches.id],
    }),
  }),
);

export const predictionsRelations = relations(predictions, ({ one }) => ({
  match: one(matches, {
    fields: [predictions.matchId],
    references: [matches.id],
  }),
  user: one(users, {
    fields: [predictions.userId],
    references: [users.id],
  }),
}));

export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  match: one(matches, {
    fields: [chatMessages.matchId],
    references: [matches.id],
  }),
  user: one(users, {
    fields: [chatMessages.userId],
    references: [users.id],
  }),
}));

export const aiCommentaryRelations = relations(aiCommentary, ({ one }) => ({
  delivery: one(deliveries, {
    fields: [aiCommentary.deliveryId],
    references: [deliveries.id],
  }),
  match: one(matches, {
    fields: [aiCommentary.matchId],
    references: [matches.id],
  }),
}));

export const aiJobsRelations = relations(aiJobs, ({ one }) => ({
  match: one(matches, {
    fields: [aiJobs.matchId],
    references: [matches.id],
  }),
  user: one(users, {
    fields: [aiJobs.userId],
    references: [users.id],
  }),
}));
