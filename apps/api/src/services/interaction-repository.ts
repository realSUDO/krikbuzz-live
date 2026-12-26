import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  normalizeAvatarCode,
  type ChatMessage,
  type LeaderboardEntry,
  type PredictionBucket,
  type PredictionInput,
  type PredictionRecord,
} from '@krikbuzz/shared';
import type { db as drizzleDb } from '../db/index.js';
import {
  chatMessages,
  deliveries,
  innings,
  matches,
  predictions,
  users,
} from '../db/schema/index.js';
import {
  getPredictionBucketForRuns,
  scorePredictionBucket,
} from '../domain/predictions.js';

export class PredictionLockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PredictionLockedError';
  }
}

export class PredictionDuplicateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PredictionDuplicateError';
  }
}

export class PredictionNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PredictionNotFoundError';
  }
}

export class PredictionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PredictionValidationError';
  }
}

export interface InteractionRepository {
  submitPrediction(
    matchId: string,
    userId: string,
    input: PredictionInput,
  ): Promise<PredictionRecord>;
  getUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]>;
  settleOverPredictions(
    matchId: string,
    inningsNumber: number,
    overNumber: number,
    actualRuns: number,
  ): Promise<number>;
  getLeaderboard(matchId: string): Promise<LeaderboardEntry[] | null>;
  saveChatMessage(
    matchId: string,
    userId: string,
    displayName: string,
    text: string,
  ): Promise<ChatMessage | null>;
  getChatHistory(matchId: string, limit: number): Promise<ChatMessage[] | null>;
}

function toPredictionRecord(
  row: typeof predictions.$inferSelect,
): PredictionRecord {
  return {
    id: row.id,
    matchId: row.matchId,
    innings: row.innings,
    over: row.over,
    bucket: row.bucket as PredictionBucket,
    actualRuns: row.actualRuns,
    actualBucket: (row.actualBucket ?? null) as PredictionBucket | null,
    pointsAwarded: row.pointsAwarded,
    settledAt: row.settledAt ? row.settledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === '23505';
}

type DbClient = NonNullable<typeof drizzleDb>;

export class PostgresInteractionRepository implements InteractionRepository {
  constructor(private readonly db: DbClient) {}

  async submitPrediction(
    matchId: string,
    userId: string,
    input: PredictionInput,
  ): Promise<PredictionRecord> {
    try {
      return await this.db.transaction(async (tx) => {
        const [matchRow] = await tx
          .select()
          .from(matches)
          .where(eq(matches.id, matchId))
          .for('share')
          .limit(1);

        if (!matchRow) {
          throw new PredictionNotFoundError(`Match '${matchId}' not found.`);
        }
        if (matchRow.status === 'completed') {
          throw new PredictionLockedError('Match is already completed.');
        }
        if (input.over < 1 || input.over > matchRow.maxOvers) {
          throw new PredictionValidationError(
            `Over must be between 1 and ${matchRow.maxOvers}.`,
          );
        }
        if (input.innings < matchRow.currentInnings) {
          throw new PredictionLockedError(
            `Innings ${input.innings} is already completed.`,
          );
        }

        const [innRow] = await tx
          .select({ status: innings.status })
          .from(innings)
          .where(
            and(
              eq(innings.matchId, matchId),
              eq(innings.number, input.innings),
            ),
          )
          .limit(1);

        if (innRow?.status === 'completed') {
          throw new PredictionLockedError(
            `Innings ${input.innings} is already completed.`,
          );
        }

        // Locking invariant: once ANY delivery (even a wide/no-ball) exists for
        // (matchId, innings, over), predictions for that over are permanently locked.
        const existingBall = await tx
          .select({ id: deliveries.id })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.matchId, matchId),
              eq(deliveries.inningsNumber, input.innings),
              eq(deliveries.overNumber, input.over),
            ),
          )
          .limit(1);

        if (existingBall.length > 0) {
          throw new PredictionLockedError(
            `Over ${input.over} in innings ${input.innings} has already started.`,
          );
        }

        const [inserted] = await tx
          .insert(predictions)
          .values({
            id: `pred_${randomUUID()}`,
            matchId,
            userId,
            innings: input.innings,
            over: input.over,
            bucket: input.bucket,
          })
          .returning();

        if (!inserted) {
          throw new Error('Failed to save prediction.');
        }

        return toPredictionRecord(inserted);
      });
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new PredictionDuplicateError(
          `You have already predicted over ${input.over} of innings ${input.innings}.`,
        );
      }
      throw err;
    }
  }

  async getUserPredictions(
    matchId: string,
    userId: string,
  ): Promise<PredictionRecord[]> {
    const rows = await this.db
      .select()
      .from(predictions)
      .where(
        and(eq(predictions.matchId, matchId), eq(predictions.userId, userId)),
      )
      .orderBy(asc(predictions.innings), asc(predictions.over));

    return rows.map(toPredictionRecord);
  }

  async settleOverPredictions(
    matchId: string,
    inningsNumber: number,
    overNumber: number,
    actualRuns: number,
  ): Promise<number> {
    const actualBucket = getPredictionBucketForRuns(actualRuns);
    const now = new Date();

    const pending = await this.db
      .select()
      .from(predictions)
      .where(
        and(
          eq(predictions.matchId, matchId),
          eq(predictions.innings, inningsNumber),
          eq(predictions.over, overNumber),
          isNull(predictions.settledAt),
        ),
      );

    if (pending.length === 0) return 0;

    let settledCount = 0;
    await this.db.transaction(async (tx) => {
      for (const row of pending) {
        const { points } = scorePredictionBucket(
          row.bucket as PredictionBucket,
          actualBucket,
        );
        const updated = await tx
          .update(predictions)
          .set({
            actualRuns,
            actualBucket,
            pointsAwarded: points,
            settledAt: now,
          })
          .where(and(eq(predictions.id, row.id), isNull(predictions.settledAt)))
          .returning({ id: predictions.id });
        if (updated.length > 0) settledCount += 1;
      }
    });

    return settledCount;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[] | null> {
    const [matchRow] = await this.db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!matchRow) return null;

    // Never select or expose user email addresses on leaderboard responses.
    const rows = await this.db
      .select({
        userId: users.id,
        name: users.name,
        image: users.image,
        points: sql<number>`coalesce(sum(${predictions.pointsAwarded}), 0)::int`,
        exactHits: sql<number>`coalesce(sum(case when ${predictions.pointsAwarded} = 10 then 1 else 0 end), 0)::int`,
        predictionsCount: sql<number>`count(${predictions.id})::int`,
        earliestScoredAt: sql<Date>`min(${predictions.settledAt})`,
      })
      .from(predictions)
      .innerJoin(users, eq(predictions.userId, users.id))
      .where(
        and(
          eq(predictions.matchId, matchId),
          sql`${predictions.settledAt} IS NOT NULL`,
        ),
      )
      .groupBy(users.id, users.name, users.image)
      .orderBy(
        desc(sql`coalesce(sum(${predictions.pointsAwarded}), 0)`),
        desc(
          sql`coalesce(sum(case when ${predictions.pointsAwarded} = 10 then 1 else 0 end), 0)`,
        ),
        asc(sql`min(${predictions.settledAt})`),
        asc(users.id),
      );

    return rows.map((row, idx) => ({
      rank: idx + 1,
      userId: row.userId,
      name: row.name,
      image: normalizeAvatarCode(row.image ?? null) ?? null,
      points: Number(row.points),
      exactHits: Number(row.exactHits),
      predictionsCount: Number(row.predictionsCount),
    }));
  }

  async saveChatMessage(
    matchId: string,
    userId: string,
    displayName: string,
    text: string,
  ): Promise<ChatMessage | null> {
    const [matchRow] = await this.db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!matchRow) return null;

    const [inserted] = await this.db
      .insert(chatMessages)
      .values({
        id: `msg_${randomUUID()}`,
        matchId,
        userId,
        displayName,
        text,
      })
      .returning();

    if (!inserted) return null;
    return {
      id: inserted.id,
      matchId: inserted.matchId,
      userId: inserted.userId,
      displayName: inserted.displayName,
      text: inserted.text,
      createdAt: inserted.createdAt.toISOString(),
    };
  }

  async getChatHistory(
    matchId: string,
    limit: number,
  ): Promise<ChatMessage[] | null> {
    const [matchRow] = await this.db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!matchRow) return null;

    const safeLimit = Math.min(200, Math.max(1, limit));
    const rows = await this.db
      .select({
        id: chatMessages.id,
        matchId: chatMessages.matchId,
        userId: chatMessages.userId,
        displayName: chatMessages.displayName,
        text: chatMessages.text,
        createdAt: chatMessages.createdAt,
        image: users.image,
      })
      .from(chatMessages)
      .leftJoin(users, eq(chatMessages.userId, users.id))
      .where(eq(chatMessages.matchId, matchId))
      .orderBy(desc(chatMessages.createdAt))
      .limit(safeLimit);

    return rows.reverse().map((row) => ({
      id: row.id,
      matchId: row.matchId,
      userId: row.userId,
      displayName: row.displayName,
      image: normalizeAvatarCode(row.image ?? null) ?? null,
      text: row.text,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
