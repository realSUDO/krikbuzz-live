import type { CommentaryEvent } from '@krikbuzz/shared';
import { getMatchChannel, type EventBus } from '../realtime/pubsub.js';
import type { AiRepository } from '../services/ai-repository.js';
import { AiSchemaError, getErrorAttempts } from './gateway.js';
import type {
  CommentaryAgent,
  CommentaryContext,
  CommentaryDeliveryInput,
} from './agents/commentary-agent.js';

const MAX_RECENT_LINES = 5;

type MatchToneMemory = {
  lastSeq: number;
  recentLines: string[];
  consecutiveDots: number;
  consecutiveBoundaries: number;
};

function getMatchPhase(over: number): CommentaryContext['phase'] {
  if (over <= 6) return 'powerplay';
  if (over <= 15) return 'middle';
  return 'death';
}

function buildStreakHint(memory: MatchToneMemory | undefined): string | undefined {
  if (!memory) return undefined;
  if (memory.consecutiveBoundaries >= 2) {
    return `${memory.consecutiveBoundaries} consecutive boundaries just hit before this batch`;
  }
  if (memory.consecutiveDots >= 3) {
    return `${memory.consecutiveDots} consecutive dot balls just bowled before this batch`;
  }
  return undefined;
}

export type QueuedCommentaryDelivery = CommentaryDeliveryInput & {
  deliveryId: string;
  matchId: string;
};

export type CommentaryWorkerOptions = {
  agent: Pick<CommentaryAgent, 'generateBatch'>;
  aiRepo: AiRepository;
  eventBus: EventBus;
  batchSize?: number;
  maxWaitMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class CommentaryWorker {
  private readonly agent: Pick<CommentaryAgent, 'generateBatch'>;
  private readonly aiRepo: AiRepository;
  private readonly eventBus: EventBus;
  private readonly batchSize: number;
  private readonly maxWaitMs: number;
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;

  private readonly queues = new Map<string, QueuedCommentaryDelivery[]>();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly inFlight = new Set<Promise<void>>();
  private readonly toneMemory = new Map<string, MatchToneMemory>();
  private stopped = false;

  constructor(options: CommentaryWorkerOptions) {
    this.agent = options.agent;
    this.aiRepo = options.aiRepo;
    this.eventBus = options.eventBus;
    this.batchSize = Math.min(10, Math.max(1, options.batchSize ?? 3));
    this.maxWaitMs = Math.max(50, options.maxWaitMs ?? 5_000);
    this.maxRetries = Math.max(0, options.maxRetries ?? 0);
    this.retryDelayMs = Math.max(0, options.retryDelayMs ?? 200);
  }

  enqueue(delivery: QueuedCommentaryDelivery): void {
    if (this.stopped) return;

    const queue = this.queues.get(delivery.matchId) ?? [];
    if (queue.some((item) => item.deliveryId === delivery.deliveryId)) {
      return;
    }
    queue.push(delivery);
    this.queues.set(delivery.matchId, queue);

    if (queue.length >= this.batchSize) {
      this.scheduleImmediateFlush(delivery.matchId);
      return;
    }

    if (!this.timers.has(delivery.matchId)) {
      const timer = setTimeout(() => {
        this.timers.delete(delivery.matchId);
        this.scheduleImmediateFlush(delivery.matchId);
      }, this.maxWaitMs);
      timer.unref();
      this.timers.set(delivery.matchId, timer);
    }
  }

  private scheduleImmediateFlush(matchId: string): void {
    const existingTimer = this.timers.get(matchId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.timers.delete(matchId);
    }

    const queue = this.queues.get(matchId);
    if (!queue || queue.length === 0) return;

    const batch = queue.splice(0, this.batchSize);
    if (queue.length === 0) {
      this.queues.delete(matchId);
    }

    const task = this.processBatch(matchId, batch).finally(() => {
      this.inFlight.delete(task);
    });
    this.inFlight.add(task);

    // If more items remain (e.g., rapid bursts), drain next batch right away
    const remaining = this.queues.get(matchId);
    if (remaining && remaining.length >= this.batchSize) {
      this.scheduleImmediateFlush(matchId);
    }
  }

  private async processBatch(
    matchId: string,
    rawBatch: QueuedCommentaryDelivery[],
  ): Promise<void> {
    if (rawBatch.length === 0) return;

    let jobId: string | null = null;
    let attempts = 0;

    try {
      const existing = await this.aiRepo.getCommentaryForDeliveries(
        rawBatch.map((d) => d.deliveryId),
      );
      const batch = rawBatch.filter((d) => !existing.has(d.deliveryId));
      if (batch.length === 0) return;

      jobId = await this.aiRepo.createJob({
        matchId,
        kind: 'commentary_batch',
        payload: {
          deliveryIds: batch.map((d) => d.deliveryId),
          seqs: batch.map((d) => d.seq),
          batchSize: batch.length,
        },
      });

      const agentInput: CommentaryDeliveryInput[] = batch.map((item) => {
        const { deliveryId: _deliveryId, matchId: _matchId, ...delivery } = item;
        void _deliveryId;
        void _matchId;
        return delivery;
      });

      const existingMemory = this.toneMemory.get(matchId);
      const firstSeq = batch[0]?.seq ?? 0;
      const activeMemory =
        existingMemory && firstSeq > existingMemory.lastSeq
          ? existingMemory
          : undefined;
      const latestOver = batch[batch.length - 1]?.over ?? 1;
      const context: CommentaryContext = {
        phase: getMatchPhase(latestOver),
        ...(activeMemory?.recentLines.length
          ? { recentLines: activeMemory.recentLines }
          : {}),
        ...(buildStreakHint(activeMemory)
          ? { streakHint: buildStreakHint(activeMemory) }
          : {}),
      };

      let lastErr: unknown;
      let result: Awaited<ReturnType<CommentaryAgent['generateBatch']>> | null =
        null;

      for (let retry = 0; retry <= this.maxRetries; retry++) {
        attempts += 1;
        await this.aiRepo.markJobRunning(jobId, attempts);
        try {
          result = await this.agent.generateBatch(agentInput, context);
          break;
        } catch (err) {
          lastErr = err;
          if (retry < this.maxRetries && this.retryDelayMs > 0) {
            await sleep(this.retryDelayMs * (retry + 1));
          }
        }
      }

      if (!result && agentInput.length > 1 && lastErr instanceof AiSchemaError) {
        // Small fast models occasionally drop items from a multi-ball JSON array;
        // fall back to 1-ball calls so deliveries still get commentary instead of failing the batch.
        const singleCommentaries: Array<{ seq: number; line: string }> = [];
        let totalIn = 0;
        let totalCached = 0;
        let totalOut = 0;
        let totalReasoning = 0;
        let totalCost = 0;
        let totalLatency = 0;
        let totalAttempts = 0;
        let modelUsed = '';
        let lastFinishReason: string | null = null;

        for (const single of agentInput) {
          try {
            const singleRes = await this.agent.generateBatch([single], context);
            totalAttempts += Math.max(1, singleRes.attempts ?? 1);
            totalIn += singleRes.inputTokens;
            totalCached += singleRes.cachedInputTokens;
            totalOut += singleRes.outputTokens;
            totalReasoning += singleRes.reasoningTokens;
            totalCost += singleRes.estimatedCostUsd;
            totalLatency += singleRes.latencyMs;
            if (!modelUsed) modelUsed = singleRes.model;
            lastFinishReason = singleRes.finishReason;
            singleCommentaries.push(...singleRes.data.commentaries);
          } catch {
            // Skip individual failed delivery without dropping the rest of the batch
          }
        }

        if (singleCommentaries.length > 0) {
          result = {
            data: { commentaries: singleCommentaries },
            model: modelUsed || 'fallback-single',
            inputTokens: totalIn,
            cachedInputTokens: totalCached,
            outputTokens: totalOut,
            reasoningTokens: totalReasoning,
            estimatedCostUsd: totalCost,
            attempts: Math.max(attempts, totalAttempts),
            latencyMs: totalLatency,
            finishReason: lastFinishReason,
            rawUsage: {},
          };
        }
      }

      if (!result) {
        throw lastErr instanceof Error
          ? lastErr
          : new Error('Commentary batch generation failed');
      }

      const bySeq = new Map(batch.map((d) => [d.seq, d.deliveryId]));
      const itemsToSave = result.data.commentaries
        .map((c) => {
          const deliveryId = bySeq.get(c.seq);
          if (!deliveryId) return null;
          return { deliveryId, seq: c.seq, line: c.line };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const inserted = await this.aiRepo.saveCommentaryBatch(
        matchId,
        result.model,
        itemsToSave,
      );

      await this.aiRepo.completeJob(jobId, {
        model: result.model,
        inputTokens: result.inputTokens,
        cachedInputTokens: result.cachedInputTokens,
        outputTokens: result.outputTokens,
        estimatedCostUsd: result.estimatedCostUsd,
        attempts: Math.max(attempts, result.attempts ?? attempts),
        latencyMs: result.latencyMs,
      });

      const channel = getMatchChannel(matchId);
      for (const row of inserted) {
        const event: CommentaryEvent = {
          type: 'commentary',
          matchId,
          seq: row.seq,
          line: row.line,
        };
        await this.eventBus.publish(channel, event);
      }

      // Advance per-match anti-repetition & streak memory strictly from committed deliveries
      const nextMemory: MatchToneMemory = {
        lastSeq: activeMemory?.lastSeq ?? 0,
        recentLines: [...(activeMemory?.recentLines ?? [])],
        consecutiveDots: activeMemory?.consecutiveDots ?? 0,
        consecutiveBoundaries: activeMemory?.consecutiveBoundaries ?? 0,
      };
      const sortedBatch = [...batch].sort((a, b) => a.seq - b.seq);
      const insertedLineBySeq = new Map(inserted.map((r) => [r.seq, r.line]));
      for (const delivery of sortedBatch) {
        nextMemory.lastSeq = Math.max(nextMemory.lastSeq, delivery.seq);
        if (delivery.totalRuns === 0 && !delivery.isWicket) {
          nextMemory.consecutiveDots += 1;
          nextMemory.consecutiveBoundaries = 0;
        } else if (delivery.batterRuns >= 4 && !delivery.isWicket) {
          nextMemory.consecutiveBoundaries += 1;
          nextMemory.consecutiveDots = 0;
        } else {
          nextMemory.consecutiveDots = 0;
          nextMemory.consecutiveBoundaries = 0;
        }
        const savedLine = insertedLineBySeq.get(delivery.seq);
        if (savedLine) {
          nextMemory.recentLines.push(savedLine);
        }
      }
      if (nextMemory.recentLines.length > MAX_RECENT_LINES) {
        nextMemory.recentLines = nextMemory.recentLines.slice(-MAX_RECENT_LINES);
      }
      this.toneMemory.set(matchId, nextMemory);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Commentary worker failure';
      console.error(`Commentary worker error for ${matchId}:`, message);
      if (jobId) {
        try {
          await this.aiRepo.failJob(jobId, {
            errorMessage: message,
            attempts: Math.max(attempts, getErrorAttempts(err, attempts)),
          });
        } catch (dbErr) {
          console.error('Failed to mark commentary job failed:', dbErr);
        }
      }
    }
  }

  async flushAll(): Promise<void> {
    const matchIds = [...this.queues.keys()];
    for (const matchId of matchIds) {
      while ((this.queues.get(matchId)?.length ?? 0) > 0) {
        this.scheduleImmediateFlush(matchId);
      }
    }
    await Promise.allSettled([...this.inFlight]);
  }

  async shutdown(): Promise<void> {
    this.stopped = true;
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.queues.clear();
    this.toneMemory.clear();
    await Promise.allSettled([...this.inFlight]);
  }
}
