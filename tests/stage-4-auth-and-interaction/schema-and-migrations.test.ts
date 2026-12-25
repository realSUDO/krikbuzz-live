import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');

describe('Stage 4 — Auth, predictions & chat Drizzle schemas and migrations', () => {
  it('defines dedicated auth, predictions, and chat schema modules', () => {
    for (const rel of [
      'apps/api/src/db/schema/auth.ts',
      'apps/api/src/db/schema/predictions.ts',
      'apps/api/src/db/schema/chat.ts',
    ]) {
      expect(existsSync(resolve(ROOT, rel)), `Missing ${rel}`).toBe(true);
    }
  });

  it('generates SQL migration with Better Auth tables, unique prediction index, and chat checks', () => {
    const drizzleDir = resolve(ROOT, 'apps/api/drizzle');
    const sqlFiles = readdirSync(drizzleDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    expect(sqlFiles.length).toBeGreaterThanOrEqual(3);
    const allSql = sqlFiles
      .map((f) => readFileSync(resolve(drizzleDir, f), 'utf8'))
      .join('\n');

    expect(allSql).toMatch(/CREATE TABLE "users"/);
    expect(allSql).toMatch(/CREATE TABLE "sessions"/);
    expect(allSql).toMatch(/CREATE TABLE "accounts"/);
    expect(allSql).toMatch(/CREATE TABLE "verifications"/);
    expect(allSql).toMatch(/CREATE TABLE "predictions"/);
    expect(allSql).toMatch(/CREATE TABLE "chat_messages"/);
    expect(allSql).toMatch(/chk_users_role/);
    expect(allSql).toMatch(/idx_predictions_match_innings_over_user/);
    expect(allSql).toMatch(/chk_predictions_bucket/);
    expect(allSql).toMatch(/chk_predictions_points/);
    expect(allSql).toMatch(/chk_chat_text_max_len/);
  });
});
