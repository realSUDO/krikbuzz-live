import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import type {
  AdminMatchStatusResponse,
  BallEvent,
  ChatMessage,
  MatchDetailResponse,
  PublicUser,
  RealtimeEvent,
} from '@krikbuzz/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  AskMatchOutputSchema,
  type BoundedMatchContext,
} from '../../apps/api/src/ai/agents/ask-match-agent.js';
import type {
  CommentaryAgent,
  CommentaryDeliveryInput,
} from '../../apps/api/src/ai/agents/commentary-agent.js';
import type { ModerationAgent } from '../../apps/api/src/ai/agents/moderation-agent.js';
import {
  CommentaryWorker,
  type QueuedCommentaryDelivery,
} from '../../apps/api/src/ai/commentary-worker.js';
import { loadAiConfig, resolveReasoningForModel } from '../../apps/api/src/ai/config.js';
import {
  AiProviderError,
  AiSchemaError,
  OpenAiCompatibleGateway,
  getErrorAttempts,
} from '../../apps/api/src/ai/gateway.js';
import { ASK_MATCH_FIXTURE_CONTEXT } from '../../apps/api/src/ai/evals/fixtures.js';
import type { AuthService } from '../../apps/api/src/auth/service.js';
import type { EventBus } from '../../apps/api/src/realtime/pubsub.js';
import { createAppServer } from '../../apps/api/src/server.js';
import type {
  AiRepository,
  CompleteAiJobInput,
  CreateAiJobInput,
  FailAiJobInput,
  SaveCommentaryItem,
} from '../../apps/api/src/services/ai-repository.js';
import type { InteractionRepository } from '../../apps/api/src/services/interaction-repository.js';
import type { MatchRepository } from '../../apps/api/src/services/match-repository.js';
import { AiModerationService } from '../../apps/api/src/services/moderation.js';
import { SimulationManager } from '../../apps/api/src/simulation/simulator.js';

const ROOT = resolve(import.meta.dirname, '../..');

function makeDelivery(
  seq: number,
  overrides: Partial<QueuedCommentaryDelivery> = {},
): QueuedCommentaryDelivery {
  return {
    deliveryId: `demo:${seq}`,
    matchId: 'demo',
    seq,
    innings: 2,
    battingTeam: 'IND',
    over: 15,
    ballInOver: ((seq - 1) % 6) + 1,
    isLegal: true,
    strikerName: 'Virat Kohli',
    strikerScore: { runs: 42, balls: 28 },
    nonStrikerName: 'Hardik Pandya',
    bowlerName: 'Mitchell Starc',
    batterRuns: 1,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 1,
    isWicket: false,
    wicketType: null,
    dismissedPlayerName: null,
    displayLabel: '1',
    score: { runs: 138 + seq, wickets: 4, overs: '14.2' },
    ...overrides,
  };
}

class InMemoryAiRepository implements AiRepository {
  commentary = new Map<string, string>();
  jobs: Array<{
    id: string;
    matchId: string;
    userId: string | null;
    kind: string;
    status: 'queued' | 'running' | 'completed' | 'failed';
    payload: Record<string, unknown>;
    model: string | null;
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    errorMessage: string | null;
    attempts: number;
    latencyMs: number | null;
  }> = [];
  contexts = new Map<string, BoundedMatchContext>();

  async getCommentaryForDeliveries(
    deliveryIds: string[],
  ): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (const id of deliveryIds) {
      const line = this.commentary.get(id);
      if (line !== undefined) out.set(id, line);
    }
    return out;
  }

  async saveCommentaryBatch(
    _matchId: string,
    _model: string,
    items: SaveCommentaryItem[],
  ): Promise<SaveCommentaryItem[]> {
    const inserted: SaveCommentaryItem[] = [];
    for (const item of items) {
      if (this.commentary.has(item.deliveryId)) continue;
      this.commentary.set(item.deliveryId, item.line);
      inserted.push(item);
    }
    return inserted;
  }

  async createJob(input: CreateAiJobInput): Promise<string> {
    const id = `job-${this.jobs.length + 1}`;
    this.jobs.push({
      id,
      matchId: input.matchId,
      userId: input.userId ?? null,
      kind: input.kind,
      status: 'queued',
      payload: input.payload,
      model: input.model ?? null,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      errorMessage: null,
      attempts: 0,
      latencyMs: null,
    });
    return id;
  }

  async markJobRunning(jobId: string, attempts = 1): Promise<void> {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;
    job.status = 'running';
    job.attempts = attempts;
  }

  async completeJob(jobId: string, metrics: CompleteAiJobInput): Promise<void> {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;
    job.status = 'completed';
    job.model = metrics.model;
    job.inputTokens = metrics.inputTokens;
    job.cachedInputTokens = metrics.cachedInputTokens;
    job.outputTokens = metrics.outputTokens;
    job.estimatedCostUsd = metrics.estimatedCostUsd;
    job.attempts = metrics.attempts;
    job.latencyMs = metrics.latencyMs;
    if (metrics.payload) job.payload = metrics.payload;
  }

  async failJob(jobId: string, error: FailAiJobInput): Promise<void> {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return;
    job.status = 'failed';
    job.errorMessage = error.errorMessage;
    job.attempts = error.attempts;
    if (error.latencyMs !== undefined) job.latencyMs = error.latencyMs;
    if (error.model !== undefined) job.model = error.model;
    if (error.payload) job.payload = error.payload;
  }

  async getBoundedMatchContext(
    matchId: string,
  ): Promise<BoundedMatchContext | null> {
    return this.contexts.get(matchId) ?? null;
  }

  async getMatchAiTelemetry(
    matchId: string,
  ): Promise<AdminMatchStatusResponse['ai']> {
    const rows = this.jobs.filter((j) => j.matchId === matchId);
    let queued = 0;
    let completed = 0;
    let failed = 0;
    let inputTokens = 0;
    let cachedInputTokens = 0;
    let outputTokens = 0;
    let estimatedCostUsd = 0;
    for (const r of rows) {
      if (r.status === 'queued' || r.status === 'running') queued++;
      if (r.status === 'completed') completed++;
      if (r.status === 'failed') failed++;
      inputTokens += r.inputTokens;
      cachedInputTokens += r.cachedInputTokens;
      outputTokens += r.outputTokens;
      estimatedCostUsd += r.estimatedCostUsd;
    }
    return {
      queued,
      completed,
      failed,
      inputTokens,
      cachedInputTokens,
      outputTokens,
      estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
    };
  }
}

function createFakeEventBus() {
  const published: Array<{ channel: string; event: RealtimeEvent }> = [];
  const bus: EventBus = {
    backend: 'local',
    isConnected: () => true,
    async publish(channel, event) {
      published.push({ channel, event });
    },
    async subscribe() {
      return async () => {};
    },
    async close() {},
  };
  return { bus, published };
}

describe('Stage 5 — Schema, Config, Gateway Retry/Fallback', () => {
  it('defines ai.ts schema and generates SQL migration with commentary & jobs tables', () => {
    expect(existsSync(resolve(ROOT, 'apps/api/src/db/schema/ai.ts'))).toBe(true);
    const drizzleDir = resolve(ROOT, 'apps/api/drizzle');
    const sqlFiles = readdirSync(drizzleDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    expect(sqlFiles.length).toBeGreaterThanOrEqual(4);
    const allSql = sqlFiles
      .map((f) => readFileSync(resolve(drizzleDir, f), 'utf8'))
      .join('\n');

    expect(allSql).toMatch(/CREATE TABLE "ai_commentary"/);
    expect(allSql).toMatch(/CREATE TABLE "ai_jobs"/);
    expect(allSql).toMatch(/idx_ai_commentary_delivery/);
    expect(allSql).toMatch(/chk_ai_jobs_kind/);
    expect(allSql).toMatch(/chk_ai_jobs_status/);
  });

  it('loads default AI runtime config matching Stage 5 decisions', () => {
    const cfg = loadAiConfig({});
    expect(cfg.apiKey).toBeNull();
    expect(cfg.defaultModel).toBe('meta/muse-ember-1.1');
    expect(cfg.fallbackModel).toBe('openai/gpt-6-luna');
    expect(cfg.fallbackReasoningStyle).toBe('none');
    expect(cfg.maxAttempts).toBe(3);
    expect(cfg.commentaryBatchSize).toBe(3);
    expect(cfg.timeoutModerationMs).toBe(6_000);
    expect(cfg.reasoningEffort).toBe('minimal');
    expect(cfg.reasoningParamStyle).toBe('reasoning_object');
  });

  it('retries transient 500 errors and switches to fallbackModel on final attempt', async () => {
    const calls: Array<{ model: string; hasReasoning: boolean }> = [];
    const mockFetch: typeof fetch = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      calls.push({
        model: String(body.model),
        hasReasoning: Boolean(body.reasoning || body.reasoning_effort),
      });
      if (calls.length < 3) {
        return new Response('upstream error', { status: 500 });
      }
      return new Response(
        JSON.stringify({
          model: 'openai/gpt-6-luna',
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  answer: 'India are 142/4.',
                  refused: false,
                  factsUsed: ['innings.2.score'],
                }),
              },
            },
          ],
          usage: { prompt_tokens: 120, completion_tokens: 25 },
        }),
        { status: 200 },
      );
    });

    const gateway = new OpenAiCompatibleGateway({
      apiKey: 'test-key',
      baseUrl: 'https://api.example.invalid/v1',
      defaultReasoningParamStyle: 'reasoning_object',
      fallbackModel: 'openai/gpt-6-luna',
      fallbackReasoningParamStyle: 'none',
      maxAttempts: 3,
      retryDelayMs: 0,
      fetchImpl: mockFetch,
    });

    const result = await gateway.completeJson({
      model: 'meta/muse-ember-1.1',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: AskMatchOutputSchema,
      timeoutMs: 2_000,
      maxOutputTokens: 200,
      reasoningEffort: 'minimal',
    });

    expect(calls).toEqual([
      { model: 'meta/muse-ember-1.1', hasReasoning: true },
      { model: 'meta/muse-ember-1.1', hasReasoning: true },
      { model: 'openai/gpt-6-luna', hasReasoning: false },
    ]);
    expect(result.attempts).toBe(3);
    expect(result.model).toBe('openai/gpt-6-luna');
  });

  it('does not retry 401 authentication errors', async () => {
    const mockFetch: typeof fetch = vi.fn(
      async () => new Response('unauthorized', { status: 401 }),
    );
    const gateway = new OpenAiCompatibleGateway({
      apiKey: 'bad-key',
      baseUrl: 'https://api.example.invalid/v1',
      fallbackModel: 'openai/gpt-6-luna',
      maxAttempts: 3,
      retryDelayMs: 0,
      fetchImpl: mockFetch,
    });

    await expect(
      gateway.completeJson({
        model: 'meta/muse-ember-1.1',
        systemPrompt: 's',
        userPrompt: 'u',
        schema: AskMatchOutputSchema,
        timeoutMs: 1_000,
        maxOutputTokens: 50,
      }),
    ).rejects.toBeInstanceOf(AiProviderError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('does not retry 400 bad request errors and records exact attempts on exhausted retries', async () => {
    const badReqFetch: typeof fetch = vi.fn(
      async () => new Response('bad request', { status: 400 }),
    );
    const badGateway = new OpenAiCompatibleGateway({
      apiKey: 'test-key',
      baseUrl: 'https://api.example.invalid/v1',
      fallbackModel: 'openai/gpt-6-luna',
      maxAttempts: 3,
      retryDelayMs: 0,
      fetchImpl: badReqFetch,
    });
    await expect(
      badGateway.completeJson({
        model: 'meta/muse-ember-1.1',
        systemPrompt: 's',
        userPrompt: 'u',
        schema: AskMatchOutputSchema,
        timeoutMs: 1_000,
        maxOutputTokens: 50,
      }),
    ).rejects.toSatisfy((err: unknown) => getErrorAttempts(err) === 1);
    expect(badReqFetch).toHaveBeenCalledTimes(1);

    const failAllFetch: typeof fetch = vi.fn(
      async () => new Response('upstream down', { status: 502 }),
    );
    const retryGateway = new OpenAiCompatibleGateway({
      apiKey: 'test-key',
      baseUrl: 'https://api.example.invalid/v1',
      fallbackModel: 'openai/gpt-6-luna',
      maxAttempts: 3,
      retryDelayMs: 0,
      fetchImpl: failAllFetch,
    });
    await expect(
      retryGateway.completeJson({
        model: 'meta/muse-ember-1.1',
        systemPrompt: 's',
        userPrompt: 'u',
        schema: AskMatchOutputSchema,
        timeoutMs: 1_000,
        maxOutputTokens: 50,
      }),
    ).rejects.toSatisfy((err: unknown) => getErrorAttempts(err) === 3);
    expect(failAllFetch).toHaveBeenCalledTimes(3);
  });

  it('strips reasoning params when agent overrides to fallbackModel', () => {
    const cfg = loadAiConfig({});
    expect(resolveReasoningForModel('meta/muse-ember-1.1', cfg)).toEqual({
      reasoningParamStyle: 'reasoning_object',
      reasoningEffort: 'minimal',
    });
    expect(resolveReasoningForModel('openai/gpt-6-luna', cfg)).toEqual({
      reasoningParamStyle: 'none',
      reasoningEffort: undefined,
    });
  });

  it('keeps PostgresAiRepository.getBoundedMatchContext free of full deliveries scan', () => {
    const source = readFileSync(
      resolve(ROOT, 'apps/api/src/services/ai-repository.ts'),
      'utf8',
    );
    expect(source).toContain('.groupBy(deliveries.inningsId, deliveries.strikerId)');
    expect(source).toContain('.groupBy(deliveries.inningsId, deliveries.bowlerId)');
    expect(source).toContain('.limit(12)');
    expect(source).not.toContain('computeBatterStats(');
    expect(source).not.toContain('computeBowlerStats(');
  });
});

describe('Stage 5 — CommentaryWorker batching, idempotency & fault isolation', () => {
  it('batches 3 deliveries immediately, persists once, and publishes commentary events', async () => {
    const aiRepo = new InMemoryAiRepository();
    const { bus, published } = createFakeEventBus();
    const generateBatch = vi.fn(
      async (deliveries: CommentaryDeliveryInput[]) => ({
        data: {
          commentaries: deliveries.map((d) => ({
            seq: d.seq,
            line: `Ball ${d.seq}: clean cricket action recorded.`,
          })),
        },
        model: 'meta/muse-ember-1.1',
        inputTokens: 300,
        cachedInputTokens: 120,
        outputTokens: 60,
        reasoningTokens: 0,
        estimatedCostUsd: 0.00004,
        latencyMs: 180,
        finishReason: 'stop',
        rawUsage: {},
        attempts: 1,
      }),
    );

    const worker = new CommentaryWorker({
      agent: { generateBatch } as Pick<CommentaryAgent, 'generateBatch'>,
      aiRepo,
      eventBus: bus,
      batchSize: 3,
      maxWaitMs: 10_000,
    });

    worker.enqueue(makeDelivery(1));
    worker.enqueue(makeDelivery(2));
    expect(generateBatch).not.toHaveBeenCalled();

    worker.enqueue(makeDelivery(3));
    await worker.flushAll();

    expect(generateBatch).toHaveBeenCalledTimes(1);
    expect(aiRepo.commentary.size).toBe(3);
    expect(published).toHaveLength(3);
    expect(published[0]?.event).toMatchObject({
      type: 'commentary',
      matchId: 'demo',
      seq: 1,
    });
    expect(aiRepo.jobs[0]?.status).toBe('completed');
    expect(aiRepo.jobs[0]?.cachedInputTokens).toBe(120);

    // Enqueuing already-commented deliveries triggers ZERO new agent calls
    worker.enqueue(makeDelivery(1));
    worker.enqueue(makeDelivery(2));
    worker.enqueue(makeDelivery(3));
    await worker.flushAll();
    expect(generateBatch).toHaveBeenCalledTimes(1);
    expect(published).toHaveLength(3);

    await worker.shutdown();
  });

  it('flushes a partial batch after maxWaitMs elapses', async () => {
    const aiRepo = new InMemoryAiRepository();
    const { bus, published } = createFakeEventBus();
    const generateBatch = vi.fn(
      async (deliveries: CommentaryDeliveryInput[]) => ({
        data: {
          commentaries: deliveries.map((d) => ({
            seq: d.seq,
            line: `Single delivery commentary for seq ${d.seq}.`,
          })),
        },
        model: 'meta/muse-ember-1.1',
        inputTokens: 100,
        cachedInputTokens: 0,
        outputTokens: 20,
        reasoningTokens: 0,
        estimatedCostUsd: 0.00001,
        latencyMs: 90,
        finishReason: 'stop',
        rawUsage: {},
        attempts: 1,
      }),
    );

    const worker = new CommentaryWorker({
      agent: { generateBatch },
      aiRepo,
      eventBus: bus,
      batchSize: 3,
      maxWaitMs: 60,
    });

    worker.enqueue(makeDelivery(10));
    await new Promise((r) => setTimeout(r, 120));
    await worker.shutdown();

    expect(generateBatch).toHaveBeenCalledTimes(1);
    expect(published).toHaveLength(1);
  });

  it('records failed job cleanly when provider fails without throwing out of simulator hook', async () => {
    const aiRepo = new InMemoryAiRepository();
    const { bus } = createFakeEventBus();
    const generateBatch = vi.fn(async () => {
      throw new AiProviderError('Provider down', 503);
    });

    const worker = new CommentaryWorker({
      agent: { generateBatch },
      aiRepo,
      eventBus: bus,
      batchSize: 1,
    });

    worker.enqueue(makeDelivery(55));
    await worker.flushAll();
    await worker.shutdown();

    expect(aiRepo.jobs[0]?.status).toBe('failed');
    expect(aiRepo.jobs[0]?.errorMessage).toContain('Provider down');
    expect(aiRepo.commentary.size).toBe(0);
  });

  it('keeps simulator tick fast and succeeding when onBallCommitted throws', async () => {
    const { bus, published } = createFakeEventBus();
    const ballEvent: BallEvent = {
      type: 'ball',
      seq: 1,
      matchId: 'demo',
      innings: 1,
      over: 1,
      ballInOver: 1,
      isLegal: true,
      batterRuns: 4,
      extraType: 'none',
      extraRuns: 0,
      totalRuns: 4,
      isWicket: false,
      wicketType: null,
      displayLabel: '4',
      score: { runs: 4, wickets: 0, overs: '0.1', runRate: 24 },
      commentary: null,
      createdAt: new Date().toISOString(),
    };

    const repo = {
      commitNextDelivery: vi.fn(async () => ({
        ball: ballEvent,
        matchStatus: 'live' as const,
        currentInnings: 1 as const,
        target: null,
        resultSummary: null,
        statusChanged: false,
        overCompleted: false,
        completedOver: null,
        inningsEnded: false,
        matchEnded: false,
        commentaryPayload: makeDelivery(1),
      })),
    } as unknown as MatchRepository;

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sim = new SimulationManager(repo, bus, {
      onBallCommitted: () => {
        throw new Error('AI queue crashed');
      },
    });

    const ok = await sim.tick('demo');
    expect(ok).toBe(true);
    expect(published).toHaveLength(1);
    expect(published[0]?.event.type).toBe('ball');
    errSpy.mockRestore();
    await sim.shutdown();
  });
});

describe('Stage 5 — HTTP contracts: /ask, fail-closed chat moderation, /admin AI telemetry', () => {
  const fanUser: PublicUser = {
    id: 'user-fan-1',
    name: 'Mohan',
    email: 'mohan@example.com',
    role: 'fan',
  };
  const adminUser: PublicUser = {
    id: 'user-admin-1',
    name: 'Admin',
    email: 'admin@example.com',
    role: 'admin',
  };

  async function startTestServer(opts: {
    askImpl: (input: {
      question: string;
      context: BoundedMatchContext;
    }) => Promise<unknown>;
    modImpl: (input: { matchId: string; text: string }) => Promise<unknown>;
  }) {
    const aiRepo = new InMemoryAiRepository();
    aiRepo.contexts.set('demo', ASK_MATCH_FIXTURE_CONTEXT);
    const { bus, published } = createFakeEventBus();
    const savedChat: ChatMessage[] = [];

    const matchRepo: Partial<MatchRepository> = {
      matchExists: async (id) => id === 'demo',
      getMatchDetail: async (id) =>
        id === 'demo'
          ? ({
              match: {
                id: 'demo',
                title: 'IND vs AUS',
                teamA: { code: 'IND', name: 'India' },
                teamB: { code: 'AUS', name: 'Australia' },
                format: 'T20',
                maxOvers: 20,
                status: 'live',
                currentInnings: 2,
                lastSeq: 87,
                target: 185,
                resultSummary: null,
                score: { runs: 142, wickets: 4, overs: '14.3', runRate: 9.79 },
                requiredRunRate: 7.82,
                activeViewers: 5,
                updatedAt: new Date().toISOString(),
              },
              innings: [],
              currentInnings: null,
              recentBalls: [],
              simulation: {
                matchId: 'demo',
                mode: 'MANUAL',
                isRunning: false,
                intervalMs: 2500,
                leaseOwner: null,
                leaseExpiresAt: null,
                startedAt: null,
                lastViewerAt: null,
                lastSeq: 87,
                activeViewers: 5,
                lastError: null,
              },
              openPredictionWindow: null,
            } as MatchDetailResponse)
          : null,
    };

    const interactionRepo: Partial<InteractionRepository> = {
      saveChatMessage: async (matchId, userId, displayName, text) => {
        const msg: ChatMessage = {
          id: `msg-${savedChat.length + 1}`,
          matchId,
          userId,
          displayName,
          text,
          createdAt: new Date().toISOString(),
        };
        savedChat.push(msg);
        return msg;
      },
      getChatHistory: async () => savedChat,
    };

    const authService: Partial<AuthService> = {
      validateBearerToken: async (token) => {
        if (token === 'fan-token') return fanUser;
        if (token === 'admin-token') return adminUser;
        return null;
      },
    };

    const moderation = new AiModerationService(
      { check: opts.modImpl } as unknown as Pick<ModerationAgent, 'check'>,
      aiRepo,
    );

    const ctx = createAppServer({
      repo: matchRepo as MatchRepository,
      interactionRepo: interactionRepo as InteractionRepository,
      authService: authService as AuthService,
      aiRepo,
      askMatchAgent: { answer: opts.askImpl } as never,
      moderation,
      eventBus: bus,
      checkDatabase: async () => 'connected',
      valkeyConfigured: false,
    });

    await new Promise<void>((resolve) => ctx.server.listen(0, resolve));
    const port = (ctx.server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    return {
      baseUrl,
      aiRepo,
      savedChat,
      published,
      close: () => ctx.close(),
    };
  }

  it('enforces auth, validation, grounding, refusal, and 503 failure on POST /api/matches/:id/ask', async () => {
    const askMock = vi.fn();
    const srv = await startTestServer({
      askImpl: askMock,
      modImpl: async () => ({
        data: {
          decision: 'ALLOW',
          category: 'none',
          reason: 'ok',
          confidence: 0.99,
        },
        model: 'meta/muse-ember-1.1',
        inputTokens: 50,
        cachedInputTokens: 10,
        outputTokens: 15,
        reasoningTokens: 0,
        estimatedCostUsd: 0.00001,
        latencyMs: 120,
        finishReason: 'stop',
        rawUsage: {},
        attempts: 1,
      }),
    });

    try {
      // 401 unauthenticated
      const unauth = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Score?' }),
      });
      expect(unauth.status).toBe(401);

      // 400 empty question
      const empty = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ question: '   ' }),
      });
      expect(empty.status).toBe(400);

      // 404 unknown match
      const missing = await fetch(`${srv.baseUrl}/api/matches/unknown/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ question: 'Score?' }),
      });
      expect(missing.status).toBe(404);

      // 200 grounded answer
      askMock.mockResolvedValueOnce({
        data: {
          answer: 'India are 142/4 after 14.3 overs.',
          refused: false,
          factsUsed: ['innings.2.score'],
        },
        model: 'meta/muse-ember-1.1',
        inputTokens: 400,
        cachedInputTokens: 200,
        outputTokens: 30,
        reasoningTokens: 0,
        estimatedCostUsd: 0.00005,
        latencyMs: 220,
        finishReason: 'stop',
        rawUsage: {},
        attempts: 1,
      });

      const okRes = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ question: 'What is India score?' }),
      });
      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson).toMatchObject({
        answer: 'India are 142/4 after 14.3 overs.',
        refused: false,
        groundedSeq: ASK_MATCH_FIXTURE_CONTEXT.asOfSeq,
      });

      // 503 when agent fails
      askMock.mockRejectedValueOnce(new AiProviderError('timeout', 504));
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const failRes = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ question: 'Who wins?' }),
      });
      errSpy.mockRestore();
      expect(failRes.status).toBe(503);

      // Admin telemetry reflects both completed and failed Ask jobs
      const adminRes = await fetch(
        `${srv.baseUrl}/api/admin/matches/demo/status`,
        { headers: { Authorization: 'Bearer admin-token' } },
      );
      expect(adminRes.status).toBe(200);
      const adminJson = (await adminRes.json()) as AdminMatchStatusResponse;
      expect(adminJson.ai.completed).toBe(1);
      expect(adminJson.ai.failed).toBe(1);
      expect(adminJson.ai.inputTokens).toBe(400);
      expect(adminJson.ai.cachedInputTokens).toBe(200);
      expect(adminJson.ai.outputTokens).toBe(30);

      // Rate limit: 5/min per user (already consumed 2 above -> 3 more allowed, 6th -> 429)
      for (let i = 0; i < 3; i++) {
        askMock.mockResolvedValueOnce({
          data: {
            answer: 'India are 142/4.',
            refused: false,
            factsUsed: ['innings.2.score'],
          },
          model: 'meta/muse-ember-1.1',
          inputTokens: 100,
          cachedInputTokens: 0,
          outputTokens: 15,
          reasoningTokens: 0,
          estimatedCostUsd: 0.00001,
          latencyMs: 100,
          finishReason: 'stop',
          rawUsage: {},
          attempts: 1,
        });
        const ok = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer fan-token',
          },
          body: JSON.stringify({ question: `Quick stat check ${i + 1}?` }),
        });
        expect(ok.status).toBe(200);
      }

      const callsBeforeLimit = askMock.mock.calls.length;
      const contextSpy = vi.spyOn(srv.aiRepo, 'getBoundedMatchContext');
      const limited = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ question: 'One too many?' }),
      });
      expect(limited.status).toBe(429);
      expect(limited.headers.get('retry-after')).toBeTruthy();
      expect(askMock).toHaveBeenCalledTimes(callsBeforeLimit);
      expect(contextSpy).not.toHaveBeenCalled();

      // Extra unexpected body keys rejected with 400
      const extraField = await fetch(`${srv.baseUrl}/api/matches/demo/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ question: 'Score?', role: 'admin' }),
      });
      expect(extraField.status).toBe(400);
      contextSpy.mockRestore();
    } finally {
      await srv.close();
    }
  });

  it('returns 422 on blocked chat, 503 fail-closed on outage, and 201 on allowed chat', async () => {
    const modMock = vi.fn();
    const srv = await startTestServer({
      askImpl: async () => {
        throw new Error('unused');
      },
      modImpl: modMock,
    });

    try {
      // BLOCK -> 422, nothing saved or broadcast
      modMock.mockResolvedValueOnce({
        data: {
          decision: 'BLOCK',
          category: 'harassment',
          reason: 'Abusive language is not allowed.',
          confidence: 0.97,
        },
        model: 'meta/muse-ember-1.1',
        inputTokens: 80,
        cachedInputTokens: 0,
        outputTokens: 20,
        reasoningTokens: 0,
        estimatedCostUsd: 0.00001,
        latencyMs: 110,
        finishReason: 'stop',
        rawUsage: {},
        attempts: 1,
      });

      const blocked = await fetch(`${srv.baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ text: 'abusive test payload' }),
      });
      expect(blocked.status).toBe(422);
      expect(srv.savedChat).toHaveLength(0);
      expect(srv.published).toHaveLength(0);

      // Provider outage -> 503 fail closed, nothing saved or broadcast
      modMock.mockRejectedValueOnce(new AiProviderError('network down'));
      const outage = await fetch(`${srv.baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ text: 'should fail closed' }),
      });
      expect(outage.status).toBe(503);
      expect(srv.savedChat).toHaveLength(0);
      expect(srv.published).toHaveLength(0);

      // Schema failure after retries -> 503 fail closed, records propagated attempts=3
      modMock.mockRejectedValueOnce(
        new AiSchemaError('invalid verdict json', '{bad}', 3),
      );
      const schemaFail = await fetch(`${srv.baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ text: 'schema error fail closed' }),
      });
      expect(schemaFail.status).toBe(503);
      expect(srv.aiRepo.jobs.at(-1)?.attempts).toBe(3);
      expect(srv.savedChat).toHaveLength(0);
      expect(srv.published).toHaveLength(0);

      // ALLOW -> 201, saved & broadcast
      modMock.mockResolvedValueOnce({
        data: {
          decision: 'ALLOW',
          category: 'none',
          reason: 'Clean cricket banter.',
          confidence: 0.99,
        },
        model: 'meta/muse-ember-1.1',
        inputTokens: 80,
        cachedInputTokens: 40,
        outputTokens: 20,
        reasoningTokens: 0,
        estimatedCostUsd: 0.00001,
        latencyMs: 95,
        finishReason: 'stop',
        rawUsage: {},
        attempts: 1,
      });

      const allowed = await fetch(`${srv.baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer fan-token',
        },
        body: JSON.stringify({ text: 'What a shot Kohli!' }),
      });
      expect(allowed.status).toBe(201);
      expect(srv.savedChat).toHaveLength(1);
      expect(srv.published).toHaveLength(1);
      expect(srv.published[0]?.event.type).toBe('chat');
    } finally {
      await srv.close();
    }
  });
});
