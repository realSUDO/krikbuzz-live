import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type {
  AdminMatchStatusResponse,
  ApiError,
  AskResponse,
  ChatHistoryResponse,
  PredictionsMeResponse,
} from '@krikbuzz/shared';
import type { AskMatchAgent } from '../ai/agents/ask-match-agent.js';
import { getErrorAttempts } from '../ai/gateway.js';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import { isValidPredictionBucket } from '../domain/predictions.js';
import { getMatchChannel, type EventBus } from '../realtime/pubsub.js';
import type { AiRepository } from '../services/ai-repository.js';
import {
  PredictionDuplicateError,
  PredictionLockedError,
  PredictionNotFoundError,
  PredictionValidationError,
  type InteractionRepository,
} from '../services/interaction-repository.js';
import type { MatchRepository } from '../services/match-repository.js';
import type { ModerationService } from '../services/moderation.js';
import type { SlidingWindowRateLimiter } from '../services/rate-limiter.js';

const MAX_CHAT_LENGTH = 240;

const AskRequestBodySchema = z.strictObject({
  question: z.string().trim().min(1).max(300),
});

function getParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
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

export type InteractionRouterOptions = {
  matchRepo: MatchRepository;
  interactionRepo: InteractionRepository;
  aiRepo?: AiRepository | null;
  askMatchAgent?: Pick<AskMatchAgent, 'answer'> | null;
  eventBus: EventBus;
  moderation: ModerationService;
  rateLimiter: SlidingWindowRateLimiter;
  askRateLimiter?: SlidingWindowRateLimiter;
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  getActiveViewerCount: (matchId: string) => number;
};

export function createInteractionRouter(
  options: InteractionRouterOptions,
): Router {
  const {
    matchRepo,
    interactionRepo,
    aiRepo = null,
    askMatchAgent = null,
    eventBus,
    moderation,
    rateLimiter,
    askRateLimiter,
    requireAuth,
    requireAdmin,
    getActiveViewerCount,
  } = options;

  const router = Router();

  // ── Predictions (M4) ─────────────────────────────────────────────────

  router.post('/matches/:id/predictions', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const matchId = getParam(req.params.id);
    const body = (req.body ?? {}) as {
      innings?: unknown;
      over?: unknown;
      bucket?: unknown;
    };

    const rawInnings = body.innings;
    const rawOver = body.over;
    if (
      typeof rawInnings !== 'number' ||
      !Number.isInteger(rawInnings) ||
      (rawInnings !== 1 && rawInnings !== 2)
    ) {
      sendError(res, 400, 'Field "innings" must be 1 or 2', 'INVALID_INNINGS');
      return;
    }
    if (typeof rawOver !== 'number' || !Number.isInteger(rawOver) || rawOver < 1) {
      sendError(res, 400, 'Field "over" must be a positive integer', 'INVALID_OVER');
      return;
    }
    const inningsNum = rawInnings;
    const overNum = rawOver;
    if (!isValidPredictionBucket(body.bucket)) {
      sendError(
        res,
        400,
        'Field "bucket" must be one of: 0-5, 6-10, 11+',
        'INVALID_BUCKET',
      );
      return;
    }

    try {
      const record = await interactionRepo.submitPrediction(
        matchId,
        authReq.user!.id,
        {
          innings: inningsNum,
          over: overNum,
          bucket: body.bucket,
        },
      );
      res.status(201).json(record);
    } catch (err) {
      if (err instanceof PredictionNotFoundError) {
        sendError(res, 404, err.message, 'MATCH_NOT_FOUND');
        return;
      }
      if (err instanceof PredictionValidationError) {
        sendError(res, 400, err.message, 'INVALID_PREDICTION');
        return;
      }
      if (err instanceof PredictionLockedError) {
        sendError(res, 409, err.message, 'OVER_LOCKED');
        return;
      }
      if (err instanceof PredictionDuplicateError) {
        sendError(res, 409, err.message, 'DUPLICATE_PREDICTION');
        return;
      }
      console.error(`POST /api/matches/${matchId}/predictions failed:`, err);
      sendError(res, 500, 'Failed to submit prediction', 'PREDICTION_ERROR');
    }
  });

  router.get('/matches/:id/predictions/me', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const matchId = getParam(req.params.id);
    try {
      const exists = await matchRepo.matchExists(matchId);
      if (!exists) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }
      const list = await interactionRepo.getUserPredictions(
        matchId,
        authReq.user!.id,
      );
      const payload: PredictionsMeResponse = { matchId, predictions: list };
      res.json(payload);
    } catch (err) {
      console.error(`GET /api/matches/${matchId}/predictions/me failed:`, err);
      sendError(res, 500, 'Failed to load predictions', 'PREDICTION_ERROR');
    }
  });

  router.get('/matches/:id/leaderboard', async (req, res) => {
    const matchId = getParam(req.params.id);
    try {
      const entries = await interactionRepo.getLeaderboard(matchId);
      if (entries === null) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }
      res.json(entries);
    } catch (err) {
      console.error(`GET /api/matches/${matchId}/leaderboard failed:`, err);
      sendError(res, 500, 'Failed to load leaderboard', 'LEADERBOARD_ERROR');
    }
  });

  // ── Fan Chat (M5 seam: rate limit 5/10s + pre-persist moderation) ────

  router.get('/matches/:id/chat', async (req, res) => {
    const matchId = getParam(req.params.id);
    const rawLimit = req.query.limit;
    const parsedLimit = rawLimit === undefined ? 50 : Number(rawLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 200) {
      sendError(
        res,
        400,
        'Query parameter "limit" must be an integer between 1 and 200',
        'INVALID_LIMIT',
      );
      return;
    }

    try {
      const messages = await interactionRepo.getChatHistory(matchId, parsedLimit);
      if (messages === null) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }
      const payload: ChatHistoryResponse = { matchId, messages };
      res.json(payload);
    } catch (err) {
      console.error(`GET /api/matches/${matchId}/chat failed:`, err);
      sendError(res, 500, 'Failed to load chat messages', 'CHAT_ERROR');
    }
  });

  router.post('/matches/:id/chat', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const matchId = getParam(req.params.id);
    const body = (req.body ?? {}) as { text?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim() : '';

    if (!text) {
      sendError(res, 400, 'Chat message cannot be empty', 'EMPTY_MESSAGE');
      return;
    }
    if (text.length > MAX_CHAT_LENGTH) {
      sendError(
        res,
        400,
        `Chat message must be ${MAX_CHAT_LENGTH} characters or fewer`,
        'MESSAGE_TOO_LONG',
      );
      return;
    }

    let exists: boolean;
    try {
      exists = await matchRepo.matchExists(matchId);
    } catch (err) {
      console.error(`Failed to check match existence for /chat (${matchId}):`, err);
      sendError(res, 500, 'Failed to save chat message', 'CHAT_ERROR');
      return;
    }
    if (!exists) {
      sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
      return;
    }

    const limitCheck = rateLimiter.consume(`${authReq.user!.id}`);
    if (!limitCheck.allowed) {
      res.setHeader(
        'Retry-After',
        String(Math.ceil(limitCheck.retryAfterMs / 1000)),
      );
      sendError(
        res,
        429,
        'Rate limit exceeded: max 5 messages per 10 seconds',
        'RATE_LIMIT_EXCEEDED',
      );
      return;
    }

    // Moderation runs strictly BEFORE persistence & broadcast.
    // Failure never bypasses moderation (fails closed with 503).
    let verdict;
    try {
      verdict = await moderation.checkMessage({
        matchId,
        userId: authReq.user!.id,
        text,
      });
    } catch (err) {
      console.error('Moderation check error:', err);
      sendError(
        res,
        503,
        'Chat moderation is temporarily unavailable',
        'MODERATION_UNAVAILABLE',
      );
      return;
    }

    if (!verdict.allowed) {
      if (verdict.unavailable) {
        sendError(res, 503, verdict.reason, 'MODERATION_UNAVAILABLE');
        return;
      }
      sendError(res, 422, verdict.reason, 'MODERATION_REJECTED');
      return;
    }

    try {
      const saved = await interactionRepo.saveChatMessage(
        matchId,
        authReq.user!.id,
        authReq.user!.name,
        text,
      );
      if (!saved) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }

      // Broadcast strictly after PostgreSQL commit
      const image = authReq.user!.image ?? null;
      await eventBus.publish(getMatchChannel(matchId), {
        type: 'chat',
        matchId,
        message: {
          id: saved.id,
          userId: saved.userId,
          displayName: saved.displayName,
          image,
          text: saved.text,
          createdAt: saved.createdAt,
        },
      });

      res.status(201).json({ ...saved, image });
    } catch (err) {
      console.error(`POST /api/matches/${matchId}/chat failed:`, err);
      sendError(res, 500, 'Failed to save chat message', 'CHAT_ERROR');
    }
  });

  // ── Ask the Match (M6 — Grounded AI Q&A, authenticated) ──────────────

  router.post('/matches/:id/ask', requireAuth, async (req, res) => {
    const authReq = req as AuthenticatedRequest;
    const matchId = getParam(req.params.id);

    const parsedBody = AskRequestBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'Field "question" must be a non-empty string up to 300 characters',
        'INVALID_QUESTION',
      );
      return;
    }

    const question = parsedBody.data.question;

    if (!aiRepo || !askMatchAgent) {
      sendError(
        res,
        503,
        'Ask the Match is temporarily unavailable',
        'ASK_UNAVAILABLE',
      );
      return;
    }

    try {
      const exists = await matchRepo.matchExists(matchId);
      if (!exists) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }
    } catch (err) {
      console.error(`Failed to check match existence for /ask (${matchId}):`, err);
      sendError(res, 500, 'Failed to load match facts', 'ASK_CONTEXT_ERROR');
      return;
    }

    if (askRateLimiter) {
      const limitCheck = askRateLimiter.consume(authReq.user!.id);
      if (!limitCheck.allowed) {
        res.setHeader(
          'Retry-After',
          String(Math.ceil(limitCheck.retryAfterMs / 1000)),
        );
        sendError(
          res,
          429,
          'Rate limit exceeded: please wait before asking another question',
          'ASK_RATE_LIMIT_EXCEEDED',
        );
        return;
      }
    }

    let context;
    try {
      context = await aiRepo.getBoundedMatchContext(matchId);
    } catch (err) {
      console.error(`Failed to load match context for /ask (${matchId}):`, err);
      sendError(
        res,
        500,
        'Failed to load match facts',
        'ASK_CONTEXT_ERROR',
      );
      return;
    }

    if (!context) {
      sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
      return;
    }

    let jobId: string | null = null;
    try {
      jobId = await aiRepo.createJob({
        matchId,
        userId: authReq.user!.id,
        kind: 'ask',
        payload: { questionLength: question.length, asOfSeq: context.asOfSeq },
      });
      await aiRepo.markJobRunning(jobId, 1);
    } catch (err) {
      console.error('Failed to record ask job start:', err);
    }

    try {
      const result = await askMatchAgent.answer({ question, context });

      if (jobId) {
        try {
          await aiRepo.completeJob(jobId, {
            model: result.model,
            inputTokens: result.inputTokens,
            cachedInputTokens: result.cachedInputTokens,
            outputTokens: result.outputTokens,
            estimatedCostUsd: result.estimatedCostUsd,
            attempts: result.attempts ?? 1,
            latencyMs: result.latencyMs,
            payload: {
              questionLength: question.length,
              asOfSeq: context.asOfSeq,
              refused: result.data.refused,
            },
          });
        } catch (err) {
          console.error('Failed to record ask job completion:', err);
        }
      }

      const payload: AskResponse = {
        answer: result.data.answer,
        refused: result.data.refused,
        groundedSeq: context.asOfSeq,
        factsUsed: result.data.factsUsed,
      };
      res.status(200).json(payload);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Ask the Match failure';
      console.error(`POST /api/matches/${matchId}/ask failed:`, message);
      if (jobId) {
        try {
          await aiRepo.failJob(jobId, {
            errorMessage: message,
            attempts: getErrorAttempts(err, 1),
          });
        } catch (dbErr) {
          console.error('Failed to mark ask job failed:', dbErr);
        }
      }
      sendError(
        res,
        503,
        'Ask the Match is temporarily unavailable',
        'ASK_UNAVAILABLE',
      );
    }
  });

  // ── Admin Telemetry (RBAC: admin only) ───────────────────────────────

  router.get('/admin/matches/:id/status', requireAdmin, async (req, res) => {
    const matchId = getParam(req.params.id);
    try {
      const detail = await matchRepo.getMatchDetail(
        matchId,
        getActiveViewerCount(matchId),
      );
      if (!detail) {
        sendError(res, 404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
        return;
      }

      const startedAtMs = detail.simulation.startedAt
        ? Date.parse(detail.simulation.startedAt)
        : null;
      const uptimeSeconds =
        detail.simulation.isRunning && startedAtMs !== null && !Number.isNaN(startedAtMs)
          ? Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000))
          : null;

      const aiTelemetry = aiRepo
        ? await aiRepo.getMatchAiTelemetry(matchId)
        : {
            queued: 0,
            completed: 0,
            failed: 0,
            inputTokens: 0,
            cachedInputTokens: 0,
            outputTokens: 0,
            estimatedCostUsd: 0,
          };

      const payload: AdminMatchStatusResponse = {
        matchId,
        simulation: detail.simulation,
        uptimeSeconds,
        ai: aiTelemetry,
      };

      res.json(payload);
    } catch (err) {
      console.error(`GET /api/admin/matches/${matchId}/status failed:`, err);
      sendError(res, 500, 'Failed to load admin status', 'ADMIN_STATUS_ERROR');
    }
  });

  return router;
}
