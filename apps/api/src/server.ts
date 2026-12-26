import http from 'node:http';
import express, { type RequestHandler } from 'express';
import type { HealthResponse } from '@krikbuzz/shared';
import type { AskMatchAgent } from './ai/agents/ask-match-agent.js';
import type { CommentaryWorker } from './ai/commentary-worker.js';
import { createAuthMiddleware } from './auth/middleware.js';
import type { AuthService } from './auth/service.js';
import type { DatabaseStatus } from './db/index.js';
import { resolveCorsOrigin } from './http/cors.js';
import type { EventBus } from './realtime/pubsub.js';
import { RealtimeHub } from './realtime/ws-server.js';
import { createAuthRouter } from './routes/auth.js';
import { createInteractionRouter } from './routes/interactions.js';
import { createMatchRouter } from './routes/matches.js';
import type { AiRepository } from './services/ai-repository.js';
import type { InteractionRepository } from './services/interaction-repository.js';
import type { MatchRepository } from './services/match-repository.js';
import {
  PassThroughModerationService,
  type ModerationService,
} from './services/moderation.js';
import { SlidingWindowRateLimiter } from './services/rate-limiter.js';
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
  authService?: AuthService | null;
  interactionRepo?: InteractionRepository | null;
  aiRepo?: AiRepository | null;
  askMatchAgent?: Pick<AskMatchAgent, 'answer'> | null;
  commentaryWorker?: CommentaryWorker | null;
  moderation?: ModerationService;
  rateLimiter?: SlidingWindowRateLimiter;
  askRateLimiter?: SlidingWindowRateLimiter;
  authRateLimiter?: SlidingWindowRateLimiter;
  requireAdmin?: RequestHandler;
  simulator?: SimulationManager;
  valkeyConfigured?: boolean;
};

export function createAppServer(options: CreateAppOptions): AppContext {
  const {
    repo,
    eventBus,
    checkDatabase,
    corsOrigin = process.env.CORS_ORIGIN,
    authService = null,
    interactionRepo = null,
    aiRepo = null,
    askMatchAgent = null,
    commentaryWorker = null,
    moderation = new PassThroughModerationService(),
    rateLimiter = new SlidingWindowRateLimiter(5, 10_000),
    askRateLimiter = new SlidingWindowRateLimiter(5, 60_000),
    authRateLimiter = new SlidingWindowRateLimiter(20, 60_000),
    valkeyConfigured = Boolean(process.env.VALKEY_URL),
  } = options;

  const app = express();
  // Trust single reverse-proxy hop (Caddy) so req.ip reflects client IP
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (
        err instanceof SyntaxError &&
        'status' in err &&
        err.status === 400 &&
        'body' in err
      ) {
        res.status(400).json({
          error: 'Request body must be valid JSON',
          code: 'INVALID_JSON',
        });
        return;
      }
      next(err);
    },
  );

  const isProduction = process.env.NODE_ENV === 'production';

  // CORS middleware: supports comma-separated CORS_ORIGIN; same-origin only by default in prod
  app.use((req, res, next) => {
    const { allowOrigin, varyOrigin } = resolveCorsOrigin(
      req.headers.origin,
      corsOrigin,
      isProduction,
    );
    if (varyOrigin) {
      res.setHeader('Vary', 'Origin');
    }
    if (allowOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowOrigin);
    }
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
      status: database === 'disconnected' ? 'degraded' : 'ok',
      database,
      valkey,
    };
    res.status(database === 'disconnected' ? 503 : 200).json(payload);
  });

  const authMiddleware = authService
    ? createAuthMiddleware(authService)
    : null;
  const requireAdmin = options.requireAdmin ?? authMiddleware?.requireAdmin;

  if (authService && authMiddleware) {
    app.use(
      '/api',
      createAuthRouter({
        authService,
        requireAuth: authMiddleware.requireAuth,
        authRateLimiter,
      }),
    );
  }

  const server = http.createServer(app);
  let hub: RealtimeHub | null = null;
  let simulator: SimulationManager | null = null;

  if (repo) {
    const autoResetDelayMs = Math.max(
      0,
      Number(process.env.DEMO_AUTO_RESET_MS ?? 0),
    );
    simulator =
      options.simulator ??
      new SimulationManager(repo, eventBus, {
        autoResetDelayMs,
        onBallCommitted: commentaryWorker
          ? (delivery) => {
              commentaryWorker.enqueue(delivery);
            }
          : undefined,
        onOverCompleted: interactionRepo
          ? async (matchId, inningsNo, overNo, actualRuns) => {
              await interactionRepo.settleOverPredictions(
                matchId,
                inningsNo,
                overNo,
                actualRuns,
              );
            }
          : undefined,
      });

    hub = new RealtimeHub(
      server,
      repo,
      eventBus,
      {
        onViewerConnect: (matchId, count) => {
          void simulator?.handleViewerConnect(matchId, count);
        },
        onViewerDisconnect: (matchId, count) => {
          simulator?.handleViewerDisconnect(matchId, count);
        },
      },
      25_000,
      authService,
      {
        corsOrigin,
        isProduction,
      },
    );

    app.use(
      '/api',
      createMatchRouter({
        repo,
        simulator,
        getActiveViewerCount: (matchId) => hub?.getActiveViewerCount(matchId) ?? 0,
        requireAdmin,
      }),
    );

    if (interactionRepo && authMiddleware) {
      app.use(
        '/api',
        createInteractionRouter({
          matchRepo: repo,
          interactionRepo,
          aiRepo,
          askMatchAgent,
          eventBus,
          moderation,
          rateLimiter,
          askRateLimiter,
          requireAuth: authMiddleware.requireAuth,
          requireAdmin: authMiddleware.requireAdmin,
          getActiveViewerCount: (matchId) => hub?.getActiveViewerCount(matchId) ?? 0,
        }),
      );
    }
  } else {
    app.use('/api/matches', (_req, res) => {
      res.status(503).json({
        error: 'Database is not configured',
        code: 'DB_UNCONFIGURED',
      });
    });
  }

  // Final JSON error handler so unexpected errors never leak HTML stack traces
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      console.error('Unhandled API error:', err);
      res.status(500).json({
        error: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    },
  );

  return {
    app,
    server,
    hub,
    simulator,
    close: async () => {
      await simulator?.shutdown();
      await commentaryWorker?.shutdown();
      await hub?.close();
      await eventBus.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
