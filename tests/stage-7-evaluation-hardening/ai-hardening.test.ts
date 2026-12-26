import { describe, expect, it } from 'vitest';
import type {
  BallEvent,
  BoundedMatchContext,
  CommentaryEvent,
  RealtimeEvent,
} from '@krikbuzz/shared';
import {
  CommentaryWorker,
  type QueuedCommentaryDelivery,
} from '../../apps/api/src/ai/commentary-worker.js';
import { getMatchChannel, InMemoryEventBus } from '../../apps/api/src/realtime/pubsub.js';
import type {
  AiRepository,
  CompleteAiJobInput,
  CreateAiJobInput,
  FailAiJobInput,
  SaveCommentaryItem,
} from '../../apps/api/src/services/ai-repository.js';
import { SimulationManager } from '../../apps/api/src/simulation/simulator.js';
import type {
  CommitDeliveryResult,
  MatchRepository,
  SimulationControlRow,
} from '../../apps/api/src/services/match-repository.js';

function makeQueuedDelivery(seq: number, matchId = 'demo'): QueuedCommentaryDelivery {
  return {
    deliveryId: `${matchId}:${seq}`,
    matchId,
    seq,
    innings: 1,
    over: 1,
    ballInOver: seq,
    isLegal: true,
    batter: 'Rohit Sharma',
    nonStriker: 'Yashasvi Jaiswal',
    bowler: 'Mitchell Starc',
    batterRuns: 4,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 4,
    isWicket: false,
    wicketType: null,
    displayLabel: '4',
    scoreRuns: seq * 4,
    scoreWickets: 0,
    overs: `0.${seq}`,
  };
}

function makeBallEvent(seq: number): BallEvent {
  return {
    type: 'ball',
    seq,
    innings: 1,
    over: 1,
    ballInOver: seq,
    isLegal: true,
    batterRuns: 4,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 4,
    isWicket: false,
    wicketType: null,
    displayLabel: '4',
    striker: 'Rohit Sharma',
    nonStriker: 'Yashasvi Jaiswal',
    bowler: 'Mitchell Starc',
    score: { runs: seq * 4, wickets: 0, overs: `0.${seq}`, runRate: 24 },
    commentary: null,
    createdAt: new Date().toISOString(),
  };
}

class TrackingAiRepo implements AiRepository {
  public readonly commentary = new Map<string, { seq: number; line: string }>();
  public readonly jobs = new Map<
    string,
    {
      id: string;
      status: 'queued' | 'running' | 'completed' | 'failed';
      inputTokens: number;
      cachedInputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number;
      attempts: number;
      errorMessage: string | null;
    }
  >();
  private nextJob = 1;

  async getCommentaryForDeliveries(deliveryIds: string[]) {
    const out = new Map<string, string>();
    for (const id of deliveryIds) {
      const row = this.commentary.get(id);
      if (row) out.set(id, row.line);
    }
    return out;
  }

  async getPendingCommentaryDeliveries() {
    return [];
  }

  async saveCommentaryBatch(
    _matchId: string,
    _model: string,
    items: SaveCommentaryItem[],
  ) {
    const inserted: Array<{ seq: number; line: string; deliveryId: string }> = [];
    for (const item of items) {
      // Mirrors UNIQUE(delivery_id) in PostgreSQL
      if (this.commentary.has(item.deliveryId)) continue;
      this.commentary.set(item.deliveryId, { seq: item.seq, line: item.line });
      inserted.push({ ...item });
    }
    return inserted;
  }

  async createJob(input: CreateAiJobInput) {
    const id = `job_${this.nextJob++}`;
    void input;
    this.jobs.set(id, {
      id,
      status: 'queued',
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      attempts: 0,
      errorMessage: null,
    });
    return id;
  }

  async markJobRunning(jobId: string, attempts = 1) {
    const job = this.jobs.get(jobId);
    if (job) {
      job.status = 'running';
      job.attempts = attempts;
    }
  }

  async completeJob(jobId: string, metrics: CompleteAiJobInput) {
    const job = this.jobs.get(jobId);
    if (job) {
      job.status = 'completed';
      job.inputTokens = metrics.inputTokens;
      job.cachedInputTokens = metrics.cachedInputTokens ?? 0;
      job.outputTokens = metrics.outputTokens;
      job.estimatedCostUsd = metrics.estimatedCostUsd;
      job.attempts = metrics.attempts;
    }
  }

  async failJob(jobId: string, error: FailAiJobInput) {
    const job = this.jobs.get(jobId);
    if (job) {
      job.status = 'failed';
      job.errorMessage = error.errorMessage;
      job.attempts = error.attempts;
    }
  }

  async getBoundedMatchContext(): Promise<BoundedMatchContext | null> {
    return null;
  }

  async getMatchAiTelemetry() {
    let queued = 0;
    let completed = 0;
    let failed = 0;
    let inputTokens = 0;
    let cachedInputTokens = 0;
    let outputTokens = 0;
    let estimatedCostUsd = 0;
    for (const j of this.jobs.values()) {
      if (j.status === 'queued' || j.status === 'running') queued += 1;
      else if (j.status === 'completed') completed += 1;
      else failed += 1;
      inputTokens += j.inputTokens;
      cachedInputTokens += j.cachedInputTokens;
      outputTokens += j.outputTokens;
      estimatedCostUsd += j.estimatedCostUsd;
    }
    return {
      queued,
      completed,
      failed,
      inputTokens,
      cachedInputTokens,
      outputTokens,
      estimatedCostUsd,
    };
  }
}

describe('Stage 7 (S7-D) — AI Hardening, Deduplication & Non-Blocking Isolation', () => {
  it('prevents duplicate commentary generation and sums exact token/cost telemetry across jobs', async () => {
    const aiRepo = new TrackingAiRepo();
    const bus = new InMemoryEventBus();
    const events: CommentaryEvent[] = [];
    await bus.subscribe(getMatchChannel('demo'), (evt) => {
      if (evt.type === 'commentary') events.push(evt);
    });

    let generateCalls = 0;
    const worker = new CommentaryWorker({
      aiRepo,
      eventBus: bus,
      batchSize: 3,
      maxWaitMs: 5_000,
      agent: {
        async generateBatch(deliveries) {
          generateCalls += 1;
          return {
            data: {
              commentaries: deliveries.map((d) => ({
                seq: d.seq,
                line: `Ball ${d.seq}: ${d.displayLabel} runs.`,
              })),
            },
            model: 'eval/model-a',
            inputTokens: 150,
            cachedInputTokens: 30,
            outputTokens: 60,
            estimatedCostUsd: 0.00025,
            attempts: 1,
            latencyMs: 40,
          };
        },
      },
    });

    // Enqueue 1, 2, 3 (plus duplicate seq 2 while queued)
    worker.enqueue(makeQueuedDelivery(1));
    worker.enqueue(makeQueuedDelivery(2));
    worker.enqueue(makeQueuedDelivery(2));
    worker.enqueue(makeQueuedDelivery(3));
    await worker.flushAll();

    // Re-enqueue already-persisted deliveries -> must NOT invoke agent again
    worker.enqueue(makeQueuedDelivery(1));
    worker.enqueue(makeQueuedDelivery(2));
    worker.enqueue(makeQueuedDelivery(3));
    await worker.flushAll();
    await worker.shutdown();

    expect(generateCalls).toBe(1);
    expect(aiRepo.commentary.size).toBe(3);
    expect(events.map((e) => e.seq)).toEqual([1, 2, 3]);

    const telemetry = await aiRepo.getMatchAiTelemetry();
    expect(telemetry.completed).toBe(1);
    expect(telemetry.failed).toBe(0);
    expect(telemetry.inputTokens).toBe(150);
    expect(telemetry.cachedInputTokens).toBe(30);
    expect(telemetry.outputTokens).toBe(60);
    expect(telemetry.estimatedCostUsd).toBeCloseTo(0.00025, 6);
  });

  it('never blocks live ball broadcasts when AI commentary hangs for 5 seconds', async () => {
    const aiRepo = new TrackingAiRepo();
    const bus = new InMemoryEventBus();
    const receivedBalls: Array<{ seq: number; at: number }> = [];
    await bus.subscribe(getMatchChannel('demo'), (evt: RealtimeEvent) => {
      if (evt.type === 'ball') {
        receivedBalls.push({ seq: evt.seq, at: performance.now() });
      }
    });

    const releaseSlowAi: Array<() => void> = [];
    const worker = new CommentaryWorker({
      aiRepo,
      eventBus: bus,
      batchSize: 1,
      maxWaitMs: 5_000,
      agent: {
        async generateBatch(deliveries) {
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 5_000);
            releaseSlowAi.push(() => {
              clearTimeout(t);
              resolve();
            });
          });
          return {
            data: {
              commentaries: deliveries.map((d) => ({
                seq: d.seq,
                line: `Delayed ball ${d.seq}`,
              })),
            },
            model: 'slow/model',
            inputTokens: 10,
            cachedInputTokens: 0,
            outputTokens: 10,
            estimatedCostUsd: 0.00001,
            attempts: 1,
            latencyMs: 5_000,
          };
        },
      },
    });

    let control: SimulationControlRow = {
      matchId: 'demo',
      mode: 'MANUAL',
      isRunning: false,
      intervalMs: 250,
      autoIdleStopMs: 300_000,
      leaseOwner: null,
      leaseExpiresAt: null,
      startedAt: null,
      lastViewerAt: null,
      lastError: null,
    };
    let nextSeq = 0;

    const repo = {
      async matchExists() {
        return true;
      },
      async getMatchDetail() {
        return { match: { id: 'demo', status: 'live' } };
      },
      async getSimulationControl() {
        return control;
      },
      async listAllSimulationControls() {
        return [control];
      },
      async acquireLease(_m: string, owner: string, ttl: number) {
        control = {
          ...control,
          isRunning: true,
          leaseOwner: owner,
          leaseExpiresAt: new Date(Date.now() + ttl),
          startedAt: new Date(),
        };
        return control;
      },
      async renewLease() {
        return true;
      },
      async releaseLease() {
        control = { ...control, isRunning: false, leaseOwner: null, leaseExpiresAt: null };
        return control;
      },
      async updateSimulationSettings() {
        return control;
      },
      async recordViewerActivity() {},
      async commitNextDeliveryWithContext(): Promise<CommitDeliveryResult> {
        nextSeq += 1;
        return {
          ball: makeBallEvent(nextSeq),
          matchStatus: 'live',
          currentInnings: 1,
          target: null,
          resultSummary: null,
          statusChanged: false,
          overCompleted: false,
          completedOver: null,
          inningsEnded: false,
          matchEnded: false,
          commentaryPayload: makeQueuedDelivery(nextSeq),
        };
      },
    } as unknown as MatchRepository;

    const simulator = new SimulationManager(repo, bus, {
      onBallCommitted: (delivery) => {
        worker.enqueue(delivery);
      },
    });

    const startMs = performance.now();
    await simulator.start('demo', { mode: 'MANUAL', intervalMs: 250 });

    // Wait for 2 balls to broadcast (should take < 1000ms despite 5s AI hang!)
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => {
        reject(new Error(`AI blocked broadcast; only got ${receivedBalls.length} balls`));
      }, 1_000);
      const iv = setInterval(() => {
        if (receivedBalls.length >= 2) {
          clearTimeout(deadline);
          clearInterval(iv);
          resolve();
        }
      }, 10);
    });
    const elapsedMs = performance.now() - startMs;

    await simulator.shutdown();
    for (const release of releaseSlowAi) release();
    await worker.shutdown();
    await bus.close();

    expect(receivedBalls.map((b) => b.seq)).toEqual([1, 2]);
    expect(elapsedMs).toBeLessThan(1_000);
    console.info(
      `[S7-D] 2 live balls delivered in ${elapsedMs.toFixed(1)}ms while AI hung for 5000ms`,
    );
  });

  it('records failed AI job metrics cleanly when provider errors permanently', async () => {
    const aiRepo = new TrackingAiRepo();
    const bus = new InMemoryEventBus();

    const worker = new CommentaryWorker({
      aiRepo,
      eventBus: bus,
      batchSize: 1,
      maxRetries: 1,
      retryDelayMs: 5,
      agent: {
        async generateBatch() {
          throw new Error('Upstream 503 overloaded');
        },
      },
    });

    worker.enqueue(makeQueuedDelivery(1));
    await worker.flushAll();
    await worker.shutdown();

    const telemetry = await aiRepo.getMatchAiTelemetry();
    expect(telemetry.completed).toBe(0);
    expect(telemetry.failed).toBe(1);
    const job = [...aiRepo.jobs.values()][0]!;
    expect(job.attempts).toBe(2);
    expect(job.errorMessage).toContain('503');
  });
});
