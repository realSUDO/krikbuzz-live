import http from 'node:http';
import express, { type RequestHandler } from 'express';
import type { HealthResponse } from '@krikbuzz/shared';
import type { DatabaseStatus } from './db/index.js';
import type { EventBus } from './realtime/pubsub.js';
import { RealtimeHub } from './realtime/ws-server.js';
import { createMatchRouter } from './routes/matches.js';
import type { MatchRepository } from './services/match-repository.js';
import { SimulationManager } from './simulation/simulator.js';

export type AppContext = {
  app: express.Express;
  server: http.Server;
  hub: RealtimeHub | null;
  simulator: SimulationManager | null;
  close: () => Promise<void>;
};

export type CreateAppOptions = {
  repo: MatchRepository | null;
  eventBus: EventBus;
  checkDatabase: () => Promise<DatabaseStatus>;
  corsOrigin?: string;
  requireAdmin?: RequestHandler;
  simulator?: SimulationManager;
  valkeyConfigured?: boolean;
};

export function createAppServer(options: CreateAppOptions): AppContext {
  const {
    repo,
    eventBus,
    checkDatabase,
    corsOrigin = process.env.CORS_ORIGIN ?? '*',
    requireAdmin,
    valkeyConfigured = Boolean(process.env.VALKEY_URL),
  } = options;

  const app = express();
  app.use(express.json());

  // Minimal CORS middleware for local dev (Next.js :3000 -> API :3001)
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    );
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization',
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const database = await checkDatabase();
    const valkey: HealthResponse['valkey'] = !valkeyConfigured
      ? 'unconfigured'
      : eventBus.isConnected()
        ? 'connected'
        : 'disconnected';

    const payload: HealthResponse = {
      status: 'ok',
      database,
      valkey,
    };
    res.json(payload);
  });

  const server = http.createServer(app);
  let hub: RealtimeHub | null = null;
  let simulator: SimulationManager | null = null;

  if (repo) {
    simulator = options.simulator ?? new SimulationManager(repo, eventBus);
    hub = new RealtimeHub(server, repo, eventBus, {
      onViewerConnect: (matchId, count) => {
        void simulator?.handleViewerConnect(matchId, count);
      },
      onViewerDisconnect: (matchId, count) => {
        simulator?.handleViewerDisconnect(matchId, count);
      },
    });

    app.use(
      '/api',
      createMatchRouter({
        repo,
        simulator,
        getActiveViewerCount: (matchId) => hub?.getActiveViewerCount(matchId) ?? 0,
        requireAdmin,
      }),
    );
  } else {
    app.use('/api/matches', (_req, res) => {
      res.status(503).json({
        error: 'Database is not configured',
        code: 'DB_UNCONFIGURED',
      });
    });
  }

  return {
    app,
    server,
    hub,
    simulator,
    close: async () => {
      await simulator?.shutdown();
      await hub?.close();
      await eventBus.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
