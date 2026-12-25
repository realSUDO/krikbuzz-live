import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type {
  BallEvent,
  BallsReplayResponse,
  MatchDetailResponse,
  MatchListResponse,
  MatchStatus,
  RealtimeEvent,
  SimulationMode,
  SimulationStatus,
} from '@krikbuzz/shared';
import {
  DEMO_INNINGS,
  DEMO_MATCH,
  DEMO_PLAYERS,
} from '../../apps/api/src/db/seed.js';
import {
  applyDelivery,
  buildScoreSnapshot,
  calculateRequiredRunRate,
  computeBatterStats,
  computeBowlerStats,
  computeRecentOvers,
  deriveActiveCrease,
  getBowlingRotation,
  getPredictionBucket,
  type DeliveryOutcome,
  type PersistedDeliveryLike,
} from '../../apps/api/src/domain/cricket.js';
import {
  getMatchChannel,
  InMemoryEventBus,
} from '../../apps/api/src/realtime/pubsub.js';
import { createAppServer } from '../../apps/api/src/server.js';
import {
  toBallEvent,
  type CommitDeliveryResult,
  type MatchRepository,
  type SimulationControlRow,
} from '../../apps/api/src/services/match-repository.js';
import {
  LeaseConflictError,
  SimulationManager,
} from '../../apps/api/src/simulation/simulator.js';

class InMemoryMatchRepository implements MatchRepository {
  public failNextCommit = false;
  public replayDelayMs = 0;

  private match = { ...DEMO_MATCH, maxOvers: 2, createdAt: new Date(), updatedAt: new Date() };
  private innings = DEMO_INNINGS.map((i) => ({ ...i }));
  private players = DEMO_PLAYERS.map((p) => ({ ...p }));
  private deliveries: PersistedDeliveryLike[] = [];
  private control: SimulationControlRow = {
    matchId: DEMO_MATCH.id,
    mode: 'MANUAL',
    isRunning: false,
    intervalMs: 500,
    leaseOwner: null,
    leaseExpiresAt: null,
    startedAt: null,
    lastViewerAt: null,
    lastError: null,
    updatedAt: new Date(),
  };

  setMaxOvers(maxOvers: number): void {
    this.match.maxOvers = maxOvers;
  }

  setModeDirect(mode: SimulationMode): void {
    this.control.mode = mode;
  }

  expireLeaseNow(): void {
    this.control.leaseExpiresAt = new Date(Date.now() - 1_000);
  }

  async matchExists(matchId: string): Promise<boolean> {
    return matchId === this.match.id;
  }

  async listMatches(activeViewersOf: (id: string) => number) {
    const curr = this.innings.find((i) => i.number === this.match.currentInnings)!;
    return [
      {
        id: this.match.id,
        title: this.match.title,
        teamA: { code: this.match.teamACode, name: this.match.teamAName },
        teamB: { code: this.match.teamBCode, name: this.match.teamBName },
        format: this.match.format,
        maxOvers: this.match.maxOvers,
        status: this.match.status as MatchStatus,
        currentInnings: this.match.currentInnings,
        lastSeq: this.match.lastSeq,
        target: this.match.target,
        resultSummary: this.match.resultSummary,
        score: buildScoreSnapshot(curr.totalRuns, curr.wickets, curr.legalBalls),
        requiredRunRate:
          this.match.currentInnings === 2
            ? calculateRequiredRunRate(
                this.match.target,
                curr.totalRuns,
                curr.legalBalls,
                this.match.maxOvers,
              )
            : null,
        activeViewers: activeViewersOf(this.match.id),
        updatedAt: this.match.updatedAt.toISOString(),
      },
    ];
  }

  async getMatchDetail(
    matchId: string,
    activeViewers: number,
  ): Promise<MatchDetailResponse | null> {
    if (matchId !== this.match.id) return null;
    const playersById = new Map(this.players.map((p) => [p.id, p]));
    const snapshots = this.innings.map((inn) => {
      const bat = this.players.filter((p) => p.teamCode === inn.battingTeamCode);
      const bowl = this.players.filter((p) => p.teamCode === inn.bowlingTeamCode);
      const innDel = this.deliveries.filter((d) => d.inningsId === inn.id);
      const crease = deriveActiveCrease(bat, bowl, innDel);
      const completed = inn.status === 'completed';
      return {
        id: inn.id,
        number: inn.number,
        battingTeam:
          inn.battingTeamCode === this.match.teamACode
            ? { code: this.match.teamACode, name: this.match.teamAName }
            : { code: this.match.teamBCode, name: this.match.teamBName },
        bowlingTeam:
          inn.bowlingTeamCode === this.match.teamACode
            ? { code: this.match.teamACode, name: this.match.teamAName }
            : { code: this.match.teamBCode, name: this.match.teamBName },
        status: inn.status,
        score: buildScoreSnapshot(inn.totalRuns, inn.wickets, inn.legalBalls),
        legalBalls: inn.legalBalls,
        extras: {
          total: inn.extrasWide + inn.extrasNoBall + inn.extrasBye + inn.extrasLegBye,
          wide: inn.extrasWide,
          noBall: inn.extrasNoBall,
          bye: inn.extrasBye,
          legBye: inn.extrasLegBye,
        },
        batters: computeBatterStats(
          bat,
          innDel,
          playersById,
          crease.strikerId,
          crease.nonStrikerId,
          completed,
        ),
        bowlers: computeBowlerStats(innDel, playersById, crease.bowlerId, completed),
        recentOvers: computeRecentOvers(innDel, playersById, completed),
      };
    });

    const currentInnings = snapshots.find((s) => s.number === this.match.currentInnings) ?? null;
    const [summary] = await this.listMatches(() => activeViewers);
    return {
      match: summary!,
      innings: snapshots,
      currentInnings,
      recentBalls: this.deliveries.map((d) => toBallEvent(d, playersById)),
      simulation: {
        matchId: this.control.matchId,
        mode: this.control.mode,
        isRunning: this.control.isRunning,
        intervalMs: this.control.intervalMs,
        leaseOwner: this.control.leaseOwner,
        leaseExpiresAt: this.control.leaseExpiresAt?.toISOString() ?? null,
        startedAt: this.control.startedAt?.toISOString() ?? null,
        lastViewerAt: this.control.lastViewerAt?.toISOString() ?? null,
        lastSeq: this.match.lastSeq,
        activeViewers,
        lastError: this.control.lastError,
      },
      openPredictionWindow: null,
    };
  }

  async getScorecard(matchId: string) {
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
    if (matchId !== this.match.id) return null;
    if (this.replayDelayMs > 0) {
      await new Promise((r) => setTimeout(r, this.replayDelayMs));
    }
    const playersById = new Map(this.players.map((p) => [p.id, p]));
    return this.deliveries
      .filter((d) => d.seq > since)
      .sort((a, b) => a.seq - b.seq)
      .map((d) => toBallEvent(d, playersById));
  }

  async getSimulationControl(matchId: string): Promise<SimulationControlRow | null> {
    return matchId === this.match.id ? { ...this.control } : null;
  }

  async listAllSimulationControls(): Promise<SimulationControlRow[]> {
    return [{ ...this.control }];
  }

  async acquireLease(
    matchId: string,
    ownerId: string,
    leaseTtlMs: number,
    options?: { mode?: SimulationMode; intervalMs?: number },
  ): Promise<SimulationControlRow | null> {
    if (matchId !== this.match.id) return null;
    const now = new Date();
    const expired =
      this.control.leaseExpiresAt !== null &&
      this.control.leaseExpiresAt.getTime() < now.getTime();
    if (
      this.control.leaseOwner !== null &&
      this.control.leaseOwner !== ownerId &&
      !expired
    ) {
      return null;
    }
    this.control.leaseOwner = ownerId;
    this.control.leaseExpiresAt = new Date(now.getTime() + leaseTtlMs);
    this.control.isRunning = true;
    this.control.startedAt = this.control.startedAt ?? now;
    if (options?.mode) this.control.mode = options.mode;
    if (options?.intervalMs !== undefined) this.control.intervalMs = options.intervalMs;
    this.control.updatedAt = now;
    return { ...this.control };
  }

  async renewLease(matchId: string, ownerId: string, leaseTtlMs: number): Promise<boolean> {
    if (matchId !== this.match.id || this.control.leaseOwner !== ownerId) return false;
    this.control.leaseExpiresAt = new Date(Date.now() + leaseTtlMs);
    return true;
  }

  async releaseLease(
    matchId: string,
    ownerId: string,
    options?: { lastError?: string | null; force?: boolean },
  ): Promise<SimulationControlRow | null> {
    if (matchId !== this.match.id) return null;
    if (!options?.force && this.control.leaseOwner !== null && this.control.leaseOwner !== ownerId) {
      return null;
    }
    this.control.leaseOwner = null;
    this.control.leaseExpiresAt = null;
    this.control.isRunning = false;
    this.control.startedAt = null;
    this.control.lastError = options?.lastError ?? null;
    this.control.updatedAt = new Date();
    return { ...this.control };
  }

  async updateSimulationSettings(
    matchId: string,
    settings: { mode?: SimulationMode; intervalMs?: number },
  ): Promise<SimulationControlRow | null> {
    if (matchId !== this.match.id) return null;
    if (settings.mode) this.control.mode = settings.mode;
    if (settings.intervalMs !== undefined) this.control.intervalMs = settings.intervalMs;
    return { ...this.control };
  }

  async recordViewerActivity(matchId: string, at: Date = new Date()): Promise<void> {
    if (matchId === this.match.id) {
      this.control.lastViewerAt = at;
    }
  }

  async commitNextDelivery(
    matchId: string,
    ownerId: string,
    outcome: DeliveryOutcome,
  ): Promise<CommitDeliveryResult | null> {
    if (this.failNextCommit) {
      this.failNextCommit = false;
      throw new Error('Simulated PostgreSQL write failure');
    }

    if (
      matchId !== this.match.id ||
      this.control.leaseOwner !== ownerId ||
      !this.control.isRunning ||
      this.match.status === 'completed'
    ) {
      return null;
    }

    const activeNo = (this.match.currentInnings === 2 ? 2 : 1) as 1 | 2;
    const inn = this.innings.find((i) => i.number === activeNo)!;
    const bat = this.players.filter((p) => p.teamCode === inn.battingTeamCode);
    const bowl = this.players.filter((p) => p.teamCode === inn.bowlingTeamCode);
    const playersById = new Map(this.players.map((p) => [p.id, p]));
    const innDel = this.deliveries.filter((d) => d.inningsId === inn.id);
    const crease = deriveActiveCrease(bat, bowl, innDel);
    const overNo = Math.floor(inn.legalBalls / 6) + 1;
    const existingRuns = innDel
      .filter((d) => d.overNumber === overNo)
      .reduce((sum, d) => sum + d.totalRuns, 0);

    const applied = applyDelivery(
      {
        number: activeNo,
        battingTeamCode: inn.battingTeamCode,
        bowlingTeamCode: inn.bowlingTeamCode,
        totalRuns: inn.totalRuns,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        extrasWide: inn.extrasWide,
        extrasNoBall: inn.extrasNoBall,
        extrasBye: inn.extrasBye,
        extrasLegBye: inn.extrasLegBye,
        maxOvers: this.match.maxOvers,
        target: this.match.target,
        strikerId: crease.strikerId,
        nonStrikerId: crease.nonStrikerId,
        bowlerId: crease.bowlerId,
        lastBowlerId: crease.lastBowlerId,
        battingOrder: bat.map((p) => p.id),
        bowlingRotation: getBowlingRotation(bowl),
        dismissedIds: crease.dismissedIds,
      },
      this.match.lastSeq + 1,
      outcome,
      existingRuns,
    );

    const row: PersistedDeliveryLike = {
      id: `${matchId}:${applied.seq}`,
      matchId,
      inningsId: inn.id,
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
      createdAt: new Date(),
    };
    this.deliveries.push(row);

    inn.totalRuns = applied.snapshotRuns;
    inn.wickets = applied.snapshotWickets;
    inn.legalBalls = applied.snapshotLegalBalls;
    inn.extrasWide += applied.extrasWideDelta;
    inn.extrasNoBall += applied.extrasNoBallDelta;
    inn.extrasBye += applied.extrasByeDelta;
    inn.extrasLegBye += applied.extrasLegByeDelta;
    inn.status = applied.inningsEnded ? 'completed' : 'in_progress';

    const prevStatus = this.match.status;
    const prevInnings = this.match.currentInnings;
    if (applied.matchEnded) {
      this.match.status = 'completed';
      this.match.resultSummary = applied.resultSummary;
    } else if (activeNo === 1 && applied.inningsEnded) {
      this.match.status = 'innings_break';
      this.match.currentInnings = 2;
      this.match.target = applied.targetSet;
      this.innings[1]!.status = 'in_progress';
    } else {
      this.match.status = 'live';
    }
    this.match.lastSeq = applied.seq;
    this.match.updatedAt = new Date();

    const shouldReportPartial = applied.inningsEnded && !applied.overCompleted;
    const overRuns = shouldReportPartial
      ? existingRuns + applied.totalRuns
      : applied.completedOverRuns;

    return {
      ball: toBallEvent(row, playersById),
      matchStatus: this.match.status as MatchStatus,
      currentInnings: this.match.currentInnings as 1 | 2,
      target: this.match.target,
      resultSummary: this.match.resultSummary,
      statusChanged:
        this.match.status !== prevStatus ||
        this.match.currentInnings !== prevInnings,
      overCompleted: applied.overCompleted || shouldReportPartial,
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
    };
  }
}

describe('Stage 3 — Simulator lease, persist-before-broadcast, REST & WS replay', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('enforces single active simulator under concurrent start requests and supports crash recovery', async () => {
    const repo = new InMemoryMatchRepository();
    const bus = new InMemoryEventBus();
    const simA = new SimulationManager(repo, bus, { ownerId: 'sim-a', leaseTtlMs: 10_000 });
    const simB = new SimulationManager(repo, bus, { ownerId: 'sim-b', leaseTtlMs: 10_000 });
    cleanups.push(() => simA.shutdown(), () => simB.shutdown(), () => bus.close());

    const results = await Promise.allSettled([
      simA.start('demo', { mode: 'MANUAL', intervalMs: 2500 }),
      simB.start('demo', { mode: 'MANUAL', intervalMs: 2500 }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(LeaseConflictError);

    // Simulate owning process crash -> lease expires -> B reclaims cleanly
    repo.expireLeaseNow();
    const reclaimed = await simB.start('demo', { mode: 'MANUAL', intervalMs: 2500 });
    expect(reclaimed.leaseOwner).toBe('sim-b');
  });

  it('emits ZERO events when persistence fails (DEC-03 persist-before-broadcast)', async () => {
    const repo = new InMemoryMatchRepository();
    const bus = new InMemoryEventBus();
    const sim = new SimulationManager(repo, bus, {
      ownerId: 'sim-tx',
      outcomeGenerator: () => ({
        batterRuns: 4,
        extraType: 'none',
        extraRuns: 0,
        isWicket: false,
        wicketType: null,
      }),
    });
    cleanups.push(() => sim.shutdown(), () => bus.close());

    const published: RealtimeEvent[] = [];
    await bus.subscribe(getMatchChannel('demo'), (e) => published.push(e));

    await sim.start('demo', { mode: 'MANUAL', intervalMs: 2500 });
    repo.failNextCommit = true;

    const okFailed = await sim.tick('demo');
    expect(okFailed).toBe(false);
    expect(published).toHaveLength(0);

    const okSucceeded = await sim.tick('demo');
    expect(okSucceeded).toBe(true);
    expect(published.some((e) => e.type === 'ball' && e.seq === 1)).toBe(true);
  });

  it('keeps seq monotonic across innings 1 -> innings 2 -> match completed', async () => {
    const repo = new InMemoryMatchRepository();
    repo.setMaxOvers(1);
    const bus = new InMemoryEventBus();
    const sim = new SimulationManager(repo, bus, {
      ownerId: 'sim-full',
      outcomeGenerator: () => ({
        batterRuns: 1,
        extraType: 'none',
        extraRuns: 0,
        isWicket: false,
        wicketType: null,
      }),
    });
    cleanups.push(() => sim.shutdown(), () => bus.close());

    const balls: BallEvent[] = [];
    await bus.subscribe(getMatchChannel('demo'), (e) => {
      if (e.type === 'ball') balls.push(e);
    });

    await sim.start('demo', { mode: 'MANUAL', intervalMs: 2500 });
    for (let i = 0; i < 12; i++) {
      const ok = await sim.tick('demo');
      expect(ok).toBe(true);
    }

    expect(balls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(balls[5]!.innings).toBe(1);
    expect(balls[6]!.innings).toBe(2);

    const detail = await repo.getMatchDetail('demo', 0);
    expect(detail?.match.status).toBe('completed');
    expect(detail?.match.resultSummary).toBe('Match tied');
  });

  it('starts on viewer connect in AUTO mode, ignores viewers in MANUAL, and stops after idle TTL', async () => {
    const repo = new InMemoryMatchRepository();
    const bus = new InMemoryEventBus();
    const sim = new SimulationManager(repo, bus, {
      ownerId: 'sim-auto',
      autoIdleStopMs: 20 * 60 * 1000,
    });
    cleanups.push(() => sim.shutdown(), () => bus.close());

    // MANUAL mode must NOT start on viewer connect
    await sim.handleViewerConnect('demo', 1);
    expect((await repo.getSimulationControl('demo'))?.isRunning).toBe(false);

    // Switch to AUTO -> starts on first viewer
    repo.setModeDirect('AUTO');
    await sim.handleViewerConnect('demo', 1);
    expect((await repo.getSimulationControl('demo'))?.isRunning).toBe(true);

    // Disconnect -> still running before 20 minutes
    sim.handleViewerDisconnect('demo', 0);
    const notYet = await sim.checkAutoIdleStops(Date.now() + 5 * 60 * 1000);
    expect(notYet).toEqual([]);
    expect((await repo.getSimulationControl('demo'))?.isRunning).toBe(true);

    // After 20 minutes -> stops cleanly
    const stopped = await sim.checkAutoIdleStops(Date.now() + 21 * 60 * 1000);
    expect(stopped).toEqual(['demo']);
    expect((await repo.getSimulationControl('demo'))?.isRunning).toBe(false);
  });

  it('serves REST contracts and replays ordered deduplicated frames over raw /ws', async () => {
    const repo = new InMemoryMatchRepository();
    const bus = new InMemoryEventBus();
    const sim = new SimulationManager(repo, bus, {
      ownerId: 'sim-server',
      outcomeGenerator: () => ({
        batterRuns: 2,
        extraType: 'none',
        extraRuns: 0,
        isWicket: false,
        wicketType: null,
      }),
    });

    const ctx = createAppServer({
      repo,
      eventBus: bus,
      simulator: sim,
      checkDatabase: async () => 'connected',
      valkeyConfigured: false,
    });
    await new Promise<void>((res) => ctx.server.listen(0, '127.0.0.1', res));
    const port = (ctx.server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    cleanups.push(() => ctx.close());

    // Health
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    expect(health).toEqual({
      status: 'ok',
      database: 'connected',
      valkey: 'unconfigured',
    });

    // Matches list & 404
    const list = (await fetch(`${baseUrl}/api/matches`).then((r) =>
      r.json(),
    )) as MatchListResponse;
    expect(list.matches).toHaveLength(1);
    expect(list.matches[0]!.id).toBe('demo');
    expect((await fetch(`${baseUrl}/api/matches/missing`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/api/matches/demo/balls?since=-1`)).status).toBe(400);

    // Simulate validation & start
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'invalid' }),
        })
      ).status,
    ).toBe(400);

    const simRes = (await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start', mode: 'MANUAL', intervalMs: 2500 }),
    }).then((r) => r.json())) as SimulationStatus;
    expect(simRes.isRunning).toBe(true);

    // Commit balls 1, 2, 3
    await sim.tick('demo');
    await sim.tick('demo');
    await sim.tick('demo');

    const replay = (await fetch(`${baseUrl}/api/matches/demo/balls?since=1`).then(
      (r) => r.json(),
    )) as BallsReplayResponse;
    expect(replay.balls.map((b) => b.seq)).toEqual([2, 3]);

    // Invalid WS connection closes with 1008
    const invalidCloseCode = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=nope&since=0`);
      ws.on('close', (code) => resolve(code));
    });
    expect(invalidCloseCode).toBe(1008);

    // Race test: delay DB replay so ball 4 commits & broadcasts WHILE replay of [2, 3] is in flight
    repo.replayDelayMs = 80;
    const receivedSeqs: number[] = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=1`);
      ws.on('open', () => {
        // Trigger ball 4 & 5 mid-replay
        setTimeout(() => {
          void sim.tick('demo').then(() => sim.tick('demo'));
        }, 15);
      });
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as RealtimeEvent;
        if (msg.type === 'ball') {
          receivedSeqs.push(msg.seq);
          if (receivedSeqs.length === 4) {
            ws.close();
          }
        }
      });
      ws.on('close', () => resolve());
      ws.on('error', reject);
    });

    // Zero gaps, zero duplicates, strictly ordered
    expect(receivedSeqs).toEqual([2, 3, 4, 5]);
    repo.replayDelayMs = 0;

    // Scorecard endpoint matches 5 balls (10 runs, 0.5 overs)
    const scorecard = (await fetch(`${baseUrl}/api/matches/demo/scorecard`).then((r) =>
      r.json(),
    )) as MatchDetailResponse;
    expect(scorecard.innings[0]!.score.runs).toBe(10);
    expect(scorecard.innings[0]!.score.overs).toBe('0.5');
  });
});
