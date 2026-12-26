import { and, asc, desc, eq, gt, inArray, isNull, like, lt, or, sql } from 'drizzle-orm';
import type {
  BallEvent,
  ExtraType,
  InningsSnapshot,
  InningsStatus,
  MatchDetailResponse,
  MatchStatus,
  MatchSummary,
  PlayerRecord,
  PlayerRole,
  ScorecardResponse,
  SimulationMode,
  SimulationStatus,
  WicketType,
} from '@krikbuzz/shared';
import type { db as drizzleDb } from '../db/index.js';
import {
  buildMatchRowsForFixture,
  findFixtureByTeams,
  MATCH_FIXTURE_POOL,
  pickNextFixture,
} from '../db/fixtures.js';
import {
  aiCommentary,
  chatMessages,
  deliveries,
  innings,
  matches,
  players,
  predictions,
  simulationControls,
} from '../db/schema/index.js';
import type { QueuedCommentaryDelivery } from '../ai/commentary-worker.js';
import {
  applyDelivery,
  buildScoreSnapshot,
  calculateRequiredRunRate,
  computeBatterStats,
  computeBowlerStats,
  computeCompletedOversByBowler,
  computeCurrentPartnership,
  computeFallOfWickets,
  computeRecentOvers,
  deriveActiveCrease,
  getBowlingRotation,
  getPredictionBucket,
  isNextBallFreeHit,
  type DeliveryContext,
  type DeliveryOutcome,
  type PersistedDeliveryLike,
} from '../domain/cricket.js';
import { getOpenPredictionOver } from '../domain/predictions.js';

export type SimulationControlRow = {
  matchId: string;
  mode: SimulationMode;
  isRunning: boolean;
  intervalMs: number;
  autoIdleStopMs?: number;
  leaseOwner: string | null;
  leaseExpiresAt: Date | null;
  startedAt: Date | null;
  lastViewerAt: Date | null;
  lastError: string | null;
  updatedAt: Date;
};

export type CommitDeliveryResult = {
  ball: BallEvent;
  matchStatus: MatchStatus;
  currentInnings: 1 | 2;
  target: number | null;
  resultSummary: string | null;
  statusChanged: boolean;
  overCompleted: boolean;
  completedOver: {
    innings: 1 | 2;
    over: number;
    actualRuns: number;
    actualBucket: ReturnType<typeof getPredictionBucket>;
  } | null;
  inningsEnded: boolean;
  matchEnded: boolean;
  commentaryPayload?: QueuedCommentaryDelivery;
};

export interface MatchRepository {
  matchExists(matchId: string): Promise<boolean>;
  listMatches(activeViewersOf: (matchId: string) => number): Promise<MatchSummary[]>;
  getMatchDetail(
    matchId: string,
    activeViewers: number,
  ): Promise<MatchDetailResponse | null>;
  getScorecard(matchId: string): Promise<ScorecardResponse | null>;
  getBallsSince(matchId: string, since: number): Promise<BallEvent[] | null>;
  getSimulationControl(matchId: string): Promise<SimulationControlRow | null>;
  listAllSimulationControls(): Promise<SimulationControlRow[]>;
  acquireLease(
    matchId: string,
    ownerId: string,
    leaseTtlMs: number,
    options?: { mode?: SimulationMode; intervalMs?: number },
  ): Promise<SimulationControlRow | null>;
  renewLease(
    matchId: string,
    ownerId: string,
    leaseTtlMs: number,
  ): Promise<boolean>;
  releaseLease(
    matchId: string,
    ownerId: string,
    options?: { lastError?: string | null; force?: boolean },
  ): Promise<SimulationControlRow | null>;
  updateSimulationSettings(
    matchId: string,
    settings: {
      mode?: SimulationMode;
      intervalMs?: number;
      autoIdleStopMs?: number;
    },
  ): Promise<SimulationControlRow | null>;
  recordViewerActivity(matchId: string, at?: Date): Promise<void>;
  commitNextDelivery(
    matchId: string,
    ownerId: string,
    outcome: DeliveryOutcome,
  ): Promise<CommitDeliveryResult | null>;
  commitNextDeliveryWithContext?(
    matchId: string,
    ownerId: string,
    buildOutcome: (context: DeliveryContext) => DeliveryOutcome,
  ): Promise<CommitDeliveryResult | null>;
  resetMatch?(matchId: string): Promise<SimulationControlRow | null>;
  rotateMatchQueue?(matchId: string): Promise<SimulationControlRow | null>;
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

export function toBallEvent(
  row: PersistedDeliveryLike,
  playersById: Map<string, PlayerRecord>,
  commentary: string | null = null,
): BallEvent {
  return {
    type: 'ball',
    seq: row.seq,
    matchId: row.matchId,
    innings: row.inningsNumber,
    over: row.overNumber,
    ballInOver: row.ballInOver,
    isLegal: row.isLegal,
    batterRuns: row.batterRuns,
    extraType: row.extraType,
    extraRuns: row.extraRuns,
    totalRuns: row.totalRuns,
    isWicket: row.isWicket,
    wicketType: row.wicketType,
    displayLabel: row.displayLabel,
    score: buildScoreSnapshot(
      row.snapshotRuns,
      row.snapshotWickets,
      row.snapshotLegalBalls,
    ),
    commentary,
    createdAt: row.createdAt.toISOString(),
    strikerId: row.strikerId,
    nonStrikerId: row.nonStrikerId,
    bowlerId: row.bowlerId,
    dismissedPlayerId: row.dismissedPlayerId,
    strikerName: playersById.get(row.strikerId)?.name,
    bowlerName: playersById.get(row.bowlerId)?.name,
  };
}

function toSimulationStatus(
  ctrl: SimulationControlRow | null,
  matchId: string,
  lastSeq: number,
  activeViewers: number,
): SimulationStatus {
  return {
    matchId,
    mode: ctrl?.mode ?? 'MANUAL',
    isRunning: ctrl?.isRunning ?? false,
    intervalMs: ctrl?.intervalMs ?? 2500,
    autoIdleStopMs: ctrl?.autoIdleStopMs ?? 1_200_000,
    leaseOwner: ctrl?.leaseOwner ?? null,
    leaseExpiresAt: ctrl?.leaseExpiresAt?.toISOString() ?? null,
    startedAt: ctrl?.startedAt?.toISOString() ?? null,
    lastViewerAt: ctrl?.lastViewerAt?.toISOString() ?? null,
    lastSeq,
    activeViewers,
    lastError: ctrl?.lastError ?? null,
  };
}

function toControlRow(
  row: typeof simulationControls.$inferSelect,
): SimulationControlRow {
  return {
    matchId: row.matchId,
    mode: row.mode as SimulationMode,
    isRunning: row.isRunning,
    intervalMs: row.intervalMs,
    autoIdleStopMs: row.autoIdleStopMs,
    leaseOwner: row.leaseOwner,
    leaseExpiresAt: row.leaseExpiresAt,
    startedAt: row.startedAt,
    lastViewerAt: row.lastViewerAt,
    lastError: row.lastError,
    updatedAt: row.updatedAt,
  };
}

function buildInningsSnapshot(
  matchRow: typeof matches.$inferSelect,
  innRow: typeof innings.$inferSelect,
  matchPlayers: PlayerRecord[],
  innDeliveries: PersistedDeliveryLike[],
  playersById: Map<string, PlayerRecord>,
): InningsSnapshot {
  const battingTeam =
    innRow.battingTeamCode === matchRow.teamACode
      ? { code: matchRow.teamACode, name: matchRow.teamAName }
      : { code: matchRow.teamBCode, name: matchRow.teamBName };
  const bowlingTeam =
    innRow.bowlingTeamCode === matchRow.teamACode
      ? { code: matchRow.teamACode, name: matchRow.teamAName }
      : { code: matchRow.teamBCode, name: matchRow.teamBName };

  const battingPlayers = matchPlayers.filter(
    (p) => p.teamCode === innRow.battingTeamCode,
  );
  const bowlingPlayers = matchPlayers.filter(
    (p) => p.teamCode === innRow.bowlingTeamCode,
  );

  const crease = deriveActiveCrease(battingPlayers, bowlingPlayers, innDeliveries);
  const completed = innRow.status === 'completed';
  const fallOfWickets = computeFallOfWickets(innDeliveries, playersById);
  const lastWicket =
    fallOfWickets.length > 0 ? fallOfWickets[fallOfWickets.length - 1]! : null;
  const currentPartnership = computeCurrentPartnership(
    innDeliveries,
    playersById,
    crease.strikerId,
    crease.nonStrikerId,
    completed,
  );

  return {
    id: innRow.id,
    number: innRow.number,
    battingTeam,
    bowlingTeam,
    status: innRow.status as InningsStatus,
    score: buildScoreSnapshot(innRow.totalRuns, innRow.wickets, innRow.legalBalls),
    legalBalls: innRow.legalBalls,
    extras: {
      total:
        innRow.extrasWide +
        innRow.extrasNoBall +
        innRow.extrasBye +
        innRow.extrasLegBye,
      wide: innRow.extrasWide,
      noBall: innRow.extrasNoBall,
      bye: innRow.extrasBye,
      legBye: innRow.extrasLegBye,
    },
    batters: computeBatterStats(
      battingPlayers,
      innDeliveries,
      playersById,
      crease.strikerId,
      crease.nonStrikerId,
      completed,
    ),
    bowlers: computeBowlerStats(
      innDeliveries,
      playersById,
      crease.bowlerId,
      completed,
    ),
    recentOvers: computeRecentOvers(innDeliveries, playersById, completed),
    currentPartnership,
    lastWicket,
    fallOfWickets,
  };
}

type DbClient = NonNullable<typeof drizzleDb>;

export class PostgresMatchRepository implements MatchRepository {
  constructor(private readonly db: DbClient) {}

  async matchExists(matchId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    return rows.length > 0;
  }

  async listMatches(
    activeViewersOf: (matchId: string) => number,
  ): Promise<MatchSummary[]> {
    const matchRows = await this.db.select().from(matches);
    const inningsRows = await this.db
      .select()
      .from(innings)
      .orderBy(asc(innings.number));

    const inningsByMatch = new Map<string, (typeof innings.$inferSelect)[]>();
    for (const inn of inningsRows) {
      const list = inningsByMatch.get(inn.matchId) ?? [];
      list.push(inn);
      inningsByMatch.set(inn.matchId, list);
    }

    const mapped = matchRows.map((m) => {
      const mInnings = inningsByMatch.get(m.id) ?? [];
      const current = mInnings.find((i) => i.number === m.currentInnings) ?? null;
      const score = current
        ? buildScoreSnapshot(current.totalRuns, current.wickets, current.legalBalls)
        : null;
      const rrr =
        current && m.currentInnings === 2 && m.status !== 'completed'
          ? calculateRequiredRunRate(
              m.target,
              current.totalRuns,
              current.legalBalls,
              m.maxOvers,
            )
          : null;

      return {
        id: m.id,
        title: m.title,
        teamA: { code: m.teamACode, name: m.teamAName },
        teamB: { code: m.teamBCode, name: m.teamBName },
        format: m.format,
        maxOvers: m.maxOvers,
        status: m.status as MatchStatus,
        currentInnings: m.currentInnings,
        lastSeq: m.lastSeq,
        target: m.target,
        resultSummary: m.resultSummary,
        series: m.series,
        venue: m.venue,
        tossSummary: m.tossSummary,
        score,
        requiredRunRate: rrr,
        activeViewers: activeViewersOf(m.id),
        updatedAt: m.updatedAt.toISOString(),
      };
    });

    const rankOf = (m: MatchSummary): number => {
      if (m.id === 'demo') return 0;
      if (m.status === 'live' || m.status === 'innings_break') return 1;
      if (m.status === 'scheduled') return 2;
      return 3;
    };

    return mapped.sort((a, b) => {
      const ra = rankOf(a);
      const rb = rankOf(b);
      if (ra !== rb) return ra - rb;
      if (ra === 2) return a.id.localeCompare(b.id);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }

  async getMatchDetail(
    matchId: string,
    activeViewers: number,
  ): Promise<MatchDetailResponse | null> {
    const [matchRow] = await this.db
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!matchRow) return null;

    const [inningsRows, playerRows, deliveryRows, controlRows, commentaryRows] =
      await Promise.all([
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
          .select()
          .from(deliveries)
          .where(eq(deliveries.matchId, matchId))
          .orderBy(asc(deliveries.seq)),
        this.db
          .select()
          .from(simulationControls)
          .where(eq(simulationControls.matchId, matchId))
          .limit(1),
        this.db
          .select({
            deliveryId: aiCommentary.deliveryId,
            line: aiCommentary.line,
          })
          .from(aiCommentary)
          .where(eq(aiCommentary.matchId, matchId)),
      ]);

    const commentaryByDelivery = new Map(
      commentaryRows.map((c) => [c.deliveryId, c.line]),
    );

    const playerRecords = playerRows.map(toPlayerRecord);
    const playersById = new Map(playerRecords.map((p) => [p.id, p]));
    const parsedDeliveries = deliveryRows.map(toPersistedDelivery);

    const snapshots = inningsRows.map((innRow) =>
      buildInningsSnapshot(
        matchRow,
        innRow,
        playerRecords,
        parsedDeliveries.filter((d) => d.inningsId === innRow.id),
        playersById,
      ),
    );

    const currentInnings =
      snapshots.find((s) => s.number === matchRow.currentInnings) ?? null;

    const rrr =
      currentInnings &&
      matchRow.currentInnings === 2 &&
      matchRow.status !== 'completed'
        ? calculateRequiredRunRate(
            matchRow.target,
            currentInnings.score.runs,
            currentInnings.legalBalls,
            matchRow.maxOvers,
          )
        : null;

    const ctrl = controlRows[0] ? toControlRow(controlRows[0]) : null;
    const recentBalls = parsedDeliveries
      .slice(-48)
      .map((d) =>
        toBallEvent(d, playersById, commentaryByDelivery.get(d.id) ?? null),
      );

    let openPredictionWindow: MatchDetailResponse['openPredictionWindow'] = null;
    if (
      matchRow.status !== 'completed' &&
      matchRow.status !== 'innings_break' &&
      currentInnings
    ) {
      const hasAnyInningsDelivery = parsedDeliveries.some(
        (d) => d.inningsNumber === currentInnings.number,
      );
      const nextOver = getOpenPredictionOver({
        legalBalls: currentInnings.legalBalls,
        hasAnyInningsDelivery,
        maxOvers: matchRow.maxOvers,
      });
      if (nextOver !== null) {
        const hasDelivery = parsedDeliveries.some(
          (d) =>
            d.inningsNumber === currentInnings.number && d.overNumber === nextOver,
        );
        openPredictionWindow = {
          innings: currentInnings.number,
          over: nextOver,
          isOpen: !hasDelivery,
        };
      }
    }

    return {
      match: {
        id: matchRow.id,
        title: matchRow.title,
        teamA: { code: matchRow.teamACode, name: matchRow.teamAName },
        teamB: { code: matchRow.teamBCode, name: matchRow.teamBName },
        format: matchRow.format,
        maxOvers: matchRow.maxOvers,
        status: matchRow.status as MatchStatus,
        currentInnings: matchRow.currentInnings,
        lastSeq: matchRow.lastSeq,
        target: matchRow.target,
        resultSummary: matchRow.resultSummary,
        series: matchRow.series,
        venue: matchRow.venue,
        tossSummary: matchRow.tossSummary,
        score: currentInnings?.score ?? null,
        requiredRunRate: rrr,
        activeViewers,
        updatedAt: matchRow.updatedAt.toISOString(),
      },
      innings: snapshots,
      currentInnings,
      recentBalls,
      simulation: toSimulationStatus(ctrl, matchId, matchRow.lastSeq, activeViewers),
      openPredictionWindow,
    };
  }

  async getScorecard(matchId: string): Promise<ScorecardResponse | null> {
    const detail = await this.getMatchDetail(matchId, 0);
    if (!detail) return null;
    return {
      matchId: detail.match.id,
      status: detail.match.status,
      target: detail.match.target,
      resultSummary: detail.match.resultSummary,
      innings: detail.innings,
    };
  }

  async getBallsSince(matchId: string, since: number): Promise<BallEvent[] | null> {
    const exists = await this.matchExists(matchId);
    if (!exists) return null;

    const [playerRows, deliveryRows] = await Promise.all([
      this.db.select().from(players).where(eq(players.matchId, matchId)),
      this.db
        .select({
          delivery: deliveries,
          commentaryLine: aiCommentary.line,
        })
        .from(deliveries)
        .leftJoin(aiCommentary, eq(aiCommentary.deliveryId, deliveries.id))
        .where(and(eq(deliveries.matchId, matchId), gt(deliveries.seq, since)))
        .orderBy(asc(deliveries.seq)),
    ]);

    const playersById = new Map(playerRows.map((p) => [p.id, toPlayerRecord(p)]));
    return deliveryRows.map((row) =>
      toBallEvent(
        toPersistedDelivery(row.delivery),
        playersById,
        row.commentaryLine ?? null,
      ),
    );
  }

  async getSimulationControl(
    matchId: string,
  ): Promise<SimulationControlRow | null> {
    const [row] = await this.db
      .select()
      .from(simulationControls)
      .where(eq(simulationControls.matchId, matchId))
      .limit(1);
    return row ? toControlRow(row) : null;
  }

  async listAllSimulationControls(): Promise<SimulationControlRow[]> {
    const rows = await this.db.select().from(simulationControls);
    return rows.map(toControlRow);
  }

  async acquireLease(
    matchId: string,
    ownerId: string,
    leaseTtlMs: number,
    options?: { mode?: SimulationMode; intervalMs?: number },
  ): Promise<SimulationControlRow | null> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + leaseTtlMs);

    const setPayload: Partial<typeof simulationControls.$inferInsert> = {
      leaseOwner: ownerId,
      leaseExpiresAt: expiresAt,
      isRunning: true,
      startedAt: sql`COALESCE(${simulationControls.startedAt}, ${now})` as unknown as Date,
      lastError: null,
      updatedAt: now,
    };

    if (options?.mode) {
      setPayload.mode = options.mode;
    }
    if (options?.intervalMs !== undefined) {
      setPayload.intervalMs = options.intervalMs;
    }

    const updated = await this.db
      .update(simulationControls)
      .set(setPayload)
      .where(
        and(
          eq(simulationControls.matchId, matchId),
          or(
            isNull(simulationControls.leaseOwner),
            eq(simulationControls.leaseOwner, ownerId),
            lt(simulationControls.leaseExpiresAt, now),
          ),
        ),
      )
      .returning();

    return updated[0] ? toControlRow(updated[0]) : null;
  }

  async renewLease(
    matchId: string,
    ownerId: string,
    leaseTtlMs: number,
  ): Promise<boolean> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + leaseTtlMs);

    const updated = await this.db
      .update(simulationControls)
      .set({ leaseExpiresAt: expiresAt, updatedAt: now })
      .where(
        and(
          eq(simulationControls.matchId, matchId),
          eq(simulationControls.leaseOwner, ownerId),
        ),
      )
      .returning({ matchId: simulationControls.matchId });

    return updated.length > 0;
  }

  async releaseLease(
    matchId: string,
    ownerId: string,
    options?: { lastError?: string | null; force?: boolean },
  ): Promise<SimulationControlRow | null> {
    const now = new Date();
    const condition = options?.force
      ? eq(simulationControls.matchId, matchId)
      : and(
          eq(simulationControls.matchId, matchId),
          or(
            isNull(simulationControls.leaseOwner),
            eq(simulationControls.leaseOwner, ownerId),
          ),
        );

    const updated = await this.db
      .update(simulationControls)
      .set({
        leaseOwner: null,
        leaseExpiresAt: null,
        isRunning: false,
        startedAt: null,
        lastError: options?.lastError ?? null,
        updatedAt: now,
      })
      .where(condition)
      .returning();

    return updated[0] ? toControlRow(updated[0]) : null;
  }

  async updateSimulationSettings(
    matchId: string,
    settings: {
      mode?: SimulationMode;
      intervalMs?: number;
      autoIdleStopMs?: number;
    },
  ): Promise<SimulationControlRow | null> {
    const payload: Partial<typeof simulationControls.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (settings.mode) payload.mode = settings.mode;
    if (settings.intervalMs !== undefined) payload.intervalMs = settings.intervalMs;
    if (settings.autoIdleStopMs !== undefined) {
      payload.autoIdleStopMs = settings.autoIdleStopMs;
    }

    const updated = await this.db
      .update(simulationControls)
      .set(payload)
      .where(eq(simulationControls.matchId, matchId))
      .returning();

    return updated[0] ? toControlRow(updated[0]) : null;
  }

  async recordViewerActivity(matchId: string, at: Date = new Date()): Promise<void> {
    await this.db
      .update(simulationControls)
      .set({ lastViewerAt: at, updatedAt: at })
      .where(eq(simulationControls.matchId, matchId));
  }

  async commitNextDelivery(
    matchId: string,
    ownerId: string,
    outcome: DeliveryOutcome,
  ): Promise<CommitDeliveryResult | null> {
    return this.commitNextDeliveryWithContext(matchId, ownerId, () => outcome);
  }

  async commitNextDeliveryWithContext(
    matchId: string,
    ownerId: string,
    buildOutcome: (context: DeliveryContext) => DeliveryOutcome,
  ): Promise<CommitDeliveryResult | null> {
    return this.db.transaction(async (tx) => {
      // Lock the simulation control row and verify lease ownership inside the transaction
      const [ctrl] = await tx
        .select()
        .from(simulationControls)
        .where(eq(simulationControls.matchId, matchId))
        .for('update');

      if (!ctrl || ctrl.leaseOwner !== ownerId || !ctrl.isRunning) {
        return null;
      }

      const [matchRow] = await tx
        .select()
        .from(matches)
        .where(eq(matches.id, matchId))
        .for('update');

      if (!matchRow || matchRow.status === 'completed') {
        return null;
      }

      const activeInningsNumber = (matchRow.currentInnings === 2 ? 2 : 1) as 1 | 2;
      const [innRow] = await tx
        .select()
        .from(innings)
        .where(
          and(
            eq(innings.matchId, matchId),
            eq(innings.number, activeInningsNumber),
          ),
        )
        .for('update');

      if (!innRow || innRow.status === 'completed') {
        return null;
      }

      const playerRows = await tx
        .select()
        .from(players)
        .where(eq(players.matchId, matchId))
        .orderBy(asc(players.battingOrder));

      const playerRecords = playerRows.map(toPlayerRecord);
      const playersById = new Map(playerRecords.map((p) => [p.id, p]));
      const battingPlayers = playerRecords.filter(
        (p) => p.teamCode === innRow.battingTeamCode,
      );
      const bowlingPlayers = playerRecords.filter(
        (p) => p.teamCode === innRow.bowlingTeamCode,
      );

      const innDeliveryRows = await tx
        .select()
        .from(deliveries)
        .where(eq(deliveries.inningsId, innRow.id))
        .orderBy(asc(deliveries.seq));

      const parsedInnDeliveries = innDeliveryRows.map(toPersistedDelivery);
      const crease = deriveActiveCrease(
        battingPlayers,
        bowlingPlayers,
        parsedInnDeliveries,
      );

      const currentOverNumber = Math.floor(innRow.legalBalls / 6) + 1;
      const existingRunsInOver = parsedInnDeliveries
        .filter((d) => d.overNumber === currentOverNumber)
        .reduce((sum, d) => sum + d.totalRuns, 0);

      const strikerBallsFaced = parsedInnDeliveries.filter(
        (d) => d.strikerId === crease.strikerId && d.extraType !== 'wide',
      ).length;
      const outcome = buildOutcome({
        inningsNumber: activeInningsNumber,
        legalBalls: innRow.legalBalls,
        maxOvers: matchRow.maxOvers,
        totalRuns: innRow.totalRuns,
        wickets: innRow.wickets,
        target: matchRow.target,
        strikerRole: playersById.get(crease.strikerId)?.role ?? 'batter',
        strikerBallsFaced,
        isFreeHit: isNextBallFreeHit(parsedInnDeliveries),
      });

      const oversBowledByBowler = computeCompletedOversByBowler(
        parsedInnDeliveries,
      );

      const nextSeq = matchRow.lastSeq + 1;
      const applied = applyDelivery(
        {
          number: activeInningsNumber,
          battingTeamCode: innRow.battingTeamCode,
          bowlingTeamCode: innRow.bowlingTeamCode,
          totalRuns: innRow.totalRuns,
          wickets: innRow.wickets,
          legalBalls: innRow.legalBalls,
          extrasWide: innRow.extrasWide,
          extrasNoBall: innRow.extrasNoBall,
          extrasBye: innRow.extrasBye,
          extrasLegBye: innRow.extrasLegBye,
          maxOvers: matchRow.maxOvers,
          target: matchRow.target,
          strikerId: crease.strikerId,
          nonStrikerId: crease.nonStrikerId,
          bowlerId: crease.bowlerId,
          lastBowlerId: crease.lastBowlerId,
          battingOrder: battingPlayers
            .sort((a, b) => a.battingOrder - b.battingOrder)
            .map((p) => p.id),
          bowlingRotation: getBowlingRotation(bowlingPlayers),
          dismissedIds: crease.dismissedIds,
          oversBowledByBowler,
        },
        nextSeq,
        outcome,
        existingRunsInOver,
      );

      const now = new Date();
      const [inserted] = await tx
        .insert(deliveries)
        .values({
          id: `${matchId}:${applied.seq}`,
          matchId,
          inningsId: innRow.id,
          seq: applied.seq,
          inningsNumber: applied.inningsNumber,
          overNumber: applied.overNumber,
          ballInOver: applied.ballInOver,
          isLegal: applied.isLegal,
          strikerId: applied.strikerId,
          nonStrikerId: applied.nonStrikerId,
          bowlerId: applied.bowlerId,
          batterRuns: applied.batterRuns,
          extraType: applied.extraType,
          extraRuns: applied.extraRuns,
          totalRuns: applied.totalRuns,
          isWicket: applied.isWicket,
          wicketType: applied.wicketType,
          dismissedPlayerId: applied.dismissedPlayerId,
          displayLabel: applied.displayLabel,
          snapshotRuns: applied.snapshotRuns,
          snapshotWickets: applied.snapshotWickets,
          snapshotLegalBalls: applied.snapshotLegalBalls,
          createdAt: now,
        })
        .returning();

      if (!inserted) {
        throw new Error('Failed to persist delivery');
      }

      await tx
        .update(innings)
        .set({
          totalRuns: applied.snapshotRuns,
          wickets: applied.snapshotWickets,
          legalBalls: applied.snapshotLegalBalls,
          extrasWide: innRow.extrasWide + applied.extrasWideDelta,
          extrasNoBall: innRow.extrasNoBall + applied.extrasNoBallDelta,
          extrasBye: innRow.extrasBye + applied.extrasByeDelta,
          extrasLegBye: innRow.extrasLegBye + applied.extrasLegByeDelta,
          status: applied.inningsEnded ? 'completed' : 'in_progress',
        })
        .where(eq(innings.id, innRow.id));

      let nextMatchStatus: MatchStatus = 'live';
      let nextCurrentInnings: 1 | 2 = activeInningsNumber;
      let nextTarget = matchRow.target;
      let nextResultSummary = matchRow.resultSummary;

      if (applied.matchEnded) {
        nextMatchStatus = 'completed';
        nextResultSummary = applied.resultSummary;
      } else if (activeInningsNumber === 1 && applied.inningsEnded) {
        // Transition to innings 2 atomically so seq stays monotonic and continuous
        nextMatchStatus = 'innings_break';
        nextCurrentInnings = 2;
        nextTarget = applied.targetSet;
        await tx
          .update(innings)
          .set({ status: 'in_progress' })
          .where(and(eq(innings.matchId, matchId), eq(innings.number, 2)));
      }

      const statusChanged =
        nextMatchStatus !== matchRow.status ||
        nextCurrentInnings !== matchRow.currentInnings;

      await tx
        .update(matches)
        .set({
          status: nextMatchStatus,
          currentInnings: nextCurrentInnings,
          lastSeq: applied.seq,
          target: nextTarget,
          resultSummary: nextResultSummary,
          updatedAt: now,
        })
        .where(eq(matches.id, matchId));

      const shouldReportPartialOver =
        applied.inningsEnded && !applied.overCompleted;
      const overRuns = shouldReportPartialOver
        ? existingRunsInOver + applied.totalRuns
        : applied.completedOverRuns;

      const ballEvent = toBallEvent(toPersistedDelivery(inserted), playersById);
      const strikerDeliveries = [
        ...parsedInnDeliveries,
        toPersistedDelivery(inserted),
      ].filter((d) => d.strikerId === applied.strikerId);
      const strikerRuns = strikerDeliveries.reduce(
        (sum, d) => sum + d.batterRuns,
        0,
      );
      const strikerBalls = strikerDeliveries.filter(
        (d) => d.extraType !== 'wide',
      ).length;

      return {
        ball: ballEvent,
        matchStatus: nextMatchStatus,
        currentInnings: nextCurrentInnings,
        target: nextTarget,
        resultSummary: nextResultSummary,
        statusChanged,
        overCompleted: applied.overCompleted || shouldReportPartialOver,
        completedOver:
          overRuns !== null
            ? {
                innings: applied.inningsNumber,
                over: applied.overNumber,
                actualRuns: overRuns,
                actualBucket: getPredictionBucket(overRuns),
              }
            : null,
        inningsEnded: applied.inningsEnded,
        matchEnded: applied.matchEnded,
        commentaryPayload: {
          deliveryId: inserted.id,
          matchId,
          seq: applied.seq,
          innings: applied.inningsNumber,
          battingTeam: innRow.battingTeamCode,
          over: applied.overNumber,
          ballInOver: applied.ballInOver,
          isLegal: applied.isLegal,
          strikerName: playersById.get(applied.strikerId)?.name ?? 'Batter',
          strikerScore: { runs: strikerRuns, balls: strikerBalls },
          nonStrikerName:
            playersById.get(applied.nonStrikerId)?.name ?? 'Non-striker',
          bowlerName: playersById.get(applied.bowlerId)?.name ?? 'Bowler',
          batterRuns: applied.batterRuns,
          extraType: applied.extraType,
          extraRuns: applied.extraRuns,
          totalRuns: applied.totalRuns,
          isWicket: applied.isWicket,
          wicketType: applied.wicketType,
          dismissedPlayerName: applied.dismissedPlayerId
            ? (playersById.get(applied.dismissedPlayerId)?.name ?? null)
            : null,
          displayLabel: applied.displayLabel,
          score: {
            runs: ballEvent.score.runs,
            wickets: ballEvent.score.wickets,
            overs: ballEvent.score.overs,
          },
        },
      };
    });
  }

  async resetMatch(matchId: string): Promise<SimulationControlRow | null> {
    return this.db.transaction(async (tx) => {
      const [matchRow] = await tx
        .select()
        .from(matches)
        .where(eq(matches.id, matchId))
        .for('update');

      if (!matchRow) return null;

      // Clear match deliveries (cascades ai_commentary), predictions, and chat so the new match starts clean.
      // Preserve ai_jobs so cumulative AI usage & spend telemetry stay honest in /admin.
      await tx.delete(chatMessages).where(eq(chatMessages.matchId, matchId));
      await tx.delete(predictions).where(eq(predictions.matchId, matchId));
      await tx.delete(deliveries).where(eq(deliveries.matchId, matchId));

      const now = new Date();
      await tx
        .update(innings)
        .set({
          totalRuns: 0,
          wickets: 0,
          legalBalls: 0,
          extrasWide: 0,
          extrasNoBall: 0,
          extrasBye: 0,
          extrasLegBye: 0,
          status: 'in_progress',
        })
        .where(and(eq(innings.matchId, matchId), eq(innings.number, 1)));

      await tx
        .update(innings)
        .set({
          totalRuns: 0,
          wickets: 0,
          legalBalls: 0,
          extrasWide: 0,
          extrasNoBall: 0,
          extrasBye: 0,
          extrasLegBye: 0,
          status: 'pending',
        })
        .where(and(eq(innings.matchId, matchId), eq(innings.number, 2)));

      await tx
        .update(matches)
        .set({
          status: 'scheduled',
          currentInnings: 1,
          lastSeq: 0,
          target: null,
          resultSummary: null,
          updatedAt: now,
        })
        .where(eq(matches.id, matchId));

      const [updatedCtrl] = await tx
        .update(simulationControls)
        .set({
          isRunning: false,
          leaseOwner: null,
          leaseExpiresAt: null,
          startedAt: null,
          lastError: null,
          updatedAt: now,
        })
        .where(eq(simulationControls.matchId, matchId))
        .returning();

      return updatedCtrl ? toControlRow(updatedCtrl) : null;
    });
  }

  /**
   * Optimized atomic queue rotation for `demo`:
   *   1. Archives completed `demo` into `hist-<ts>` via single-roundtrip bulk INSERT...SELECT.
   *   2. Prunes chat_messages & ai_commentary for history matches older than the 2 newest.
   *   3. Drops history matches older than the 5 newest (never touches `demo` or `ai_jobs`).
   *   4. Promotes `queue-1` -> `demo`, shifts `queue-2` -> `queue-1`, refills `queue-2` without repeats.
   */
  async rotateMatchQueue(matchId: string): Promise<SimulationControlRow | null> {
    if (matchId !== 'demo') {
      return this.resetMatch(matchId);
    }

    return this.db.transaction(async (tx) => {
      const [matchRow] = await tx
        .select()
        .from(matches)
        .where(eq(matches.id, matchId))
        .for('update');

      if (!matchRow) return null;

      const now = new Date();

      // 1. Archive finished match only if it actually has deliveries
      if (matchRow.lastSeq > 0) {
        const histId = `hist-${now.getTime()}`;
        const prefixLen = matchId.length + 1; // e.g. 'demo:'

        await tx.insert(matches).values({
          id: histId,
          title: matchRow.title,
          teamAName: matchRow.teamAName,
          teamACode: matchRow.teamACode,
          teamBName: matchRow.teamBName,
          teamBCode: matchRow.teamBCode,
          format: matchRow.format,
          maxOvers: matchRow.maxOvers,
          status: 'completed',
          currentInnings: matchRow.currentInnings,
          lastSeq: matchRow.lastSeq,
          target: matchRow.target,
          resultSummary: matchRow.resultSummary ?? 'Match completed',
          series: matchRow.series,
          venue: matchRow.venue,
          tossSummary: matchRow.tossSummary,
          createdAt: matchRow.createdAt,
          updatedAt: now,
        });

        await tx.execute(sql`
          INSERT INTO innings (
            id, match_id, number, batting_team_code, bowling_team_code,
            total_runs, wickets, legal_balls,
            extras_wide, extras_no_ball, extras_bye, extras_leg_bye,
            status, summary_highlights
          )
          SELECT
            ${histId} || ':' || number,
            ${histId},
            number, batting_team_code, bowling_team_code,
            total_runs, wickets, legal_balls,
            extras_wide, extras_no_ball, extras_bye, extras_leg_bye,
            'completed', summary_highlights
          FROM innings
          WHERE match_id = ${matchId}
        `);

        await tx.execute(sql`
          INSERT INTO players (id, match_id, team_code, name, role, batting_order)
          SELECT
            ${histId} || ':' || substr(id, (${prefixLen + 1})::int),
            ${histId},
            team_code, name, role, batting_order
          FROM players
          WHERE match_id = ${matchId}
        `);

        await tx.execute(sql`
          INSERT INTO deliveries (
            id, match_id, innings_id, seq, innings_number, over_number, ball_in_over,
            is_legal, striker_id, non_striker_id, bowler_id, batter_runs,
            extra_type, extra_runs, total_runs, is_wicket, wicket_type,
            dismissed_player_id, display_label, snapshot_runs, snapshot_wickets,
            snapshot_legal_balls, created_at
          )
          SELECT
            ${histId} || ':' || seq,
            ${histId},
            ${histId} || ':' || innings_number,
            seq, innings_number, over_number, ball_in_over,
            is_legal,
            ${histId} || ':' || substr(striker_id, (${prefixLen + 1})::int),
            ${histId} || ':' || substr(non_striker_id, (${prefixLen + 1})::int),
            ${histId} || ':' || substr(bowler_id, (${prefixLen + 1})::int),
            batter_runs, extra_type, extra_runs, total_runs, is_wicket, wicket_type,
            CASE
              WHEN dismissed_player_id IS NULL THEN NULL
              ELSE ${histId} || ':' || substr(dismissed_player_id, (${prefixLen + 1})::int)
            END,
            display_label, snapshot_runs, snapshot_wickets,
            snapshot_legal_balls, created_at
          FROM deliveries
          WHERE match_id = ${matchId}
        `);

        await tx.execute(sql`
          INSERT INTO ai_commentary (id, delivery_id, match_id, seq, line, model, created_at)
          SELECT
            ${histId} || ':comm:' || seq,
            ${histId} || ':' || seq,
            ${histId},
            seq, line, model, created_at
          FROM ai_commentary
          WHERE match_id = ${matchId}
          ON CONFLICT DO NOTHING
        `);

        await tx.execute(sql`
          INSERT INTO chat_messages (id, match_id, user_id, display_name, text, created_at)
          SELECT
            ${histId} || ':chat:' || id,
            ${histId},
            user_id, display_name, text, created_at
          FROM chat_messages
          WHERE match_id = ${matchId}
          ON CONFLICT DO NOTHING
        `);
      }

      // 2. Optimized retention pruning over completed history (`hist-*` only)
      const histRows = await tx
        .select({ id: matches.id })
        .from(matches)
        .where(like(matches.id, 'hist-%'))
        .orderBy(desc(matches.updatedAt));

      const staleAiIds = histRows.slice(2).map((r) => r.id);
      if (staleAiIds.length > 0) {
        await tx
          .delete(chatMessages)
          .where(inArray(chatMessages.matchId, staleAiIds));
        await tx
          .delete(aiCommentary)
          .where(inArray(aiCommentary.matchId, staleAiIds));
      }

      const expiredHistIds = histRows.slice(5).map((r) => r.id);
      if (expiredHistIds.length > 0) {
        // Delete deliveries first because player FKs are ON DELETE RESTRICT
        await tx
          .delete(deliveries)
          .where(inArray(deliveries.matchId, expiredHistIds));
        await tx
          .delete(matches)
          .where(inArray(matches.id, expiredHistIds));
      }

      // 3. Determine queue rotation: promote queue-1 -> demo, queue-2 -> queue-1, refill queue-2
      const queuedRows = await tx
        .select()
        .from(matches)
        .where(inArray(matches.id, ['queue-1', 'queue-2']));

      const q1Row = queuedRows.find((r) => r.id === 'queue-1');
      const q2Row = queuedRows.find((r) => r.id === 'queue-2');

      const nextDemoFixture = q1Row
        ? findFixtureByTeams(q1Row.teamACode, q1Row.teamBCode)
        : pickNextFixture([matchRow.title]);
      const nextQ1Fixture = q2Row
        ? findFixtureByTeams(q2Row.teamACode, q2Row.teamBCode)
        : pickNextFixture([matchRow.title, nextDemoFixture.title]);
      const nextQ2Fixture = pickNextFixture([
        nextDemoFixture.title,
        nextQ1Fixture.title,
      ]);

      // Clear active match state (deliveries BEFORE players due to RESTRICT FK).
      // Preserve ai_jobs so cumulative spend telemetry in /admin remains accurate!
      await tx.delete(predictions).where(eq(predictions.matchId, matchId));
      await tx.delete(chatMessages).where(eq(chatMessages.matchId, matchId));
      await tx.delete(deliveries).where(eq(deliveries.matchId, matchId));
      await tx.delete(players).where(eq(players.matchId, matchId));

      const demoRows = buildMatchRowsForFixture(matchId, nextDemoFixture);
      await tx
        .update(matches)
        .set({
          title: demoRows.match.title,
          teamAName: demoRows.match.teamAName,
          teamACode: demoRows.match.teamACode,
          teamBName: demoRows.match.teamBName,
          teamBCode: demoRows.match.teamBCode,
          format: demoRows.match.format,
          maxOvers: demoRows.match.maxOvers,
          status: 'scheduled',
          currentInnings: 1,
          lastSeq: 0,
          target: null,
          resultSummary: null,
          series: demoRows.match.series,
          venue: demoRows.match.venue,
          tossSummary: demoRows.match.tossSummary,
          updatedAt: now,
        })
        .where(eq(matches.id, matchId));

      await tx.delete(innings).where(eq(innings.matchId, matchId));
      await tx.insert(innings).values(demoRows.innings);
      await tx.insert(players).values(demoRows.players);

      // Rebuild queue-1 & queue-2 slots cleanly
      for (const slot of [
        { id: 'queue-1', fixture: nextQ1Fixture ?? MATCH_FIXTURE_POOL[1]! },
        { id: 'queue-2', fixture: nextQ2Fixture ?? MATCH_FIXTURE_POOL[2]! },
      ]) {
        const slotRows = buildMatchRowsForFixture(slot.id, slot.fixture);
        await tx.delete(deliveries).where(eq(deliveries.matchId, slot.id));
        await tx.delete(players).where(eq(players.matchId, slot.id));
        await tx.delete(innings).where(eq(innings.matchId, slot.id));
        await tx
          .insert(matches)
          .values({ ...slotRows.match, updatedAt: now })
          .onConflictDoUpdate({
            target: matches.id,
            set: {
              title: slotRows.match.title,
              teamAName: slotRows.match.teamAName,
              teamACode: slotRows.match.teamACode,
              teamBName: slotRows.match.teamBName,
              teamBCode: slotRows.match.teamBCode,
              status: 'scheduled',
              currentInnings: 1,
              lastSeq: 0,
              target: null,
              resultSummary: null,
              series: slotRows.match.series,
              venue: slotRows.match.venue,
              tossSummary: slotRows.match.tossSummary,
              updatedAt: now,
            },
          });
        await tx.insert(innings).values(slotRows.innings);
        await tx.insert(players).values(slotRows.players);
      }

      const [updatedCtrl] = await tx
        .update(simulationControls)
        .set({
          isRunning: false,
          leaseOwner: null,
          leaseExpiresAt: null,
          startedAt: null,
          lastError: null,
          updatedAt: now,
        })
        .where(eq(simulationControls.matchId, matchId))
        .returning();

      return updatedCtrl ? toControlRow(updatedCtrl) : null;
    });
  }
}
