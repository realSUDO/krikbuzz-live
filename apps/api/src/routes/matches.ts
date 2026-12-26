import { Router, type RequestHandler } from 'express';
import {
  AUTO_IDLE_STOP_OPTIONS_MS,
  type ApiError,
  type BallsReplayResponse,
  type MatchListResponse,
  type SimulateRequest,
  type SimulationMode,
} from '@krikbuzz/shared';
import type { MatchRepository } from '../services/match-repository.js';
import {
  LeaseConflictError,
  MatchNotFoundError,
  type SimulationManager,
} from '../simulation/simulator.js';

const VALID_IDLE_TIMEOUTS = new Set<number>(AUTO_IDLE_STOP_OPTIONS_MS);
const VALID_MODES = new Set<SimulationMode>(['AUTO', 'ALWAYS', 'MANUAL']);
const VALID_ACTIONS = new Set<SimulateRequest['action']>([
  'start',
  'stop',
  'set_mode',
  'reset',
]);

export type MatchRouterOptions = {
  repo: MatchRepository;
  simulator: SimulationManager;
  getActiveViewerCount: (matchId: string) => number;
  /** Stage 4 injects Better Auth `requireAdmin` middleware here. */
  requireAdmin?: RequestHandler;
};

function parseSinceQuery(raw: unknown): number | null {
  if (raw === undefined || raw === '') return 0;
  if (typeof raw !== 'string') return null;
  if (!/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 0) return null;
  return num;
}

function sendError(
  res: Parameters<RequestHandler>[1],
  status: number,
  error: string,
  code?: string,
): void {
  const payload: ApiError = code ? { error, code } : { error };
  res.status(status).json(payload);
}

export function createMatchRouter(options: MatchRouterOptions): Router {
  const { repo, simulator, getActiveViewerCount, requireAdmin } = options;
  const router = Router();

  router.get('/matches', async (_req, res) => {
    try {
      const list = await repo.listMatches(getActiveViewerCount);
      const payload: MatchListResponse = { matches: list };
      res.json(payload);
    } catch (err) {
      console.error('GET /api/matches failed:', err);
      sendError(res, 500, 'Failed to load matches', 'DB_ERROR');
    }
  });

  router.get('/matches/:id', async (req, res) => {
    const matchId = req.params.id;
    try {
      const detail = await repo.getMatchDetail(
        matchId,
        getActiveViewerCount(matchId),
      );
      if (!detail) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }
      res.json(detail);
    } catch (err) {
      console.error(`GET /api/matches/${matchId} failed:`, err);
      sendError(res, 500, 'Failed to load match detail', 'DB_ERROR');
    }
  });

  router.get('/matches/:id/scorecard', async (req, res) => {
    const matchId = req.params.id;
    try {
      const scorecard = await repo.getScorecard(matchId);
      if (!scorecard) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }
      res.json(scorecard);
    } catch (err) {
      console.error(`GET /api/matches/${matchId}/scorecard failed:`, err);
      sendError(res, 500, 'Failed to load scorecard', 'DB_ERROR');
    }
  });

  router.get('/matches/:id/balls', async (req, res) => {
    const matchId = req.params.id;
    const since = parseSinceQuery(req.query.since);
    if (since === null) {
      sendError(
        res,
        400,
        'Query parameter "since" must be a non-negative integer',
        'INVALID_SINCE',
      );
      return;
    }

    try {
      const balls = await repo.getBallsSince(matchId, since);
      if (balls === null) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }
      const payload: BallsReplayResponse = { matchId, since, balls };
      res.json(payload);
    } catch (err) {
      console.error(`GET /api/matches/${matchId}/balls failed:`, err);
      sendError(res, 500, 'Failed to replay deliveries', 'DB_ERROR');
    }
  });

  const simulateHandler: RequestHandler = async (req, res) => {
    const rawId = req.params.id;
    const matchId = Array.isArray(rawId) ? rawId[0] ?? '' : rawId;
    const body = (req.body ?? {}) as Partial<SimulateRequest>;

    if (!body.action || !VALID_ACTIONS.has(body.action)) {
      sendError(
        res,
        400,
        'Body field "action" must be one of: start, stop, set_mode, reset',
        'INVALID_ACTION',
      );
      return;
    }

    if (body.mode !== undefined && !VALID_MODES.has(body.mode)) {
      sendError(
        res,
        400,
        'Body field "mode" must be one of: AUTO, ALWAYS, MANUAL',
        'INVALID_MODE',
      );
      return;
    }

    if (body.intervalMs !== undefined) {
      if (
        typeof body.intervalMs !== 'number' ||
        !Number.isInteger(body.intervalMs) ||
        body.intervalMs < 250 ||
        body.intervalMs > 3000
      ) {
        sendError(
          res,
          400,
          'Body field "intervalMs" must be an integer between 250 and 3000',
          'INVALID_INTERVAL',
        );
        return;
      }
    }

    if (body.autoIdleStopMs !== undefined) {
      if (
        typeof body.autoIdleStopMs !== 'number' ||
        !Number.isInteger(body.autoIdleStopMs) ||
        !VALID_IDLE_TIMEOUTS.has(body.autoIdleStopMs)
      ) {
        sendError(
          res,
          400,
          'Body field "autoIdleStopMs" must be one of: 60000, 300000, 600000, 1200000',
          'INVALID_IDLE_TIMEOUT',
        );
        return;
      }
    }

    if (body.action === 'set_mode' && !body.mode) {
      sendError(
        res,
        400,
        'Body field "mode" is required when action is "set_mode"',
        'MISSING_MODE',
      );
      return;
    }

    try {
      let status;
      if (body.action === 'start') {
        status = await simulator.start(matchId, {
          mode: body.mode,
          intervalMs: body.intervalMs,
        });
      } else if (body.action === 'stop') {
        status = await simulator.stop(matchId);
      } else if (body.action === 'reset') {
        status = await simulator.reset(matchId);
      } else {
        status = await simulator.setMode(
          matchId,
          body.mode!,
          body.intervalMs,
          body.autoIdleStopMs,
        );
      }
      res.json(status);
    } catch (err) {
      if (err instanceof MatchNotFoundError) {
        sendError(res, 404, err.message, 'MATCH_NOT_FOUND');
        return;
      }
      if (err instanceof LeaseConflictError) {
        sendError(res, 409, err.message, 'LEASE_CONFLICT');
        return;
      }
      console.error(`POST /api/matches/${matchId}/simulate failed:`, err);
      sendError(res, 500, 'Failed to update simulation', 'SIMULATION_ERROR');
    }
  };

  if (requireAdmin) {
    router.post('/matches/:id/simulate', requireAdmin, simulateHandler);
  } else if (process.env.NODE_ENV === 'production') {
    router.post('/matches/:id/simulate', (_req, res) => {
      sendError(
        res,
        503,
        'Simulation admin authentication is not configured',
        'ADMIN_AUTH_UNCONFIGURED',
      );
    });
  } else {
    router.post('/matches/:id/simulate', simulateHandler);
  }

  return router;
}
