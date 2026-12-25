import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');

function readAllSchemaFiles(): string {
  const schemaDir = resolve(ROOT, 'apps/api/src/db/schema');
  const files = readdirSync(schemaDir).filter((f) => f.endsWith('.ts'));
  return files
    .map((f) => readFileSync(resolve(schemaDir, f), 'utf8'))
    .join('\n');
}

describe('Stage 1 — Drizzle schema & migration baseline', () => {
  it('defines core tables and unique delivery sequence constraint', () => {
    const schema = readAllSchemaFiles();

    expect(schema).toMatch(/pgTable\(\s*'matches'/);
    expect(schema).toMatch(/pgTable\(\s*'innings'/);
    expect(schema).toMatch(/pgTable\(\s*'players'/);
    expect(schema).toMatch(/pgTable\(\s*'deliveries'/);
    expect(schema).toMatch(/pgTable\(\s*'simulation_controls'/);
    expect(schema).toMatch(/uniqueIndex\('idx_deliveries_match_seq'\)/);
    expect(schema).toMatch(/uniqueIndex\('idx_innings_match_number'\)/);
  });

  it('has Drizzle config, db client health helper, and generated SQL migrations', () => {
    expect(existsSync(resolve(ROOT, 'apps/api/drizzle.config.ts'))).toBe(true);

    const dbClient = readFileSync(resolve(ROOT, 'apps/api/src/db/index.ts'), 'utf8');
    expect(dbClient).toMatch(/checkDatabaseConnection/);
    expect(dbClient).toMatch(/SELECT 1/);

    const drizzleDir = resolve(ROOT, 'apps/api/drizzle');
    const sqlFiles = readdirSync(drizzleDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    expect(sqlFiles.length).toBeGreaterThanOrEqual(1);

    const allSql = sqlFiles
      .map((f) => readFileSync(resolve(drizzleDir, f), 'utf8'))
      .join('\n');
    expect(allSql).toMatch(/CREATE TABLE "matches"/);
    expect(allSql).toMatch(/CREATE TABLE "innings"/);
    expect(allSql).toMatch(/CREATE TABLE "players"/);
    expect(allSql).toMatch(/CREATE TABLE "deliveries"/);
    expect(allSql).toMatch(/CREATE TABLE "simulation_controls"/);
    expect(allSql).toMatch(/CREATE UNIQUE INDEX "idx_deliveries_match_seq"/);
  });
});
