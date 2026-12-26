import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

function loadRootEnvIfNeeded() {
  if (process.env.TEST_DATABASE_URL || process.env.DATABASE_URL) return;
  const envPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../.env',
  );
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}
loadRootEnvIfNeeded();
import * as schema from '../../apps/api/src/db/schema/index.js';
import {
  buildMatchRowsForFixture,
  MATCH_FIXTURE_POOL,
} from '../../apps/api/src/db/fixtures.js';
import {
  DEMO_INNINGS,
  DEMO_MATCH,
  DEMO_MATCH_ID,
  DEMO_PLAYERS,
} from '../../apps/api/src/db/seed.js';
import {
  PostgresInteractionRepository,
  PredictionDuplicateError,
} from '../../apps/api/src/services/interaction-repository.js';
import { PostgresMatchRepository } from '../../apps/api/src/services/match-repository.js';

const RUN_PG = process.env.RUN_PG_HARDENING_TESTS === '1';
const BASE_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? '';

function deriveAdminAndTestUrls(rawUrl: string) {
  const base = new URL(rawUrl);
  const suffix = `${process.pid}_${Date.now()}`;
  const testDbName = `krikbuzz_s7_test_${suffix}`;
  const restoreDbName = `krikbuzz_s7_restore_${suffix}`;

  const adminUrl = new URL(base.toString());
  adminUrl.pathname = '/postgres';

  const testUrl = new URL(base.toString());
  testUrl.pathname = `/${testDbName}`;

  const restoreUrl = new URL(base.toString());
  restoreUrl.pathname = `/${restoreDbName}`;

  return {
    user: decodeURIComponent(base.username),
    testDbName,
    restoreDbName,
    adminUrl: adminUrl.toString(),
    testUrl: testUrl.toString(),
    restoreUrl: restoreUrl.toString(),
  };
}

function getMigrationsFolder(): string {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(dir, '../../apps/api/drizzle');
}

async function seedDisposableDb(db: ReturnType<typeof drizzle<typeof schema>>) {
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.matches)
      .values(DEMO_MATCH)
      .onConflictDoNothing({ target: schema.matches.id });
    await tx
      .insert(schema.innings)
      .values(DEMO_INNINGS)
      .onConflictDoNothing({ target: schema.innings.id });
    await tx
      .insert(schema.players)
      .values(DEMO_PLAYERS)
      .onConflictDoNothing({ target: schema.players.id });
    await tx
      .insert(schema.simulationControls)
      .values({
        matchId: DEMO_MATCH_ID,
        mode: 'MANUAL',
        isRunning: false,
        intervalMs: 2999,
      })
      .onConflictDoNothing({ target: schema.simulationControls.matchId });

    for (const q of [
      { id: 'queue-1', fixture: MATCH_FIXTURE_POOL[1]! },
      { id: 'queue-2', fixture: MATCH_FIXTURE_POOL[2]! },
    ]) {
      const rows = buildMatchRowsForFixture(q.id, q.fixture);
      await tx
        .insert(schema.matches)
        .values(rows.match)
        .onConflictDoNothing({ target: schema.matches.id });
      await tx
        .insert(schema.innings)
        .values(rows.innings)
        .onConflictDoNothing({ target: schema.innings.id });
      await tx
        .insert(schema.players)
        .values(rows.players)
        .onConflictDoNothing({ target: schema.players.id });
    }
  });
}

describe.runIf(RUN_PG && Boolean(BASE_DATABASE_URL))(
  'Stage 7 (S7-C) — Real PostgreSQL Migrations, Concurrency, Queue Retention & Backup/Restore',
  () => {
    const urls = deriveAdminAndTestUrls(
      BASE_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/postgres',
    );
    let adminPool: Pool;
    let testPool: Pool;
    let restorePool: Pool;
    let testDb: ReturnType<typeof drizzle<typeof schema>>;
    let matchRepo: PostgresMatchRepository;
    let interactionRepo: PostgresInteractionRepository;

    beforeAll(async () => {
      adminPool = new Pool({ connectionString: urls.adminUrl, max: 2 });
      await adminPool.query(`CREATE DATABASE "${urls.testDbName}"`);
      await adminPool.query(`CREATE DATABASE "${urls.restoreDbName}"`);

      testPool = new Pool({ connectionString: urls.testUrl, max: 15 });
      restorePool = new Pool({ connectionString: urls.restoreUrl, max: 4 });
      testDb = drizzle(testPool, { schema });
      matchRepo = new PostgresMatchRepository(testDb);
      interactionRepo = new PostgresInteractionRepository(testDb);
    }, 30_000);

    afterAll(async () => {
      await testPool?.end();
      await restorePool?.end();
      if (adminPool) {
        await adminPool.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ($1, $2) AND pid <> pg_backend_pid()`,
          [urls.testDbName, urls.restoreDbName],
        );
        await adminPool.query(`DROP DATABASE IF EXISTS "${urls.testDbName}"`);
        await adminPool.query(`DROP DATABASE IF EXISTS "${urls.restoreDbName}"`);
        await adminPool.end();
      }
    }, 30_000);

    it('applies Drizzle migrations 0000-0005 cleanly on an empty database', async () => {
      await migrate(testDb, { migrationsFolder: getMigrationsFolder() });

      const result = await testPool.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
      );
      const tableNames = result.rows.map((r) => r.tablename);
      for (const expected of [
        'accounts',
        'ai_commentary',
        'ai_jobs',
        'chat_messages',
        'deliveries',
        'innings',
        'matches',
        'players',
        'predictions',
        'sessions',
        'simulation_controls',
        'users',
        'verifications',
      ]) {
        expect(tableNames).toContain(expected);
      }
    }, 30_000);

    it('seeds demo, queue-1, and queue-2 idempotently when run twice', async () => {
      await seedDisposableDb(testDb);
      await seedDisposableDb(testDb);

      const matchRows = await testDb.select().from(schema.matches);
      expect(matchRows.map((m) => m.id).sort()).toEqual([
        'demo',
        'queue-1',
        'queue-2',
      ]);

      const playerRows = await testDb.select().from(schema.players);
      expect(playerRows).toHaveLength(66); // 22 players x 3 matches

      const inningsRows = await testDb.select().from(schema.innings);
      expect(inningsRows).toHaveLength(6); // 2 innings x 3 matches

      const ctrlRows = await testDb.select().from(schema.simulationControls);
      expect(ctrlRows).toHaveLength(1);
      expect(ctrlRows[0]?.matchId).toBe('demo');
      expect(ctrlRows[0]?.intervalMs).toBe(2999);
    });

    it('rolls back partial writes atomically when a transaction throws', async () => {
      const beforeMatch = await testDb
        .select()
        .from(schema.matches)
        .where(eq(schema.matches.id, 'demo'));
      expect(beforeMatch[0]?.lastSeq).toBe(0);

      await expect(
        testDb.transaction(async (tx) => {
          await tx
            .update(schema.matches)
            .set({ lastSeq: 99, status: 'live' })
            .where(eq(schema.matches.id, 'demo'));
          throw new Error('Forced mid-transaction failure');
        }),
      ).rejects.toThrow('Forced mid-transaction failure');

      const afterMatch = await testDb
        .select()
        .from(schema.matches)
        .where(eq(schema.matches.id, 'demo'));
      expect(afterMatch[0]?.lastSeq).toBe(0);
      expect(afterMatch[0]?.status).toBe('scheduled');
    });

    it('enforces single active simulator under 5 concurrent acquireLease calls and supports stale reclaim', async () => {
      const owners = ['sim-a', 'sim-b', 'sim-c', 'sim-d', 'sim-e'];
      const results = await Promise.all(
        owners.map((owner) => matchRepo.acquireLease('demo', owner, 10_000)),
      );
      const winners = results.filter((r) => r !== null);
      expect(winners).toHaveLength(1);
      const winnerOwner = winners[0]!.leaseOwner!;

      // Expire lease artificially and verify another instance reclaims cleanly
      await testDb
        .update(schema.simulationControls)
        .set({ leaseExpiresAt: new Date(Date.now() - 5_000) })
        .where(eq(schema.simulationControls.matchId, 'demo'));

      const reclaimed = await matchRepo.acquireLease('demo', 'sim-recovery', 10_000);
      expect(reclaimed).not.toBeNull();
      expect(reclaimed?.leaseOwner).toBe('sim-recovery');
      expect(reclaimed?.leaseOwner).not.toBe(winnerOwner);

      await matchRepo.releaseLease('demo', 'sim-recovery');
    });

    it('enforces unique (match_id, seq) deliveries and allows only 1 winner in a 10-way concurrent prediction race', async () => {
      const singleOutcome = {
        batterRuns: 1,
        extraType: 'none' as const,
        extraRuns: 0,
        isWicket: false,
        wicketType: null,
        dismissedRole: null,
      };
      // Without holding the active lease, commitNextDelivery must refuse and return null
      expect(await matchRepo.commitNextDelivery('demo', 'wrong-owner', singleOutcome)).toBeNull();

      // Acquire lease and commit 1 real delivery
      const lease = await matchRepo.acquireLease('demo', 's7-owner', 10_000);
      expect(lease?.leaseOwner).toBe('s7-owner');
      const committed = await matchRepo.commitNextDelivery('demo', 's7-owner', singleOutcome);
      expect(committed?.ball.seq).toBe(1);
      await matchRepo.releaseLease('demo', 's7-owner');

      const [firstDel] = await testDb
        .select()
        .from(schema.deliveries)
        .where(eq(schema.deliveries.matchId, 'demo'))
        .limit(1);
      expect(firstDel).toBeDefined();

      // Duplicate (match_id, seq) MUST fail with PostgreSQL unique_violation (23505)
      let dupErrCode: string | undefined;
      try {
        await testDb.insert(schema.deliveries).values({
          ...firstDel!,
          id: `dup-${randomUUID()}`,
        });
      } catch (err) {
        const e = err as { code?: string; cause?: { code?: string } };
        dupErrCode = e.code ?? e.cause?.code;
      }
      expect(dupErrCode).toBe('23505');

      // Seed one real user and fire 10 simultaneous predictions for (demo, inn 1, over 2)
      const userId = `usr_race_${randomUUID()}`;
      await testDb.insert(schema.users).values({
        id: userId,
        name: 'Race Tester',
        email: `${userId}@example.com`,
        role: 'fan',
      });

      const settled = await Promise.allSettled(
        Array.from({ length: 10 }, () =>
          interactionRepo.submitPrediction('demo', userId, {
            innings: 1,
            over: 2,
            bucket: '6-10',
          }),
        ),
      );

      const fulfilled = settled.filter((s) => s.status === 'fulfilled');
      const rejected = settled.filter((s) => s.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(9);
      for (const r of rejected) {
        expect(r.reason).toBeInstanceOf(PredictionDuplicateError);
      }

      const predRows = await testDb
        .select()
        .from(schema.predictions)
        .where(eq(schema.predictions.userId, userId));
      expect(predRows).toHaveLength(1);
    });

    it('archives completed matches via rotateMatchQueue, enforces retention (2 chat/comm, 5 hist), and preserves ai_jobs', async () => {
      // Seed an ai_jobs telemetry record that MUST survive rotation & pruning
      await testDb.insert(schema.aiJobs).values({
        id: `job_keep_${randomUUID()}`,
        matchId: 'demo',
        kind: 'commentary_batch',
        status: 'completed',
        payload: { source: 'stage7-retention-test' },
        model: 'test-model',
        inputTokens: 120,
        outputTokens: 30,
        estimatedCostUsd: '0.000100',
      });

      const [chatUser] = await testDb.select().from(schema.users).limit(1);

      // Run 6 full rotations so oldest hist-* exceeds the 5-match limit (exercises ON DELETE RESTRICT)
      for (let i = 0; i < 6; i += 1) {
        const current = await testDb
          .select({ lastSeq: schema.matches.lastSeq })
          .from(schema.matches)
          .where(eq(schema.matches.id, 'demo'));
        if ((current[0]?.lastSeq ?? 0) === 0) {
          await matchRepo.acquireLease('demo', 's7-rotator', 10_000);
          await matchRepo.commitNextDelivery('demo', 's7-rotator', {
            batterRuns: 4,
            extraType: 'none',
            extraRuns: 0,
            isWicket: false,
            wicketType: null,
            dismissedRole: null,
          });
          await matchRepo.releaseLease('demo', 's7-rotator');
        }
        const [del] = await testDb
          .select()
          .from(schema.deliveries)
          .where(eq(schema.deliveries.matchId, 'demo'))
          .limit(1);

        if (del) {
          await testDb
            .insert(schema.aiCommentary)
            .values({
              id: `comm_${i}_${randomUUID()}`,
              deliveryId: del.id,
              matchId: 'demo',
              seq: del.seq,
              line: `Commentary ${i}`,
              model: 'test-model',
            })
            .onConflictDoNothing();
        }
        if (chatUser) {
          await testDb.insert(schema.chatMessages).values({
            id: `chat_${i}_${randomUUID()}`,
            matchId: 'demo',
            userId: chatUser.id,
            displayName: chatUser.name,
            text: `Msg ${i}`,
          });
        }

        // Small gap so hist-<timestamp> IDs are strictly unique
        await new Promise((r) => setTimeout(r, 15));
        await matchRepo.rotateMatchQueue('demo');
      }

      const histMatches = await testDb.execute<{ id: string }>(
        sql`SELECT id FROM matches WHERE id LIKE 'hist-%' ORDER BY id DESC`,
      );
      expect(histMatches.rows).toHaveLength(5);

      const commCounts = await testDb.execute<{ match_id: string }>(
        sql`SELECT DISTINCT match_id FROM ai_commentary WHERE match_id LIKE 'hist-%'`,
      );
      expect(commCounts.rows.length).toBeLessThanOrEqual(2);

      const chatCounts = await testDb.execute<{ match_id: string }>(
        sql`SELECT DISTINCT match_id FROM chat_messages WHERE match_id LIKE 'hist-%'`,
      );
      expect(chatCounts.rows.length).toBeLessThanOrEqual(2);

      // ai_jobs MUST remain untouched
      const jobs = await testDb.select().from(schema.aiJobs);
      expect(jobs).toHaveLength(1);
    }, 30_000);

    it('round-trips pg_dump backup and psql restore with exact row counts', async () => {
      const container = process.env.PG_CONTAINER_NAME ?? 'krikbuzz-postgres';
      const t0 = performance.now();
      const dump = execFileSync(
        'docker',
        ['exec', container, 'pg_dump', '-U', urls.user, '-d', urls.testDbName],
        { maxBuffer: 25 * 1024 * 1024 },
      );

      execFileSync(
        'docker',
        [
          'exec',
          '-i',
          container,
          'psql',
          '-v',
          'ON_ERROR_STOP=1',
          '-U',
          urls.user,
          '-d',
          urls.restoreDbName,
        ],
        { input: dump, stdio: ['pipe', 'ignore', 'pipe'] },
      );
      const elapsedMs = performance.now() - t0;

      const tables = [
        'matches',
        'innings',
        'players',
        'deliveries',
        'users',
        'predictions',
        'chat_messages',
        'ai_commentary',
        'ai_jobs',
        'simulation_controls',
      ];
      for (const tbl of tables) {
        const src = await testPool.query<{ c: string }>(
          `SELECT count(*)::text AS c FROM "${tbl}"`,
        );
        const dst = await restorePool.query<{ c: string }>(
          `SELECT count(*)::text AS c FROM "${tbl}"`,
        );
        expect(dst.rows[0]?.c, `Row count mismatch for table ${tbl}`).toBe(
          src.rows[0]?.c,
        );
      }
      console.info(
        `[S7-C] pg_dump+restore verified (${dump.length} bytes) in ${elapsedMs.toFixed(0)}ms`,
      );
    }, 60_000);
  },
);
