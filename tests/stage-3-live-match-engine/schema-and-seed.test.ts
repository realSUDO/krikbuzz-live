import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEMO_INNINGS,
  DEMO_MATCH,
  DEMO_MATCH_ID,
  DEMO_PLAYERS,
} from '../../apps/api/src/db/seed.js';

const ROOT = resolve(import.meta.dirname, '../..');

describe('Stage 3 — Drizzle schema split, constraints & demo seed', () => {
  it('splits Drizzle schema into dedicated Stage 3 files under src/db/schema/', () => {
    const expectedFiles = [
      'apps/api/src/db/schema/matches.ts',
      'apps/api/src/db/schema/innings.ts',
      'apps/api/src/db/schema/players.ts',
      'apps/api/src/db/schema/deliveries.ts',
      'apps/api/src/db/schema/simulation-control.ts',
      'apps/api/src/db/schema/relations.ts',
      'apps/api/src/db/schema/index.ts',
    ];

    for (const rel of expectedFiles) {
      expect(existsSync(resolve(ROOT, rel)), `Missing ${rel}`).toBe(true);
    }

    // Old monolithic file must be removed
    expect(existsSync(resolve(ROOT, 'apps/api/src/db/schema.ts'))).toBe(false);
  });

  it('generates Stage 3 SQL migration with players, FKs, and CHECK constraints', () => {
    const drizzleDir = resolve(ROOT, 'apps/api/drizzle');
    const sqlFiles = readdirSync(drizzleDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    expect(sqlFiles.length).toBeGreaterThanOrEqual(2);
    const stage3Sql = sqlFiles
      .map((f) => readFileSync(resolve(drizzleDir, f), 'utf8'))
      .join('\n');

    expect(stage3Sql).toMatch(/CREATE TABLE "players"/);
    expect(stage3Sql).toMatch(/ADD COLUMN "striker_id" text NOT NULL/);
    expect(stage3Sql).toMatch(/ADD COLUMN "non_striker_id" text NOT NULL/);
    expect(stage3Sql).toMatch(/ADD COLUMN "bowler_id" text NOT NULL/);
    expect(stage3Sql).toMatch(/ADD COLUMN "dismissed_player_id" text/);
    expect(stage3Sql).toMatch(/chk_deliveries_total_runs/);
    expect(stage3Sql).toMatch(/chk_deliveries_ball_in_over/);
    expect(stage3Sql).toMatch(/chk_simulation_controls_mode/);
  });

  it('defines a valid idempotent demo match seed with 22 unique players', () => {
    expect(DEMO_MATCH.id).toBe(DEMO_MATCH_ID);
    expect(DEMO_INNINGS).toHaveLength(2);
    expect(DEMO_INNINGS[0]!.battingTeamCode).toBe('IND');
    expect(DEMO_INNINGS[1]!.battingTeamCode).toBe('AUS');

    expect(DEMO_PLAYERS).toHaveLength(22);
    expect(new Set(DEMO_PLAYERS.map((p) => p.id)).size).toBe(22);

    const indOrders = DEMO_PLAYERS.filter((p) => p.teamCode === 'IND').map(
      (p) => p.battingOrder,
    );
    const ausOrders = DEMO_PLAYERS.filter((p) => p.teamCode === 'AUS').map(
      (p) => p.battingOrder,
    );
    expect(indOrders).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(ausOrders).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
});
