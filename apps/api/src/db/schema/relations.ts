import { relations } from 'drizzle-orm';
import { deliveries } from './deliveries.js';
import { innings } from './innings.js';
import { matches } from './matches.js';
import { players } from './players.js';
import { simulationControls } from './simulation-control.js';

export const matchesRelations = relations(matches, ({ many, one }) => ({
  innings: many(innings),
  players: many(players),
  deliveries: many(deliveries),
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
