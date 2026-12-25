import 'dotenv/config';
import express from 'express';
import type { HealthResponse } from '@krikbuzz/shared';
import { checkDatabaseConnection, closeDatabasePool } from './db/index.js';

const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(express.json());

app.get('/api/health', async (_req, res) => {
  const database = await checkDatabaseConnection();
  const payload: HealthResponse = {
    status: 'ok',
    database,
  };
  res.json(payload);
});

const server = app.listen(port, () => {
  console.log(`API server listening on port ${port}`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down API server...`);
  server.close(async () => {
    await closeDatabasePool();
    process.exit(0);
  });
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
