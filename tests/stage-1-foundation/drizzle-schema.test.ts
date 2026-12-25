import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');

describe('Stage 1 — Drizzle schema & migration baseline', () => {
  it('defines core Stage 1 tables and unique delivery sequence constraint', () => {
    const schema = readFileSync(resolve(ROOT, 'apps/api/src/db/schema.ts'), 'utf8');

    expect(schema).toMatch(/pgTable\(\s*'matches'/);
    expect(schema).toMatch(/pgTable\(\s*'innings'/);
    expect(schema).toMatch(/pgTable\(\s*'deliveries'/);
    expect(schema).toMatch(/pgTable\(\s*'simulation_controls'/);
    expect(schema).toMatch(/uniqueIndex\('idx_deliveries_match_seq'\)/);
    expect(schema).toMatch(/uniqueIndex\('idx_innings_match_number'\)/);
  });

  it('has Drizzle config, db client health helper, and generated SQL migration', () => {
    expect(existsSync(resolve(ROOT, 'apps/api/drizzle.config.ts'))).toBe(true);

    const dbClient = readFileSync(resolve(ROOT, 'apps/api/src/db/index.ts'), 'utf8');
    expect(dbClient).toMatch(/checkDatabaseConnection/);
    expect(dbClient).toMatch(/SELECT 1/);

    const drizzleDir = resolve(ROOT, 'apps/api/drizzle');
    const sqlFiles = readdirSync(drizzleDir).filter((f) => f.endsWith('.sql'));
    expect(sqlFiles.length).toBeGreaterThanOrEqual(1);

    const sql = readFileSync(resolve(drizzleDir, sqlFiles[0]!), 'utf8');
    expect(sql).toMatch(/CREATE TABLE "matches"/);
    expect(sql).toMatch(/CREATE TABLE "innings"/);
    expect(sql).toMatch(/CREATE TABLE "deliveries"/);
    expect(sql).toMatch(/CREATE TABLE "simulation_controls"/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX "idx_deliveries_match_seq"/);
  });
});
