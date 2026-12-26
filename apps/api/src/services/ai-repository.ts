import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, like, not, notInArray, sql } from 'drizzle-orm';
import type {
  AdminMatchStatusResponse,
  AiJobKind,
  ExtraType,
  PlayerRecord,
  PlayerRole,
  WicketType,
} from '@krikbuzz/shared';
import type { BoundedMatchContext } from '../ai/agents/ask-match-agent.js';
import type { QueuedCommentaryDelivery } from '../ai/commentary-worker.js';
import type { db as drizzleDb } from '../db/index.js';
import {
  aiCommentary,
  aiJobs,
  deliveries,
  innings,
  matches,
  players,
} from '../db/schema/index.js';
import {
  buildScoreSnapshot,
  deriveActiveCrease,
  formatDismissal,
  formatOvers,
  type PersistedDeliveryLike,
} from '../domain/cricket.js';

export type SaveCommentaryItem = {
  deliveryId: string;
  seq: number;
  line: string;
};

export type CreateAiJobInput = {
  matchId: string;
  userId?: string | null;
  kind: AiJobKind;
  payload: Record<string, unknown>;
  model?: string | null;
};

export type CompleteAiJobInput = {
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  attempts: number;
  latencyMs: number;
  payload?: Record<string, unknown>;
};

export type FailAiJobInput = {
  errorMessage: string;
  attempts: number;
  latencyMs?: number;
  model?: string | null;
  payload?: Record<string, unknown>;
};

export interface AiRepository {
  getCommentaryForDeliveries(deliveryIds: string[]): Promise<Map<string, string>>;
  getPendingCommentaryDeliveries?(
    limit?: number,
    excludeDeliveryIds?: string[],
  ): Promise<QueuedCommentaryDelivery[]>;
  saveCommentaryBatch(
    matchId: string,
    model: string,
    items: SaveCommentaryItem[],
  ): Promise<SaveCommentaryItem[]>;
  createJob(input: CreateAiJobInput): Promise<string>;
  markJobRunning(jobId: string, attempts?: number): Promise<void>;
  completeJob(jobId: string, metrics: CompleteAiJobInput): Promise<void>;
  failJob(jobId: string, error: FailAiJobInput): Promise<void>;
  getBoundedMatchContext(matchId: string): Promise<BoundedMatchContext | null>;
  getMatchAiTelemetry(matchId: string): Promise<AdminMatchStatusResponse['ai']>;
}

const ALL_KINDS: AiJobKind[] = [
  'commentary_batch',
  'ask',
  'moderation',
  'innings_summary',
];

function emptyByKind(): Record<
  AiJobKind,
  { queued: number; completed: number; failed: number }
> {
  return {
    commentary_batch: { queued: 0, completed: 0, failed: 0 },
    ask: { queued: 0, completed: 0, failed: 0 },
    moderation: { queued: 0, completed: 0, failed: 0 },
    innings_summary: { queued: 0, completed: 0, failed: 0 },
  };
}

function toPlayerRecord(row: typeof players.$inferSelect): PlayerRecord {
  return {
    id: row.id,
    matchId: row.matchId,
    teamCode: row.teamCode,
    name: row.name,
    role: row.role as PlayerRole,
    battingOrder: row.battingOrder,
  };
}

function toPersistedDelivery(
  row: typeof deliveries.$inferSelect,
): PersistedDeliveryLike {
  return {
    ...row,
    extraType: row.extraType as ExtraType,
    wicketType: (row.wicketType ?? null) as WicketType | null,
  };
}

function sanitizeErrorMessage(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 400);
}

type DbClient = NonNullable<typeof drizzleDb>;

export class PostgresAiRepository implements AiRepository {
  constructor(private readonly db: DbClient) {}

  async getCommentaryForDeliveries(
    deliveryIds: string[],
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (deliveryIds.length === 0) return map;

    const rows = await this.db
      .select({
        deliveryId: aiCommentary.deliveryId,
        line: aiCommentary.line,
      })
      .from(aiCommentary)
      .where(inArray(aiCommentary.deliveryId, deliveryIds));

    for (const row of rows) {
      map.set(row.deliveryId, row.line);
    }
    return map;
  }

  async getPendingCommentaryDeliveries(
    limit = 30,
    excludeDeliveryIds: string[] = [],
  ): Promise<QueuedCommentaryDelivery[]> {
    const boundedLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
    const conditions = [
      isNull(aiCommentary.id),
      not(like(deliveries.matchId, 'hist-%')),
    ];
    if (excludeDeliveryIds.length > 0) {
      conditions.push(notInArray(deliveries.id, excludeDeliveryIds.slice(0, 500)));
    }
    const rows = await this.db
      .select({
        delivery: deliveries,
        battingTeamCode: innings.battingTeamCode,
      })
      .from(deliveries)
      .innerJoin(innings, eq(deliveries.inningsId, innings.id))
      .leftJoin(aiCommentary, eq(aiCommentary.deliveryId, deliveries.id))
      .where(and(...conditions))
      .orderBy(
        sql`case when ${deliveries.matchId} = 'demo' then 0 else 1 end`,
        asc(deliveries.seq),
      )
      .limit(boundedLimit);

    if (rows.length === 0) return [];

    const playerIds = new Set<string>();
    for (const { delivery } of rows) {
      playerIds.add(delivery.strikerId);
      playerIds.add(delivery.nonStrikerId);
      playerIds.add(delivery.bowlerId);
      if (delivery.dismissedPlayerId) {
        playerIds.add(delivery.dismissedPlayerId);
      }
    }

    const playerRows = await this.db
      .select({ id: players.id, name: players.name })
      .from(players)
      .where(inArray(players.id, [...playerIds]));
    const namesById = new Map(playerRows.map((p) => [p.id, p.name]));

    return rows.map(({ delivery, battingTeamCode }) => ({
      deliveryId: delivery.id,
      matchId: delivery.matchId,
      seq: delivery.seq,
      innings: (delivery.inningsNumber === 2 ? 2 : 1) as 1 | 2,
      battingTeam: battingTeamCode,
      over: delivery.overNumber,
      ballInOver: delivery.ballInOver,
      isLegal: delivery.isLegal,
      strikerName: namesById.get(delivery.strikerId) ?? 'Batter',
      nonStrikerName: namesById.get(delivery.nonStrikerId) ?? 'Non-striker',
      bowlerName: namesById.get(delivery.bowlerId) ?? 'Bowler',
      batterRuns: delivery.batterRuns,
      extraType: delivery.extraType as ExtraType,
      extraRuns: delivery.extraRuns,
      totalRuns: delivery.totalRuns,
      isWicket: delivery.isWicket,
      wicketType: (delivery.wicketType ?? null) as WicketType | null,
      dismissedPlayerName: delivery.dismissedPlayerId
        ? (namesById.get(delivery.dismissedPlayerId) ?? null)
        : null,
      displayLabel: delivery.displayLabel,
      score: {
        runs: delivery.snapshotRuns,
        wickets: delivery.snapshotWickets,
        overs: formatOvers(delivery.snapshotLegalBalls),
      },
    }));
  }

  async saveCommentaryBatch(
    matchId: string,
    model: string,
    items: SaveCommentaryItem[],
  ): Promise<SaveCommentaryItem[]> {
    if (items.length === 0) return [];

    const now = new Date();
    const values = items.map((item) => ({
      id: `cmt-${randomUUID()}`,
      deliveryId: item.deliveryId,
      matchId,
      seq: item.seq,
      line: item.line.trim(),
      model,
      createdAt: now,
    }));

    const inserted = await this.db
      .insert(aiCommentary)
      .values(values)
      .onConflictDoNothing({ target: aiCommentary.deliveryId })
      .returning({
        deliveryId: aiCommentary.deliveryId,
        seq: aiCommentary.seq,
        line: aiCommentary.line,
      });

    return inserted;
  }

  async createJob(input: CreateAiJobInput): Promise<string> {
    const id = `job-${randomUUID()}`;
    await this.db.insert(aiJobs).values({
      id,
      matchId: input.matchId,
      userId: input.userId ?? null,
      kind: input.kind,
      status: 'queued',
      payload: input.payload,
      model: input.model ?? null,
      attempts: 0,
      createdAt: new Date(),
    });
    return id;
  }

  async markJobRunning(jobId: string, attempts = 1): Promise<void> {
    await this.db
      .update(aiJobs)
      .set({
        status: 'running',
        attempts,
      })
      .where(eq(aiJobs.id, jobId));
  }

  async completeJob(jobId: string, metrics: CompleteAiJobInput): Promise<void> {
    const patch: Partial<typeof aiJobs.$inferInsert> = {
      status: 'completed',
      model: metrics.model,
      inputTokens: Math.max(0, Math.trunc(metrics.inputTokens)),
      cachedInputTokens: Math.max(0, Math.trunc(metrics.cachedInputTokens)),
      outputTokens: Math.max(0, Math.trunc(metrics.outputTokens)),
      estimatedCostUsd: metrics.estimatedCostUsd.toFixed(6),
      attempts: Math.max(1, Math.trunc(metrics.attempts)),
      latencyMs: Math.max(0, Math.round(metrics.latencyMs)),
      errorMessage: null,
      completedAt: new Date(),
    };
    if (metrics.payload) {
      patch.payload = metrics.payload;
    }

    await this.db.update(aiJobs).set(patch).where(eq(aiJobs.id, jobId));
  }

  async failJob(jobId: string, error: FailAiJobInput): Promise<void> {
    const patch: Partial<typeof aiJobs.$inferInsert> = {
      status: 'failed',
      errorMessage: sanitizeErrorMessage(error.errorMessage),
      attempts: Math.max(0, Math.trunc(error.attempts)),
      completedAt: new Date(),
    };
    if (error.latencyMs !== undefined) {
      patch.latencyMs = Math.max(0, Math.round(error.latencyMs));
    }
    if (error.model !== undefined) {
      patch.model = error.model;
    }
    if (error.payload) {
      patch.payload = error.payload;
    }

    await this.db.update(aiJobs).set(patch).where(eq(aiJobs.id, jobId));
  }

  async getBoundedMatchContext(
    matchId: string,
  ): Promise<BoundedMatchContext | null> {
    const [matchRow] = await this.db
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!matchRow) return null;

    const [
      inningsRows,
      playerRows,
      batterAggRows,
      nonStrikerRows,
      bowlerAggRows,
      wicketRows,
      latestPerInningsRows,
      recentRows,
    ] = await Promise.all([
      this.db
        .select()
        .from(innings)
        .where(eq(innings.matchId, matchId))
        .orderBy(asc(innings.number)),
      this.db
        .select()
        .from(players)
        .where(eq(players.matchId, matchId))
        .orderBy(asc(players.battingOrder)),
      this.db
        .select({
          inningsId: deliveries.inningsId,
          strikerId: deliveries.strikerId,
          runs: sql<number>`coalesce(sum(${deliveries.batterRuns}), 0)::int`,
          balls: sql<number>`count(*) filter (where ${deliveries.extraType} <> 'wide')::int`,
          fours: sql<number>`count(*) filter (where ${deliveries.batterRuns} = 4 and ${deliveries.extraType} not in ('bye', 'leg_bye'))::int`,
          sixes: sql<number>`count(*) filter (where ${deliveries.batterRuns} = 6 and ${deliveries.extraType} not in ('bye', 'leg_bye'))::int`,
        })
        .from(deliveries)
        .where(eq(deliveries.matchId, matchId))
        .groupBy(deliveries.inningsId, deliveries.strikerId),
      this.db
        .selectDistinct({
          inningsId: deliveries.inningsId,
          nonStrikerId: deliveries.nonStrikerId,
        })
        .from(deliveries)
        .where(eq(deliveries.matchId, matchId)),
      this.db
        .select({
          inningsId: deliveries.inningsId,
          bowlerId: deliveries.bowlerId,
          legalBalls: sql<number>`count(*) filter (where ${deliveries.isLegal})::int`,
          runsConceded: sql<number>`coalesce(sum(case when ${deliveries.extraType} in ('bye', 'leg_bye') then 0 else ${deliveries.batterRuns} + ${deliveries.extraRuns} end), 0)::int`,
          wickets: sql<number>`count(*) filter (where ${deliveries.isWicket} and ${deliveries.wicketType} is not null and ${deliveries.wicketType} <> 'run_out')::int`,
        })
        .from(deliveries)
        .where(eq(deliveries.matchId, matchId))
        .groupBy(deliveries.inningsId, deliveries.bowlerId),
      this.db
        .select()
        .from(deliveries)
        .where(
          and(eq(deliveries.matchId, matchId), eq(deliveries.isWicket, true)),
        )
        .orderBy(asc(deliveries.seq)),
      this.db
        .selectDistinctOn([deliveries.inningsId])
        .from(deliveries)
        .where(eq(deliveries.matchId, matchId))
        .orderBy(deliveries.inningsId, desc(deliveries.seq)),
      this.db
        .select()
        .from(deliveries)
        .where(eq(deliveries.matchId, matchId))
        .orderBy(desc(deliveries.seq))
        .limit(12),
    ]);

    const playerRecords = playerRows.map(toPlayerRecord);
    const playersById = new Map(playerRecords.map((p) => [p.id, p]));
    const wicketDeliveries = wicketRows.map(toPersistedDelivery);
    const latestByInnings = new Map(
      latestPerInningsRows.map((row) => [row.inningsId, toPersistedDelivery(row)]),
    );

    const inningsFacts = await Promise.all(
      inningsRows.slice(0, 2).map(async (innRow) => {
      const battingPlayers = playerRecords.filter(
        (p) => p.teamCode === innRow.battingTeamCode,
      );
      const bowlingPlayers = playerRecords.filter(
        (p) => p.teamCode === innRow.bowlingTeamCode,
      );
      const innWickets = wicketDeliveries.filter(
        (d) => d.inningsId === innRow.id,
      );
      const lastBall = latestByInnings.get(innRow.id);
      const completed = innRow.status === 'completed';
      let creaseBalls: PersistedDeliveryLike[] = [];
      if (!completed && lastBall) {
        // Replay exact delivery sequence in memory ONLY for the active innings
        // so striker/non-striker/bowler labels are exact without sending full
        // match history to the AI prompt (prompt remains strictly bounded).
        const activeCreaseRows = await this.db
          .select()
          .from(deliveries)
          .where(eq(deliveries.inningsId, innRow.id))
          .orderBy(asc(deliveries.seq));
        creaseBalls = activeCreaseRows.map(toPersistedDelivery);
      }
      const crease = deriveActiveCrease(
        battingPlayers,
        bowlingPlayers,
        creaseBalls,
      );
      const score = buildScoreSnapshot(
        innRow.totalRuns,
        innRow.wickets,
        innRow.legalBalls,
      );

      const batterMap = new Map<
        string,
        {
          battingOrder: number;
          name: string;
          teamCode: string;
          runs: number;
          balls: number;
          fours: number;
          sixes: number;
          strikeRate: number;
          isOut: boolean;
          dismissal: string;
          isStriker: boolean;
          isNonStriker: boolean;
        }
      >();

      const ensureBatter = (playerId: string) => {
        const existing = batterMap.get(playerId);
        if (existing) return existing;
        const player = playersById.get(playerId);
        if (!player) return null;
        const entry = {
          battingOrder: player.battingOrder,
          name: player.name,
          teamCode: player.teamCode,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: false,
          dismissal: 'not out',
          isStriker: !completed && player.id === crease.strikerId,
          isNonStriker: !completed && player.id === crease.nonStrikerId,
        };
        batterMap.set(playerId, entry);
        return entry;
      };

      for (const agg of batterAggRows) {
        if (agg.inningsId !== innRow.id) continue;
        const entry = ensureBatter(agg.strikerId);
        if (!entry) continue;
        entry.runs = Number(agg.runs) || 0;
        entry.balls = Number(agg.balls) || 0;
        entry.fours = Number(agg.fours) || 0;
        entry.sixes = Number(agg.sixes) || 0;
        entry.strikeRate =
          entry.balls > 0
            ? Number(((entry.runs / entry.balls) * 100).toFixed(1))
            : 0;
      }

      for (const ns of nonStrikerRows) {
        if (ns.inningsId !== innRow.id) continue;
        ensureBatter(ns.nonStrikerId);
      }

      for (const w of innWickets) {
        if (!w.dismissedPlayerId) continue;
        const entry = ensureBatter(w.dismissedPlayerId);
        if (!entry) continue;
        const bowlerName = playersById.get(w.bowlerId)?.name ?? 'Bowler';
        entry.isOut = true;
        entry.dismissal = formatDismissal(w.wicketType, bowlerName);
        entry.isStriker = false;
        entry.isNonStriker = false;
      }

      if (!lastBall) {
        for (const p of battingPlayers.slice(0, 2)) {
          ensureBatter(p.id);
        }
      } else {
        if (!batterMap.get(crease.strikerId)?.isOut) {
          ensureBatter(crease.strikerId);
        }
        if (!batterMap.get(crease.nonStrikerId)?.isOut) {
          ensureBatter(crease.nonStrikerId);
        }
      }

      const batters = [...batterMap.values()]
        .sort((a, b) => a.battingOrder - b.battingOrder)
        .map(({ battingOrder: _battingOrder, ...rest }) => {
          void _battingOrder;
          return rest;
        });

      const bowlers = bowlerAggRows
        .filter((agg) => agg.inningsId === innRow.id)
        .map((agg) => {
          const player = playersById.get(agg.bowlerId);
          const legalBalls = Number(agg.legalBalls) || 0;
          const runsConceded = Number(agg.runsConceded) || 0;
          return {
            name: player?.name ?? 'Bowler',
            teamCode: player?.teamCode ?? '',
            overs: formatOvers(legalBalls),
            runsConceded,
            wickets: Number(agg.wickets) || 0,
            economy:
              legalBalls > 0
                ? Number((runsConceded / (legalBalls / 6)).toFixed(2))
                : 0,
            isCurrent: !completed && agg.bowlerId === crease.bowlerId,
          };
        });

      return {
        number: (innRow.number === 2 ? 2 : 1) as 1 | 2,
        battingTeam: innRow.battingTeamCode,
        bowlingTeam: innRow.bowlingTeamCode,
        status: innRow.status,
        runs: score.runs,
        wickets: score.wickets,
        overs: score.overs,
        runRate: score.runRate,
        extrasTotal:
          innRow.extrasWide +
          innRow.extrasNoBall +
          innRow.extrasBye +
          innRow.extrasLegBye,
        batters,
        bowlers,
      };
      }),
    );

    const recentDeliveries = [...recentRows].reverse().map((row) => ({
      seq: row.seq,
      innings: (row.inningsNumber === 2 ? 2 : 1) as 1 | 2,
      over: row.overNumber,
      ballInOver: row.ballInOver,
      displayLabel: row.displayLabel,
      strikerName: playersById.get(row.strikerId)?.name ?? 'Batter',
      bowlerName: playersById.get(row.bowlerId)?.name ?? 'Bowler',
      totalRuns: row.totalRuns,
      isWicket: row.isWicket,
      wicketType: row.wicketType ?? null,
    }));

    return {
      asOfSeq: matchRow.lastSeq,
      match: {
        id: matchRow.id,
        title: matchRow.title,
        teamA: matchRow.teamACode,
        teamB: matchRow.teamBCode,
        format: matchRow.format,
        maxOvers: matchRow.maxOvers,
        status: matchRow.status,
        currentInnings: (matchRow.currentInnings === 2 ? 2 : 1) as 1 | 2,
        target: matchRow.target,
        resultSummary: matchRow.resultSummary,
      },
      innings: inningsFacts,
      recentDeliveries,
    };
  }

  async getMatchAiTelemetry(
    matchId: string,
  ): Promise<AdminMatchStatusResponse['ai']> {
    const grouped = await this.db
      .select({
        kind: aiJobs.kind,
        status: aiJobs.status,
        count: sql<number>`count(*)::int`,
        inputTokens: sql<number>`coalesce(sum(${aiJobs.inputTokens}), 0)::int`,
        cachedInputTokens: sql<number>`coalesce(sum(${aiJobs.cachedInputTokens}), 0)::int`,
        outputTokens: sql<number>`coalesce(sum(${aiJobs.outputTokens}), 0)::int`,
        estimatedCostUsd: sql<string>`coalesce(sum(${aiJobs.estimatedCostUsd}), 0)::text`,
      })
      .from(aiJobs)
      .where(eq(aiJobs.matchId, matchId))
      .groupBy(aiJobs.kind, aiJobs.status);

    let queued = 0;
    let completed = 0;
    let failed = 0;
    let inputTokens = 0;
    let cachedInputTokens = 0;
    let outputTokens = 0;
    let estimatedCostUsd = 0;
    const byKind = emptyByKind();

    for (const row of grouped) {
      const kind = ALL_KINDS.includes(row.kind as AiJobKind)
        ? (row.kind as AiJobKind)
        : null;
      const count = Number(row.count) || 0;
      if (row.status === 'queued' || row.status === 'running') {
        queued += count;
        if (kind) byKind[kind].queued += count;
      } else if (row.status === 'completed') {
        completed += count;
        if (kind) byKind[kind].completed += count;
      } else if (row.status === 'failed') {
        failed += count;
        if (kind) byKind[kind].failed += count;
      }

      inputTokens += Number(row.inputTokens) || 0;
      cachedInputTokens += Number(row.cachedInputTokens) || 0;
      outputTokens += Number(row.outputTokens) || 0;
      estimatedCostUsd += Number(row.estimatedCostUsd) || 0;
    }

    return {
      queued,
      completed,
      failed,
      inputTokens,
      cachedInputTokens,
      outputTokens,
      estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
      byKind,
    };
  }
}
