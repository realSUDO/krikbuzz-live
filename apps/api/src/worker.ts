import 'dotenv/config';
import { createAiRuntime } from './ai/factory.js';
import { closeDatabasePool, db } from './db/index.js';
import { createEventBus } from './realtime/pubsub.js';
import { PostgresAiRepository } from './services/ai-repository.js';

const pollIntervalMs = Math.max(
  500,
  Number(process.env.WORKER_POLL_MS ?? 1500),
);
const pollLimit = Math.max(1, Math.min(60, Number(process.env.WORKER_POLL_LIMIT ?? 30)));
const maxEnqueuesPerDelivery = Math.max(
  1,
  Number(process.env.WORKER_MAX_ENQUEUES_PER_DELIVERY ?? 3),
);
const retryCooldownMs = Math.max(
  5_000,
  Number(process.env.WORKER_RETRY_COOLDOWN_MS ?? 60_000),
);

type AttemptState = {
  count: number;
  nextEligibleAt: number;
};

async function main(): Promise<void> {
  if (!db) {
    throw new Error('DATABASE_URL must be configured for the AI worker.');
  }

  const eventBus = await createEventBus(process.env.VALKEY_URL);
  const aiRepo = new PostgresAiRepository(db);
  const runtime = createAiRuntime(aiRepo, eventBus, {
    enableCommentaryWorker: true,
  });

  if (!runtime.commentaryWorker) {
    throw new Error('CommentaryWorker failed to initialize.');
  }

  const worker = runtime.commentaryWorker;
  const attempts = new Map<string, AttemptState>();
  let stopped = false;
  let polling = false;

  const pollOnce = async (): Promise<void> => {
    if (stopped || polling) return;
    polling = true;
    try {
      const now = Date.now();
      const exhaustedIds: string[] = [];
      for (const [id, state] of attempts) {
        if (state.count >= maxEnqueuesPerDelivery || now < state.nextEligibleAt) {
          exhaustedIds.push(id);
        }
      }
      const pending = await aiRepo.getPendingCommentaryDeliveries(
        pollLimit,
        exhaustedIds,
      );

      for (const item of pending) {
        if (stopped) break;
        const prev = attempts.get(item.deliveryId);
        if (prev) {
          if (prev.count >= maxEnqueuesPerDelivery) continue;
          if (now < prev.nextEligibleAt) continue;
        }
        attempts.set(item.deliveryId, {
          count: (prev?.count ?? 0) + 1,
          nextEligibleAt: now + retryCooldownMs,
        });
        worker.enqueue(item);
      }

      // Keep map bounded for long-running worker processes
      if (attempts.size > 2_000) {
        const pendingIds = new Set(pending.map((p) => p.deliveryId));
        for (const id of attempts.keys()) {
          if (!pendingIds.has(id)) {
            attempts.delete(id);
          }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Worker poll error:', message);
    } finally {
      polling = false;
    }
  };

  console.log(
    `AI worker started (pubsub: ${eventBus.backend}, ai: ${runtime.config.apiKey ? runtime.config.commentaryModel : 'unconfigured'}, pollMs: ${pollIntervalMs}, batchSize: ${runtime.config.commentaryBatchSize})`,
  );

  void pollOnce();
  const timer = setInterval(() => {
    void pollOnce();
  }, pollIntervalMs);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopped = true;
    clearInterval(timer);
    console.log(`Received ${signal}, shutting down AI worker...`);
    await worker.shutdown();
    await eventBus.close();
    await closeDatabasePool();
    process.exit(0);
  };

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
}

main().catch((err) => {
  console.error('Fatal AI worker startup error:', err);
  process.exit(1);
});
