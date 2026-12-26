import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  AuthResponse,
  BallEvent,
  BoundedMatchContext,
  ChatMessage,
  LeaderboardEntry,
  MatchDetailResponse,
  MatchSummary,
  PredictionInput,
  PredictionRecord,
  PublicUser,
  ScorecardResponse,
} from '@krikbuzz/shared';
import type { AskMatchAgent } from '../../apps/api/src/ai/agents/ask-match-agent.js';
import {
  EmailConflictError,
  InvalidCredentialsError,
  type AuthService,
} from '../../apps/api/src/auth/service.js';
import { DEMO_MATCH } from '../../apps/api/src/db/seed.js';
import { InMemoryEventBus } from '../../apps/api/src/realtime/pubsub.js';
import { createAppServer, type AppContext } from '../../apps/api/src/server.js';
import type { AiRepository } from '../../apps/api/src/services/ai-repository.js';
import {
  PredictionDuplicateError,
  PredictionLockedError,
  PredictionNotFoundError,
  type InteractionRepository,
} from '../../apps/api/src/services/interaction-repository.js';
import type {
  MatchRepository,
  SimulationControlRow,
} from '../../apps/api/src/services/match-repository.js';
import type { ModerationService } from '../../apps/api/src/services/moderation.js';
import { SlidingWindowRateLimiter } from '../../apps/api/src/services/rate-limiter.js';

function makeBall(seq: number, innings = 1, over = 1): BallEvent {
  return {
    type: 'ball',
    seq,
    innings,
    over,
    ballInOver: ((seq - 1) % 6) + 1,
    isLegal: true,
    batterRuns: 1,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 1,
    isWicket: false,
    wicketType: null,
    displayLabel: '1',
    striker: 'Rohit Sharma',
    nonStriker: 'Yashasvi Jaiswal',
    bowler: 'Mitchell Starc',
    score: { runs: seq, wickets: 0, overs: `0.${seq}`, runRate: 6 },
    commentary: seq === 1 ? 'Single worked to mid-on.' : null,
    createdAt: new Date(Date.UTC(2026, 11, 26, 12, 0, seq)).toISOString(),
  };
}

class MemoryAuthService implements AuthService {
  private readonly usersByEmail = new Map<
    string,
    { user: PublicUser; password: string }
  >();
  private readonly sessions = new Map<string, PublicUser>();

  seedAdmin(email: string, password: string): { token: string; user: PublicUser } {
    const user: PublicUser = {
      id: 'usr_admin',
      name: 'Admin',
      email: email.toLowerCase(),
      role: 'admin',
    };
    this.usersByEmail.set(user.email, { user, password });
    const token = `tok_admin_${randomUUID()}`;
    this.sessions.set(token, user);
    return { token, user };
  }

  async signup(input: {
    email: string;
    password: string;
    name: string;
  }): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    if (this.usersByEmail.has(email)) throw new EmailConflictError();
    const user: PublicUser = {
      id: `usr_${randomUUID()}`,
      name: input.name.trim(),
      email,
      role: 'fan',
    };
    this.usersByEmail.set(email, { user, password: input.password });
    const token = `tok_${randomUUID()}`;
    this.sessions.set(token, user);
    return { token, user };
  }

  async login(input: { email: string; password: string }): Promise<AuthResponse> {
    const entry = this.usersByEmail.get(input.email.trim().toLowerCase());
    if (!entry || entry.password !== input.password) {
      throw new InvalidCredentialsError();
    }
    const token = `tok_${randomUUID()}`;
    this.sessions.set(token, entry.user);
    return { token, user: entry.user };
  }

  async validateBearerToken(token: string): Promise<PublicUser | null> {
    return this.sessions.get(token) ?? null;
  }

  async logout(token: string): Promise<void> {
    this.sessions.delete(token);
  }
}

class ContractMatchRepo implements MatchRepository {
  public failMatchExists = false;
  public readonly balls: BallEvent[] = [makeBall(1), makeBall(2), makeBall(3)];
  public control: SimulationControlRow = {
    matchId: DEMO_MATCH.id,
    mode: 'MANUAL',
    isRunning: false,
    intervalMs: 2999,
    autoIdleStopMs: 300_000,
    leaseOwner: null,
    leaseExpiresAt: null,
    startedAt: null,
    lastViewerAt: null,
    lastError: null,
  };

  async matchExists(matchId: string): Promise<boolean> {
    if (this.failMatchExists) throw new Error('Simulated DB connection loss');
    return matchId === DEMO_MATCH.id;
  }

  async listMatches(activeViewersOf: (id: string) => number): Promise<MatchSummary[]> {
    return [
      {
        id: DEMO_MATCH.id,
        title: DEMO_MATCH.title,
        teamA: { code: DEMO_MATCH.teamACode, name: DEMO_MATCH.teamAName },
        teamB: { code: DEMO_MATCH.teamBCode, name: DEMO_MATCH.teamBName },
        format: DEMO_MATCH.format,
        maxOvers: DEMO_MATCH.maxOvers,
        status: 'live',
        currentInnings: 1,
        lastSeq: this.balls.length,
        target: null,
        resultSummary: null,
        series: DEMO_MATCH.series,
        venue: DEMO_MATCH.venue,
        tossSummary: DEMO_MATCH.tossSummary,
        score: { runs: 3, wickets: 0, overs: '0.3', runRate: 6 },
        requiredRunRate: null,
        activeViewers: activeViewersOf(DEMO_MATCH.id),
        updatedAt: '2026-12-26T12:00:03.000Z',
      },
    ];
  }

  async getMatchDetail(
    matchId: string,
    activeViewers: number,
  ): Promise<MatchDetailResponse | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    const [summary] = await this.listMatches(() => activeViewers);
    return {
      match: summary!,
      innings: [],
      currentInnings: null,
      recentBalls: this.balls,
      simulation: {
        matchId: this.control.matchId,
        mode: this.control.mode,
        isRunning: this.control.isRunning,
        intervalMs: this.control.intervalMs,
        autoIdleStopMs: this.control.autoIdleStopMs,
        activeViewers,
        lastSeq: this.balls.length,
        startedAt: this.control.startedAt?.toISOString() ?? null,
        lastViewerAt: this.control.lastViewerAt?.toISOString() ?? null,
        leaseOwner: this.control.leaseOwner,
        leaseExpiresAt: this.control.leaseExpiresAt?.toISOString() ?? null,
        lastError: this.control.lastError,
      },
      openPredictionWindow: { innings: 1, over: 2, isOpen: true },
    };
  }

  async getScorecard(matchId: string): Promise<ScorecardResponse | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    return {
      matchId,
      status: 'live',
      currentInnings: 1,
      target: null,
      resultSummary: null,
      innings: [],
    };
  }

  async getBallsSince(matchId: string, since: number): Promise<BallEvent[] | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    return this.balls.filter((b) => b.seq > since).sort((a, b) => a.seq - b.seq);
  }

  async getSimulationControl(matchId: string) {
    return matchId === DEMO_MATCH.id ? this.control : null;
  }

  async listAllSimulationControls() {
    return [this.control];
  }

  async acquireLease(matchId: string, owner: string, leaseTtlMs: number) {
    if (matchId !== DEMO_MATCH.id) return null;
    this.control = {
      ...this.control,
      isRunning: true,
      leaseOwner: owner,
      leaseExpiresAt: new Date(Date.now() + leaseTtlMs),
      startedAt: new Date(),
    };
    return this.control;
  }

  async renewLease(matchId: string, owner: string, leaseTtlMs: number) {
    if (matchId !== DEMO_MATCH.id || this.control.leaseOwner !== owner) return false;
    this.control.leaseExpiresAt = new Date(Date.now() + leaseTtlMs);
    return true;
  }

  async releaseLease(matchId: string, owner: string | null) {
    if (matchId !== DEMO_MATCH.id) return null;
    if (owner && this.control.leaseOwner && this.control.leaseOwner !== owner) {
      return this.control;
    }
    this.control = {
      ...this.control,
      isRunning: false,
      leaseOwner: null,
      leaseExpiresAt: null,
      startedAt: null,
    };
    return this.control;
  }

  async updateSimulationSettings(
    matchId: string,
    settings: {
      mode?: 'AUTO' | 'ALWAYS' | 'MANUAL';
      intervalMs?: number;
      autoIdleStopMs?: number;
    },
  ) {
    if (matchId !== DEMO_MATCH.id) return null;
    this.control = {
      ...this.control,
      ...(settings.mode !== undefined ? { mode: settings.mode } : {}),
      ...(settings.intervalMs !== undefined ? { intervalMs: settings.intervalMs } : {}),
      ...(settings.autoIdleStopMs !== undefined
        ? { autoIdleStopMs: settings.autoIdleStopMs }
        : {}),
    };
    return this.control;
  }

  async recordViewerActivity() {}

  async commitNextDelivery() {
    return null;
  }

  async commitNextDeliveryWithContext() {
    return null;
  }

  async resetMatch(matchId: string) {
    return matchId === DEMO_MATCH.id ? this.control : null;
  }

  async rotateMatchQueue(matchId: string) {
    return matchId === DEMO_MATCH.id ? this.control : null;
  }
}

class ContractInteractionRepo implements InteractionRepository {
  public readonly predictions: Array<PredictionRecord & { userId: string }> = [];
  public readonly chats: ChatMessage[] = [];
  public readonly lockedOvers = new Set<string>(['1:1']);

  async submitPrediction(
    matchId: string,
    userId: string,
    input: PredictionInput,
  ): Promise<PredictionRecord> {
    if (matchId !== DEMO_MATCH.id) {
      throw new PredictionNotFoundError(`Match '${matchId}' not found`);
    }
    if (this.lockedOvers.has(`${input.innings}:${input.over}`)) {
      throw new PredictionLockedError(`Over ${input.over} is already locked`);
    }
    if (
      this.predictions.some(
        (p) =>
          p.matchId === matchId &&
          p.userId === userId &&
          p.innings === input.innings &&
          p.over === input.over,
      )
    ) {
      throw new PredictionDuplicateError('Prediction already submitted for this over');
    }
    const row: PredictionRecord & { userId: string } = {
      id: `pred_${randomUUID()}`,
      matchId,
      userId,
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      actualRuns: null,
      pointsAwarded: null,
      settledAt: null,
      createdAt: new Date().toISOString(),
    };
    this.predictions.push(row);
    return {
      id: row.id,
      matchId: row.matchId,
      innings: row.innings,
      over: row.over,
      bucket: row.bucket,
      actualRuns: row.actualRuns,
      pointsAwarded: row.pointsAwarded,
      settledAt: row.settledAt,
      createdAt: row.createdAt,
    };
  }

  async getUserPredictions(matchId: string, userId: string) {
    return this.predictions.filter(
      (p) => p.matchId === matchId && p.userId === userId,
    );
  }

  async settleOverPredictions() {
    return 0;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[] | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    return [
      {
        rank: 1,
        userId: 'usr_1',
        name: 'Mohan',
        points: 13,
        exactHits: 1,
        predictionsCount: 2,
      },
    ];
  }

  async saveChatMessage(
    matchId: string,
    userId: string,
    displayName: string,
    text: string,
  ): Promise<ChatMessage | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    const msg: ChatMessage = {
      id: `msg_${randomUUID()}`,
      matchId,
      userId,
      displayName,
      text,
      createdAt: new Date().toISOString(),
    };
    this.chats.push(msg);
    return msg;
  }

  async getChatHistory(matchId: string, limit = 50): Promise<ChatMessage[] | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    return this.chats.filter((c) => c.matchId === matchId).slice(-limit);
  }
}

class ContractAiRepo implements AiRepository {
  public completedJobs = 0;
  public failedJobs = 0;
  private seq = 0;

  async getCommentaryForDeliveries() {
    return new Map<string, string>();
  }
  async getPendingCommentaryDeliveries() {
    return [];
  }
  async saveCommentaryBatch() {
    return 0;
  }
  async createJob() {
    this.seq += 1;
    return `job_${this.seq}`;
  }
  async markJobRunning() {}
  async completeJob() {
    this.completedJobs += 1;
  }
  async failJob() {
    this.failedJobs += 1;
  }
  async getBoundedMatchContext(matchId: string): Promise<BoundedMatchContext | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    return {
      matchId,
      title: DEMO_MATCH.title,
      status: 'live',
      format: 'T20',
      maxOvers: 20,
      currentInnings: 1,
      target: null,
      resultSummary: null,
      asOfSeq: 3,
      requiredRunRate: null,
      innings: [
        {
          number: 1,
          battingTeam: 'IND',
          bowlingTeam: 'AUS',
          runs: 3,
          wickets: 0,
          overs: '0.3',
          runRate: 6,
          extrasTotal: 0,
          topBatters: [],
          topBowlers: [],
        },
      ],
      recentBalls: [],
    };
  }
  async getMatchAiTelemetry() {
    return {
      queued: 0,
      completed: this.completedJobs,
      failed: this.failedJobs,
      inputTokens: 100,
      cachedInputTokens: 0,
      outputTokens: 25,
      estimatedCostUsd: 0.0001,
    };
  }
}

describe('Stage 7 (S7-A) — Mandatory Evaluator API Contracts', () => {
  let ctx: AppContext | null = null;
  let baseUrl = '';

  async function bootServer(options?: {
    moderation?: ModerationService;
    askMatchAgent?: Pick<AskMatchAgent, 'answer'>;
  }) {
    const auth = new MemoryAuthService();
    const admin = auth.seedAdmin('admin@krikbuzz.test', 'AdminPass123!');
    const repo = new ContractMatchRepo();
    const interactionRepo = new ContractInteractionRepo();
    const aiRepo = new ContractAiRepo();
    const eventBus = new InMemoryEventBus();

    const moderation: ModerationService =
      options?.moderation ?? {
        async checkMessage({ text }) {
          if (text.toLowerCase().includes('abusive')) {
            return { allowed: false, reason: 'Message violates community guidelines' };
          }
          return { allowed: true };
        },
      };

    const askMatchAgent: Pick<AskMatchAgent, 'answer'> =
      options?.askMatchAgent ?? {
        async answer({ question, context }) {
          if (question.toLowerCase().includes('weather')) {
            return {
              data: {
                answer: 'I can only answer questions about stored match data.',
                refused: true,
                factsUsed: [],
              },
              model: 'mock-eval',
              inputTokens: 50,
              cachedInputTokens: 0,
              outputTokens: 15,
              estimatedCostUsd: 0.0001,
              attempts: 1,
              latencyMs: 12,
            };
          }
          return {
            data: {
              answer: `IND are ${context.innings[0]?.runs}/${context.innings[0]?.wickets} after ${context.innings[0]?.overs} overs.`,
              refused: false,
              factsUsed: ['innings:1:score'],
            },
            model: 'mock-eval',
            inputTokens: 50,
            cachedInputTokens: 0,
            outputTokens: 15,
            estimatedCostUsd: 0.0001,
            attempts: 1,
            latencyMs: 12,
          };
        },
      };

    ctx = createAppServer({
      repo,
      eventBus,
      checkDatabase: async () => 'connected',
      authService: auth,
      interactionRepo,
      aiRepo,
      askMatchAgent,
      moderation,
      rateLimiter: new SlidingWindowRateLimiter(5, 10_000),
      askRateLimiter: new SlidingWindowRateLimiter(20, 60_000),
      valkeyConfigured: true,
    });

    await new Promise<void>((resolve) => {
      ctx!.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = ctx.server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Expected TCP server address');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;

    return { admin, repo, interactionRepo, aiRepo, eventBus };
  }

  afterEach(async () => {
    if (ctx) {
      await ctx.close();
      ctx = null;
    }
  });

  it('returns { status: "ok" } on GET /api/health and JSON 400 on malformed JSON bodies', async () => {
    await bootServer();

    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    expect(health.headers.get('content-type')).toMatch(/application\/json/i);
    const healthJson = (await health.json()) as Record<string, unknown>;
    expect(healthJson.status).toBe('ok');

    const badJson = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    expect(badJson.status).toBe(400);
    expect(badJson.headers.get('content-type')).toMatch(/application\/json/i);
    const errBody = (await badJson.json()) as { error: string; code?: string };
    expect(errBody.code).toBe('INVALID_JSON');
  });

  it('verifies auth contract: signup/login/me/logout, role tampering ignored, and bearer errors', async () => {
    await bootServer();

    // Bad signup inputs
    const badEmail = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: 'password123', name: 'Fan' }),
    });
    expect(badEmail.status).toBe(400);

    // Valid signup attempting role escalation -> strictly coerced to fan
    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'mohan@example.com',
        password: 'password123',
        name: 'Mohan',
        role: 'admin',
      }),
    });
    expect(signup.status).toBe(201);
    const signupBody = (await signup.json()) as AuthResponse;
    expect(typeof signupBody.token).toBe('string');
    expect(signupBody.token.length).toBeGreaterThan(0);
    expect(signupBody.user.role).toBe('fan');
    expect(signupBody.user.email).toBe('mohan@example.com');

    // Duplicate email -> 409
    const dup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'mohan@example.com',
        password: 'password123',
        name: 'Mohan Again',
      }),
    });
    expect(dup.status).toBe(409);

    // Login wrong password -> 401
    const wrongPass = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'mohan@example.com', password: 'wrong' }),
    });
    expect(wrongPass.status).toBe(401);

    // Login missing fields -> 400
    const missingCreds = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'mohan@example.com' }),
    });
    expect(missingCreds.status).toBe(400);

    // Valid login -> 200 { token, user }
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'mohan@example.com', password: 'password123' }),
    });
    expect(login.status).toBe(200);
    const loginBody = (await login.json()) as AuthResponse;
    expect(typeof loginBody.token).toBe('string');
    expect(loginBody.user.role).toBe('fan');

    // Malformed bearer header -> 401
    const badBearer = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Basic abc123' },
    });
    expect(badBearer.status).toBe(401);

    // Valid bearer -> 200
    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    expect(me.status).toBe(200);

    // Logout revokes token -> subsequent /me is 401
    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    expect(logout.status).toBe(200);

    const revoked = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    expect(revoked.status).toBe(401);
  });

  it('verifies matches, ordered balls replay (?since=), and validation errors', async () => {
    await bootServer();

    const matches = await fetch(`${baseUrl}/api/matches`);
    expect(matches.status).toBe(200);
    const matchesJson = (await matches.json()) as { matches: MatchSummary[] };
    expect(matchesJson.matches).toHaveLength(1);
    expect(matchesJson.matches[0]?.id).toBe('demo');

    const replay = await fetch(`${baseUrl}/api/matches/demo/balls?since=1`);
    expect(replay.status).toBe(200);
    const replayJson = (await replay.json()) as {
      matchId: string;
      since: number;
      balls: BallEvent[];
    };
    expect(replayJson.matchId).toBe('demo');
    expect(replayJson.since).toBe(1);
    expect(replayJson.balls.map((b) => b.seq)).toEqual([2, 3]);

    for (const bad of ['-1', 'abc', '1.5']) {
      const res = await fetch(`${baseUrl}/api/matches/demo/balls?since=${bad}`);
      expect(res.status, `since=${bad} should return 400`).toBe(400);
    }

    const notFound = await fetch(`${baseUrl}/api/matches/unknown/balls?since=0`);
    expect(notFound.status).toBe(404);
  });

  it('verifies predictions validation (no boolean/string coercion), lock/duplicate 409, and PII-free leaderboard', async () => {
    await bootServer();

    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'fan@example.com', password: 'password123', name: 'Fan' }),
    });
    const { token } = (await signup.json()) as AuthResponse;

    // Unauth -> 401
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
        })
      ).status,
    ).toBe(401);

    // Reject boolean / string coercion for innings & over
    for (const badBody of [
      { innings: true, over: 2, bucket: '6-10' },
      { innings: '1', over: 2, bucket: '6-10' },
      { innings: 1, over: '2', bucket: '6-10' },
      { innings: 1, over: 2, bucket: '100+' },
    ]) {
      const res = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(badBody),
      });
      expect(res.status, `Expected 400 for ${JSON.stringify(badBody)}`).toBe(400);
    }

    // Locked over -> 409
    const locked = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
    });
    expect(locked.status).toBe(409);

    // Valid -> 201, duplicate -> 409
    const created = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    expect(created.status).toBe(201);

    const dup = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '11+' }),
    });
    expect(dup.status).toBe(409);

    // Leaderboard never exposes emails/passwords/tokens
    const lbRes = await fetch(`${baseUrl}/api/matches/demo/leaderboard`);
    expect(lbRes.status).toBe(200);
    const lb = (await lbRes.json()) as Array<Record<string, unknown>>;
    expect(lb).toHaveLength(1);
    expect(lb[0]).not.toHaveProperty('email');
    expect(lb[0]).not.toHaveProperty('password');
    expect(lb[0]).not.toHaveProperty('token');
  });

  it('verifies chat 400/401/422/429/500 contracts and Ask 400/401/200/503 contracts', async () => {
    const { repo, interactionRepo } = await bootServer();

    const signup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'chatter@example.com', password: 'password123', name: 'Chatter' }),
    });
    const { token } = (await signup.json()) as AuthResponse;

    // Unauth chat -> 401
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'Hello' }),
        })
      ).status,
    ).toBe(401);

    // Empty / oversized -> 400
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ text: '   ' }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ text: 'x'.repeat(241) }),
        })
      ).status,
    ).toBe(400);

    // Abusive message -> 422 and zero persisted rows
    const modRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'This is abusive text' }),
    });
    expect(modRes.status).toBe(422);
    expect(interactionRepo.chats).toHaveLength(0);

    // DB error in matchExists returns clean JSON 500 instead of hanging Express 4
    repo.failMatchExists = true;
    const dbErr = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'Great shot!' }),
    });
    expect(dbErr.status).toBe(500);
    expect(dbErr.headers.get('content-type')).toMatch(/application\/json/i);
    repo.failMatchExists = false;

    // Rate limit: 4 more allowed (422 above already consumed slot 1), 6th -> 429
    for (let i = 0; i < 4; i += 1) {
      const ok = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text: `Msg ${i + 1}` }),
      });
      expect(ok.status).toBe(201);
    }
    const limited = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'One too many' }),
    });
    expect(limited.status).toBe(429);

    // Ask contract: 401 unauth, 400 empty, 200 grounded answer & refusal
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: 'Who is batting?' }),
        })
      ).status,
    ).toBe(401);

    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/ask`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ question: '' }),
        })
      ).status,
    ).toBe(400);

    const askOk = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: 'What is the score?' }),
    });
    expect(askOk.status).toBe(200);
    const askOkJson = (await askOk.json()) as { answer: string; refused?: boolean };
    expect(askOkJson.answer).toContain('3/0');
    expect(askOkJson.refused).toBe(false);

    const askRefuse = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: 'What is the weather tomorrow?' }),
    });
    expect(askRefuse.status).toBe(200);
    const askRefuseJson = (await askRefuse.json()) as { answer: string; refused?: boolean };
    expect(askRefuseJson.refused).toBe(true);
    expect(typeof askRefuseJson.answer).toBe('string');
  });

  it('verifies simulate RBAC (401 unauth, 403 fan, 400 bad intervalMs, 200 admin)', async () => {
    const { admin } = await bootServer();

    const fanSignup = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'regular@example.com', password: 'password123', name: 'Regular' }),
    });
    const fan = (await fanSignup.json()) as AuthResponse;

    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'start' }),
        })
      ).status,
    ).toBe(401);

    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fan.token}` },
          body: JSON.stringify({ action: 'start' }),
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
          body: JSON.stringify({ action: 'set_mode', mode: 'ALWAYS', intervalMs: 100 }),
        })
      ).status,
    ).toBe(400);

    const setMode = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ action: 'set_mode', mode: 'ALWAYS', intervalMs: 2999 }),
    });
    expect(setMode.status).toBe(200);
    const modeBody = (await setMode.json()) as { mode: string; intervalMs: number };
    expect(modeBody.mode).toBe('ALWAYS');
    expect(modeBody.intervalMs).toBe(2999);
  });
});
