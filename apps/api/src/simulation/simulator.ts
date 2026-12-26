import { randomUUID } from 'node:crypto';
import type { SimulationMode, SimulationStatus } from '@krikbuzz/shared';
import { generateDeliveryOutcome, type DeliveryOutcome } from '../domain/cricket.js';
import { getMatchChannel, type EventBus } from '../realtime/pubsub.js';
import type { QueuedCommentaryDelivery } from '../ai/commentary-worker.js';
import type {
  MatchRepository,
  SimulationControlRow,
} from '../services/match-repository.js';

export const DEFAULT_LEASE_TTL_MS = 15_000;
export const DEFAULT_LEASE_RENEW_MS = 5_000;
export const DEFAULT_AUTO_IDLE_STOP_MS = 20 * 60 * 1000; // 20 minutes
export const DEFAULT_INTERVAL_MS = 2_999;

export class LeaseConflictError extends Error {
  constructor(matchId: string) {
    super(`Another simulator instance already holds the lease for match '${matchId}'.`);
    this.name = 'LeaseConflictError';
  }
}

export class MatchNotFoundError extends Error {
  constructor(matchId: string) {
    super(`Match '${matchId}' not found.`);
    this.name = 'MatchNotFoundError';
  }
}

export type SimulationManagerOptions = {
  ownerId?: string;
  leaseTtlMs?: number;
  leaseRenewMs?: number;
  autoIdleStopMs?: number;
  /** When > 0, completed demo matches auto-reset & restart after this delay in ALWAYS/active-AUTO mode. */
  autoResetDelayMs?: number;
  outcomeGenerator?: () => DeliveryOutcome;
  onDeliveryCommitted?: (matchId: string, seq: number) => void;
  onBallCommitted?: (delivery: QueuedCommentaryDelivery) => void;
  onOverCompleted?: (
    matchId: string,
    innings: number,
    over: number,
    actualRuns: number,
  ) => Promise<void>;
};

type ActiveLoop = {
  timer: NodeJS.Timeout;
  renewTimer: NodeJS.Timeout;
  intervalMs: number;
  tickInFlight: boolean;
};

export class SimulationManager {
  readonly ownerId: string;
  private readonly leaseTtlMs: number;
  private readonly leaseRenewMs: number;
  private readonly autoIdleStopMs: number;
  private readonly autoResetDelayMs: number;
  private readonly outcomeGenerator: () => DeliveryOutcome;
  private readonly hasCustomOutcomeGenerator: boolean;
  private readonly onDeliveryCommitted?: (matchId: string, seq: number) => void;
  private readonly onBallCommitted?: (delivery: QueuedCommentaryDelivery) => void;
  private readonly onOverCompleted?: (
    matchId: string,
    innings: number,
    over: number,
    actualRuns: number,
  ) => Promise<void>;

  private readonly loops = new Map<string, ActiveLoop>();
  private readonly viewerCounts = new Map<string, number>();
  private readonly lastZeroViewerAt = new Map<string, number>();
  private readonly autoResetTimers = new Map<string, NodeJS.Timeout>();
  private idleCheckTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly repo: MatchRepository,
    private readonly eventBus: EventBus,
    options: SimulationManagerOptions = {},
  ) {
    this.ownerId = options.ownerId ?? `sim-${randomUUID()}`;
    this.leaseTtlMs = options.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
    this.leaseRenewMs = options.leaseRenewMs ?? DEFAULT_LEASE_RENEW_MS;
    this.autoIdleStopMs = options.autoIdleStopMs ?? DEFAULT_AUTO_IDLE_STOP_MS;
    this.autoResetDelayMs = Math.max(0, options.autoResetDelayMs ?? 0);
    this.outcomeGenerator = options.outcomeGenerator ?? generateDeliveryOutcome;
    this.hasCustomOutcomeGenerator = Boolean(options.outcomeGenerator);
    this.onDeliveryCommitted = options.onDeliveryCommitted;
    this.onBallCommitted = options.onBallCommitted;
    this.onOverCompleted = options.onOverCompleted;

    this.idleCheckTimer = setInterval(() => {
      void this.checkAutoIdleStops();
    }, 15_000);
    this.idleCheckTimer.unref();
  }

  getActiveViewerCount(matchId: string): number {
    return this.viewerCounts.get(matchId) ?? 0;
  }

  async bootstrapAlwaysModeMatches(): Promise<void> {
    try {
      const controls = await this.repo.listAllSimulationControls();
      for (const ctrl of controls) {
        if (ctrl.mode === 'ALWAYS') {
          try {
            await this.start(ctrl.matchId, {
              mode: 'ALWAYS',
              intervalMs: ctrl.intervalMs,
            });
          } catch (err) {
            if (!(err instanceof LeaseConflictError)) {
              console.error(`Failed to auto-start ALWAYS match ${ctrl.matchId}:`, err);
            }
          }
        }
      }
    } catch {
      // DB might not be ready yet during dev startup
    }
  }

  async handleViewerConnect(matchId: string, activeCount: number): Promise<void> {
    this.viewerCounts.set(matchId, activeCount);
    this.lastZeroViewerAt.delete(matchId);

    try {
      await this.repo.recordViewerActivity(matchId);
      const ctrl = await this.repo.getSimulationControl(matchId);
      if (ctrl?.mode === 'AUTO' && !this.loops.has(matchId)) {
        const detail = await this.repo.getMatchDetail(matchId, activeCount);
        if (detail?.match.status === 'completed') {
          if (this.autoResetDelayMs > 0 && this.repo.resetMatch) {
            this.scheduleAutoReset(matchId);
          }
          return;
        }
        try {
          await this.start(matchId, {
            mode: 'AUTO',
            intervalMs: ctrl.intervalMs,
          });
        } catch (err) {
          if (!(err instanceof LeaseConflictError)) {
            console.error(`AUTO start failed for ${matchId}:`, err);
          }
        }
      }
    } catch {
      // Viewer tracking should never crash WebSocket connections
    }
  }

  handleViewerDisconnect(matchId: string, activeCount: number): void {
    this.viewerCounts.set(matchId, activeCount);
    if (activeCount <= 0) {
      this.lastZeroViewerAt.set(matchId, Date.now());
    }
  }

  async checkAutoIdleStops(nowMs: number = Date.now()): Promise<string[]> {
    const stopped: string[] = [];

    for (const [matchId] of this.loops) {
      const viewers = this.viewerCounts.get(matchId) ?? 0;
      if (viewers > 0) continue;

      const ctrl = await this.repo.getSimulationControl(matchId);
      if (!ctrl || ctrl.mode !== 'AUTO') continue;

      const idleSince =
        this.lastZeroViewerAt.get(matchId) ??
        ctrl.lastViewerAt?.getTime() ??
        ctrl.startedAt?.getTime();

      const idleThresholdMs = ctrl.autoIdleStopMs ?? this.autoIdleStopMs;
      if (idleSince !== undefined && nowMs - idleSince >= idleThresholdMs) {
        await this.stop(matchId);
        stopped.push(matchId);
      }
    }

    return stopped;
  }

  async start(
    matchId: string,
    options: { mode?: SimulationMode; intervalMs?: number } = {},
  ): Promise<SimulationStatus> {
    const exists = await this.repo.matchExists(matchId);
    if (!exists) {
      throw new MatchNotFoundError(matchId);
    }

    // Avoid acquiring a phantom `isRunning: true` lease on an already-completed match
    const existingDetail = await this.repo.getMatchDetail(
      matchId,
      this.getActiveViewerCount(matchId),
    );
    if (existingDetail?.match.status === 'completed') {
      const ctrl = await this.repo.releaseLease(matchId, this.ownerId);
      const currentCtrl = ctrl ?? (await this.repo.getSimulationControl(matchId));
      const effectiveMode = options.mode ?? currentCtrl?.mode;
      if (
        this.autoResetDelayMs > 0 &&
        this.repo.resetMatch &&
        (effectiveMode === 'ALWAYS' ||
          (effectiveMode === 'AUTO' && this.getActiveViewerCount(matchId) > 0))
      ) {
        this.scheduleAutoReset(matchId);
      }
      if (currentCtrl && options.mode) {
        const updated = await this.repo.updateSimulationSettings(matchId, {
          mode: options.mode,
          intervalMs: options.intervalMs,
        });
        if (updated) return this.toStatus(updated, existingDetail.match.lastSeq);
      }
      if (currentCtrl) return this.toStatus(currentCtrl, existingDetail.match.lastSeq);
    }

    this.clearAutoReset(matchId);
    const acquired = await this.repo.acquireLease(
      matchId,
      this.ownerId,
      this.leaseTtlMs,
      options,
    );

    if (!acquired) {
      throw new LeaseConflictError(matchId);
    }

    this.startLoop(matchId, acquired.intervalMs);
    return this.toStatus(acquired, existingDetail?.match.lastSeq ?? 0);
  }

  async stop(matchId: string, options?: { lastError?: string | null }): Promise<SimulationStatus> {
    this.clearAutoReset(matchId);
    this.stopLoop(matchId);
    const updated = await this.repo.releaseLease(matchId, this.ownerId, {
      lastError: options?.lastError ?? null,
      force: true,
    });

    if (!updated) {
      throw new MatchNotFoundError(matchId);
    }

    const detail = await this.repo.getMatchDetail(
      matchId,
      this.getActiveViewerCount(matchId),
    );
    return this.toStatus(updated, detail?.match.lastSeq ?? 0);
  }

  async reset(matchId: string): Promise<SimulationStatus> {
    if (!this.repo.rotateMatchQueue && !this.repo.resetMatch) {
      throw new Error('Match reset is not supported by this repository.');
    }

    this.clearAutoReset(matchId);
    this.stopLoop(matchId);

    const updated = this.repo.resetMatch
      ? await this.repo.resetMatch(matchId)
      : await this.repo.rotateMatchQueue!(matchId);
    if (!updated) {
      throw new MatchNotFoundError(matchId);
    }

    await this.eventBus.publish(getMatchChannel(matchId), {
      type: 'match_status',
      matchId,
      status: 'scheduled',
      currentInnings: 1,
      target: null,
      resultSummary: null,
    });

    return this.toStatus(updated, 0);
  }

  private async rotateToNextQueuedMatch(matchId: string): Promise<SimulationStatus> {
    if (!this.repo.rotateMatchQueue) {
      return this.reset(matchId);
    }

    this.clearAutoReset(matchId);
    this.stopLoop(matchId);

    const updated = await this.repo.rotateMatchQueue(matchId);
    if (!updated) {
      throw new MatchNotFoundError(matchId);
    }

    await this.eventBus.publish(getMatchChannel(matchId), {
      type: 'match_status',
      matchId,
      status: 'scheduled',
      currentInnings: 1,
      target: null,
      resultSummary: null,
    });

    return this.toStatus(updated, 0);
  }

  private clearAutoReset(matchId: string): void {
    const timer = this.autoResetTimers.get(matchId);
    if (!timer) return;
    clearTimeout(timer);
    this.autoResetTimers.delete(matchId);
  }

  private scheduleAutoReset(matchId: string): void {
    if (this.autoResetDelayMs <= 0 || (!this.repo.rotateMatchQueue && !this.repo.resetMatch)) return;
    if (this.autoResetTimers.has(matchId)) return;

    const timer = setTimeout(() => {
      this.autoResetTimers.delete(matchId);
      void (async () => {
        try {
          const ctrl = await this.repo.getSimulationControl(matchId);
          if (!ctrl || ctrl.mode === 'MANUAL') return;
          if (
            ctrl.mode === 'AUTO' &&
            this.getActiveViewerCount(matchId) <= 0
          ) {
            return;
          }
          await this.rotateToNextQueuedMatch(matchId);
          await this.start(matchId, {
            mode: ctrl.mode,
            intervalMs: ctrl.intervalMs,
          });
        } catch (err) {
          if (!(err instanceof LeaseConflictError)) {
            console.error(`Auto-rotation failed for ${matchId}:`, err);
          }
        }
      })();
    }, this.autoResetDelayMs);
    timer.unref();
    this.autoResetTimers.set(matchId, timer);
  }

  async setMode(
    matchId: string,
    mode: SimulationMode,
    intervalMs?: number,
    autoIdleStopMs?: number,
  ): Promise<SimulationStatus> {
    const updated = await this.repo.updateSimulationSettings(matchId, {
      mode,
      intervalMs,
      autoIdleStopMs,
    });

    if (!updated) {
      throw new MatchNotFoundError(matchId);
    }

    // Restart running loop if interval changed
    if (this.loops.has(matchId) && intervalMs !== undefined) {
      this.startLoop(matchId, intervalMs);
    }

    if (mode === 'ALWAYS' && !this.loops.has(matchId)) {
      return this.start(matchId, { mode, intervalMs: updated.intervalMs });
    }

    if (mode === 'MANUAL' && this.loops.has(matchId)) {
      return this.stop(matchId);
    }

    if (mode === 'AUTO' && this.getActiveViewerCount(matchId) > 0 && !this.loops.has(matchId)) {
      return this.start(matchId, { mode, intervalMs: updated.intervalMs });
    }

    const detail = await this.repo.getMatchDetail(
      matchId,
      this.getActiveViewerCount(matchId),
    );
    return this.toStatus(updated, detail?.match.lastSeq ?? 0);
  }

  private startLoop(matchId: string, intervalMs: number): void {
    this.stopLoop(matchId);

    const safeInterval = Math.max(250, intervalMs);
    const loop: ActiveLoop = {
      intervalMs: safeInterval,
      tickInFlight: false,
      timer: setInterval(() => {
        void this.tick(matchId);
      }, safeInterval),
      renewTimer: setInterval(() => {
        void this.renew(matchId);
      }, this.leaseRenewMs),
    };
    loop.timer.unref();
    loop.renewTimer.unref();

    this.loops.set(matchId, loop);
  }

  private stopLoop(matchId: string): void {
    const loop = this.loops.get(matchId);
    if (!loop) return;
    clearInterval(loop.timer);
    clearInterval(loop.renewTimer);
    this.loops.delete(matchId);
  }

  private async renew(matchId: string): Promise<void> {
    try {
      const ok = await this.repo.renewLease(matchId, this.ownerId, this.leaseTtlMs);
      if (!ok) {
        // Lease lost to another owner — stop generating immediately
        this.stopLoop(matchId);
      }
    } catch (err) {
      console.error(`Failed to renew lease for ${matchId}:`, err);
    }
  }

  /**
   * Executes one tick following the non-negotiable pipeline:
   *   Generate → Persist (PostgreSQL tx) → Publish (Valkey/EventBus)
   * If persistence fails, ZERO events are published.
   */
  async tick(matchId: string): Promise<boolean> {
    const loop = this.loops.get(matchId);
    if (loop?.tickInFlight) return false;
    if (loop) loop.tickInFlight = true;

    try {
      const committed =
        !this.hasCustomOutcomeGenerator && this.repo.commitNextDeliveryWithContext
          ? await this.repo.commitNextDeliveryWithContext(
              matchId,
              this.ownerId,
              (context) => generateDeliveryOutcome(Math.random, context),
            )
          : await this.repo.commitNextDelivery(
              matchId,
              this.ownerId,
              this.outcomeGenerator(),
            );

      if (!committed) {
        // Match completed or lease no longer held — release lease so DB never stays falsely `isRunning: true`
        this.stopLoop(matchId);
        await this.repo.releaseLease(matchId, this.ownerId);
        return false;
      }

      const channel = getMatchChannel(matchId);

      // Persist succeeded — now publish strictly after commit
      await this.eventBus.publish(channel, committed.ball);

      if (committed.overCompleted && committed.completedOver) {
        if (this.onOverCompleted) {
          try {
            await this.onOverCompleted(
              matchId,
              committed.completedOver.innings,
              committed.completedOver.over,
              committed.completedOver.actualRuns,
            );
          } catch (err) {
            console.error(
              `Prediction settlement failed for ${matchId} inn ${committed.completedOver.innings} over ${committed.completedOver.over}:`,
              err,
            );
          }
        }

        await this.eventBus.publish(channel, {
          type: 'leaderboard_updated',
          matchId,
          innings: committed.completedOver.innings,
          over: committed.completedOver.over,
          actualRuns: committed.completedOver.actualRuns,
          actualBucket: committed.completedOver.actualBucket,
        });
      }

      if (committed.statusChanged) {
        await this.eventBus.publish(channel, {
          type: 'match_status',
          matchId,
          status: committed.matchStatus,
          currentInnings: committed.currentInnings,
          target: committed.target,
          resultSummary: committed.resultSummary,
        });
      }

      // Hook for Stage 5 async AI commentary enqueue (never blocks ball broadcast)
      this.onDeliveryCommitted?.(matchId, committed.ball.seq);
      if (this.onBallCommitted && committed.commentaryPayload) {
        try {
          this.onBallCommitted(committed.commentaryPayload);
        } catch (err) {
          console.error(`onBallCommitted hook error for ${matchId}:`, err);
        }
      }

      if (committed.matchEnded) {
        this.stopLoop(matchId);
        await this.repo.releaseLease(matchId, this.ownerId);
        const ctrl = await this.repo.getSimulationControl(matchId);
        if (
          ctrl &&
          (ctrl.mode === 'ALWAYS' ||
            (ctrl.mode === 'AUTO' && this.getActiveViewerCount(matchId) > 0))
        ) {
          this.scheduleAutoReset(matchId);
        }
      }

      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Simulation tick failed';
      console.error(`Simulation tick failed for ${matchId}:`, message);
      // Do NOT publish any event on failed commit (DEC-03).
      return false;
    } finally {
      if (loop) loop.tickInFlight = false;
    }
  }

  private toStatus(ctrl: SimulationControlRow, lastSeq: number): SimulationStatus {
    return {
      matchId: ctrl.matchId,
      mode: ctrl.mode,
      isRunning: ctrl.isRunning,
      intervalMs: ctrl.intervalMs,
      autoIdleStopMs: ctrl.autoIdleStopMs ?? this.autoIdleStopMs,
      leaseOwner: ctrl.leaseOwner,
      leaseExpiresAt: ctrl.leaseExpiresAt?.toISOString() ?? null,
      startedAt: ctrl.startedAt?.toISOString() ?? null,
      lastViewerAt: ctrl.lastViewerAt?.toISOString() ?? null,
      lastSeq,
      activeViewers: this.getActiveViewerCount(ctrl.matchId),
      lastError: ctrl.lastError,
    };
  }

  async shutdown(): Promise<void> {
    if (this.idleCheckTimer) {
      clearInterval(this.idleCheckTimer);
      this.idleCheckTimer = null;
    }
    for (const timer of this.autoResetTimers.values()) {
      clearTimeout(timer);
    }
    this.autoResetTimers.clear();
    const activeIds = [...this.loops.keys()];
    for (const matchId of activeIds) {
      this.stopLoop(matchId);
      try {
        await this.repo.releaseLease(matchId, this.ownerId);
      } catch {
        // Ignore shutdown release failures
      }
    }
  }
}
