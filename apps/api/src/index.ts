import 'dotenv/config';
import {
  checkDatabaseConnection,
  closeDatabasePool,
  db,
} from './db/index.js';
import { createEventBus } from './realtime/pubsub.js';
import { createAppServer } from './server.js';
import { PostgresMatchRepository } from './services/match-repository.js';

const port = Number(process.env.PORT ?? 3001);
const valkeyUrl = process.env.VALKEY_URL;

async function main(): Promise<void> {
  const eventBus = await createEventBus(valkeyUrl);
  const repo = db ? new PostgresMatchRepository(db) : null;

  const ctx = createAppServer({
    repo,
    eventBus,
    checkDatabase: checkDatabaseConnection,
    valkeyConfigured: Boolean(valkeyUrl),
  });

  ctx.server.listen(port, () => {
    console.log(
      `API server listening on port ${port} (db: ${repo ? 'configured' : 'unconfigured'}, pubsub: ${eventBus.backend})`,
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
