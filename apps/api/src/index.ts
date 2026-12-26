import 'dotenv/config';
import { createAiRuntime } from './ai/factory.js';
import { createBetterAuthInstance } from './auth/index.js';
import { BetterAuthService } from './auth/service.js';
import {
  checkDatabaseConnection,
  closeDatabasePool,
  db,
} from './db/index.js';
import { createEventBus } from './realtime/pubsub.js';
import { createAppServer } from './server.js';
import { PostgresAiRepository } from './services/ai-repository.js';
import { PostgresInteractionRepository } from './services/interaction-repository.js';
import { PostgresMatchRepository } from './services/match-repository.js';

const port = Number(process.env.PORT ?? 3001);
const valkeyUrl = process.env.VALKEY_URL;
// In production Docker Compose, a separate `worker` container runs CommentaryWorker.
// Keep in-process worker enabled by default for zero-extra-terminal local dev.
const runInProcessWorker =
  (process.env.RUN_IN_PROCESS_WORKER ?? 'true').toLowerCase() !== 'false';

async function main(): Promise<void> {
  const eventBus = await createEventBus(valkeyUrl);
  const repo = db ? new PostgresMatchRepository(db) : null;
  const interactionRepo = db ? new PostgresInteractionRepository(db) : null;
  const aiRepo = db ? new PostgresAiRepository(db) : null;
  const authService = db
    ? new BetterAuthService(db, createBetterAuthInstance(db))
    : null;

  const ai = createAiRuntime(aiRepo, eventBus, {
    enableCommentaryWorker: runInProcessWorker,
  });

  const ctx = createAppServer({
    repo,
    interactionRepo,
    aiRepo,
    askMatchAgent: ai.askMatchAgent,
    commentaryWorker: ai.commentaryWorker,
    moderation: ai.moderation,
    authService,
    eventBus,
    checkDatabase: checkDatabaseConnection,
    valkeyConfigured: Boolean(valkeyUrl),
  });

  ctx.server.listen(port, () => {
    console.log(
      `API server listening on port ${port} (db: ${repo ? 'configured' : 'unconfigured'}, pubsub: ${eventBus.backend}, auth: ${authService ? 'better-auth' : 'disabled'}, ai: ${ai.config.apiKey ? ai.config.defaultModel : 'unconfigured'}, worker: ${runInProcessWorker ? 'in-process' : 'external'})`,
    );
  });

  if (ctx.simulator) {
    void ctx.simulator.bootstrapAlwaysModeMatches();
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down API server...`);
    await ctx.close();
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
  console.error('Fatal API startup error:', err);
  process.exit(1);
});
