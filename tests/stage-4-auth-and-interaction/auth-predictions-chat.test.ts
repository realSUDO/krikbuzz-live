import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type {
  AuthResponse,
  ChatMessage,
  LeaderboardEntry,
  PredictionBucket,
  PredictionInput,
  PredictionRecord,
  PublicUser,
  RealtimeEvent,
} from '@krikbuzz/shared';
import {
  EmailConflictError,
  InvalidCredentialsError,
  type AuthService,
} from '../../apps/api/src/auth/service.js';
import {
  DEMO_MATCH,
} from '../../apps/api/src/db/seed.js';
import {
  getPredictionBucketForRuns,
  scorePredictionBucket,
} from '../../apps/api/src/domain/predictions.js';
import { InMemoryEventBus } from '../../apps/api/src/realtime/pubsub.js';
import { createAppServer } from '../../apps/api/src/server.js';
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
import type {
  ModerationService,
  ModerationVerdict,
} from '../../apps/api/src/services/moderation.js';
import { SlidingWindowRateLimiter } from '../../apps/api/src/services/rate-limiter.js';

class InMemoryAuthService implements AuthService {
  private readonly usersByEmail = new Map<string, { user: PublicUser; password: string }>();
  private readonly sessions = new Map<string, PublicUser>();

  seedAdmin(email: string, password: string): { token: string; user: PublicUser } {
    const user: PublicUser = {
      id: 'usr_admin',
      name: 'Admin',
      email,
      role: 'admin',
    };
    this.usersByEmail.set(email, { user, password });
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

  getNameById(userId: string): string {
    for (const entry of this.usersByEmail.values()) {
      if (entry.user.id === userId) return entry.user.name;
    }
    return 'Fan';
  }
}

class FakeInteractionRepo implements InteractionRepository {
  public lockedOvers = new Set<string>();
  public predictions: Array<PredictionRecord & { userId: string }> = [];
  public chats: ChatMessage[] = [];

  constructor(private readonly auth: InMemoryAuthService) {}

  async submitPrediction(
    matchId: string,
    userId: string,
    input: PredictionInput,
  ): Promise<PredictionRecord> {
    if (matchId !== DEMO_MATCH.id) {
      throw new PredictionNotFoundError(`Match '${matchId}' not found.`);
    }
    if (this.lockedOvers.has(`${input.innings}:${input.over}`)) {
      throw new PredictionLockedError(`Over ${input.over} has already started.`);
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
      throw new PredictionDuplicateError('Duplicate prediction.');
    }

    const record: PredictionRecord & { userId: string } = {
      id: `pred_${randomUUID()}`,
      matchId,
      userId,
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      actualRuns: null,
      actualBucket: null,
      pointsAwarded: null,
      settledAt: null,
      createdAt: new Date().toISOString(),
    };
    this.predictions.push(record);
    return {
      id: record.id,
      matchId: record.matchId,
      innings: record.innings,
      over: record.over,
      bucket: record.bucket,
      actualRuns: record.actualRuns,
      actualBucket: record.actualBucket,
      pointsAwarded: record.pointsAwarded,
      settledAt: record.settledAt,
      createdAt: record.createdAt,
    };
  }

  async getUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]> {
    return this.predictions.filter((p) => p.matchId === matchId && p.userId === userId);
  }

  async settleOverPredictions(
    matchId: string,
    inningsNo: number,
    overNo: number,
    actualRuns: number,
  ): Promise<number> {
    const actualBucket = getPredictionBucketForRuns(actualRuns);
    let settled = 0;
    for (const p of this.predictions) {
      if (
        p.matchId === matchId &&
        p.innings === inningsNo &&
        p.over === overNo &&
        p.settledAt === null
      ) {
        p.actualRuns = actualRuns;
        p.actualBucket = actualBucket;
        p.pointsAwarded = scorePredictionBucket(p.bucket as PredictionBucket, actualBucket).points;
        p.settledAt = new Date().toISOString();
        settled += 1;
      }
    }
    return settled;
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[] | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    const agg = new Map<string, { points: number; exactHits: number; count: number }>();
    for (const p of this.predictions) {
      if (p.matchId !== matchId || p.settledAt === null) continue;
      const cur = agg.get(p.userId) ?? { points: 0, exactHits: 0, count: 0 };
      cur.points += p.pointsAwarded ?? 0;
      if (p.pointsAwarded === 10) cur.exactHits += 1;
      cur.count += 1;
      agg.set(p.userId, cur);
    }

    return [...agg.entries()]
      .sort((a, b) =>
        b[1].points !== a[1].points
          ? b[1].points - a[1].points
          : b[1].exactHits - a[1].exactHits,
      )
      .map(([userId, stats], idx) => ({
        rank: idx + 1,
        userId,
        name: this.auth.getNameById(userId),
        points: stats.points,
        exactHits: stats.exactHits,
        predictionsCount: stats.count,
      }));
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

  async getChatHistory(matchId: string, limit: number): Promise<ChatMessage[] | null> {
    if (matchId !== DEMO_MATCH.id) return null;
    return this.chats.slice(-limit);
  }
}

function makeStubMatchRepo(): MatchRepository {
  const control: SimulationControlRow = {
    matchId: 'demo',
    mode: 'MANUAL',
    isRunning: false,
    intervalMs: 2500,
    leaseOwner: null,
    leaseExpiresAt: null,
    startedAt: null,
    lastViewerAt: null,
    lastError: null,
    updatedAt: new Date(),
  };

  return {
    matchExists: async (id) => id === 'demo',
    listMatches: async () => [],
    getMatchDetail: async (id, viewers) =>
      id === 'demo'
        ? {
            match: {
              id: 'demo',
              title: DEMO_MATCH.title,
              teamA: { code: 'IND', name: 'India' },
              teamB: { code: 'AUS', name: 'Australia' },
              format: 'T20',
              maxOvers: 20,
              status: 'live',
              currentInnings: 1,
              lastSeq: 5,
              target: null,
              resultSummary: null,
              score: { runs: 10, wickets: 0, overs: '0.5', runRate: 12 },
              requiredRunRate: null,
              activeViewers: viewers,
              updatedAt: new Date().toISOString(),
            },
            innings: [],
            currentInnings: null,
            recentBalls: [],
            simulation: {
              matchId: 'demo',
              mode: control.mode,
              isRunning: control.isRunning,
              intervalMs: control.intervalMs,
              leaseOwner: control.leaseOwner,
              leaseExpiresAt: null,
              startedAt: null,
              lastViewerAt: null,
              lastSeq: 5,
              activeViewers: viewers,
              lastError: null,
            },
            openPredictionWindow: { innings: 1, over: 2, isOpen: true },
          }
        : null,
    getScorecard: async () => null,
    getBallsSince: async (id) => (id === 'demo' ? [] : null),
    getSimulationControl: async () => ({ ...control }),
    listAllSimulationControls: async () => [{ ...control }],
    acquireLease: async (_id, owner) => {
      control.leaseOwner = owner;
      control.isRunning = true;
      control.startedAt = new Date();
      return { ...control };
    },
    renewLease: async () => true,
    releaseLease: async () => {
      control.leaseOwner = null;
      control.isRunning = false;
      control.startedAt = null;
      return { ...control };
    },
    updateSimulationSettings: async (_id, s) => {
      if (s.mode) control.mode = s.mode;
      if (s.intervalMs !== undefined) control.intervalMs = s.intervalMs;
      return { ...control };
    },
    recordViewerActivity: async () => {},
    commitNextDelivery: async () => null,
  };
}

describe('Stage 4 — Auth, RBAC, predictions, leaderboard & moderated chat', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  async function bootServer(moderationOverride?: ModerationService) {
    const auth = new InMemoryAuthService();
    const admin = auth.seedAdmin('admin@krikbuzz.test', 'super-secret');
    const interactionRepo = new FakeInteractionRepo(auth);
    const bus = new InMemoryEventBus();

    const moderation: ModerationService = moderationOverride ?? {
      name: 'test-moderator',
      async checkMessage({ text }): Promise<ModerationVerdict> {
        if (text.toLowerCase().includes('abuse')) {
          return { allowed: false, reason: 'Message rejected by moderation policy.' };
        }
        if (text.toLowerCase().includes('outage')) {
          return { allowed: false, reason: 'Moderation unavailable', unavailable: true };
        }
        return { allowed: true };
      },
    };

    const ctx = createAppServer({
      repo: makeStubMatchRepo(),
      interactionRepo,
      authService: auth,
      eventBus: bus,
      moderation,
      rateLimiter: new SlidingWindowRateLimiter(5, 10_000),
      checkDatabase: async () => 'connected',
      valkeyConfigured: false,
    });

    await new Promise<void>((res) => ctx.server.listen(0, '127.0.0.1', res));
    const port = (ctx.server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    cleanups.push(() => ctx.close());

    return { baseUrl, port, auth, admin, interactionRepo };
  }

  it('enforces signup/login/logout, ignores client role, and locks down admin routes', async () => {
    const { baseUrl, admin } = await bootServer();

    // Signup ignores client-supplied role='admin'
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Mohan',
        email: 'mohan@example.com',
        password: 'password123',
        role: 'admin',
      }),
    });
    expect(signupRes.status).toBe(201);
    const fanAuth = (await signupRes.json()) as AuthResponse;
    expect(fanAuth.token).toBeTruthy();
    expect(fanAuth.user.role).toBe('fan');

    // Duplicate email -> 409
    const dupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Mohan 2',
        email: 'mohan@example.com',
        password: 'password123',
      }),
    });
    expect(dupRes.status).toBe(409);

    // Invalid login -> generic 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'mohan@example.com', password: 'wrong' }),
    });
    expect(badLogin.status).toBe(401);

    // Admin routes: 401 anon, 403 fan, 200 admin
    expect((await fetch(`${baseUrl}/api/admin/matches/demo/status`)).status).toBe(401);
    expect(
      (
        await fetch(`${baseUrl}/api/admin/matches/demo/status`, {
          headers: { Authorization: `Bearer ${fanAuth.token}` },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/simulate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${fanAuth.token}`,
          },
          body: JSON.stringify({ action: 'start' }),
        })
      ).status,
    ).toBe(403);

    const adminStatus = await fetch(`${baseUrl}/api/admin/matches/demo/status`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(adminStatus.status).toBe(200);

    // Logout revokes bearer token
    expect(
      (
        await fetch(`${baseUrl}/api/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${fanAuth.token}` },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${fanAuth.token}` },
        })
      ).status,
    ).toBe(401);
  });

  it('prevents duplicate/locked predictions, settles 10/3/0 points, and hides emails on leaderboard', async () => {
    const { baseUrl, interactionRepo } = await bootServer();

    const fan1 = (await (
      await fetch(`${baseUrl}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Mohan', email: 'm@example.com', password: 'password123' }),
      })
    ).json()) as AuthResponse;

    const fan2 = (await (
      await fetch(`${baseUrl}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Ananya', email: 'a@example.com', password: 'password123' }),
      })
    ).json()) as AuthResponse;

    // Anonymous blocked
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
        })
      ).status,
    ).toBe(401);

    // Concurrent duplicate submissions for fan1 -> exactly one 201 and one 409
    const [pA, pB] = await Promise.all([
      fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fan1.token}`,
        },
        body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
      }),
      fetch(`${baseUrl}/api/matches/demo/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fan1.token}`,
        },
        body: JSON.stringify({ innings: 1, over: 2, bucket: '11+' }),
      }),
    ]);
    expect([pA.status, pB.status].sort()).toEqual([201, 409]);

    // fan2 picks adjacent bucket 0-5
    const p2 = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fan2.token}`,
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '0-5' }),
    });
    expect(p2.status).toBe(201);

    // Locked over rejects with 409
    interactionRepo.lockedOvers.add('1:3');
    expect(
      (
        await fetch(`${baseUrl}/api/matches/demo/predictions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${fan1.token}`,
          },
          body: JSON.stringify({ innings: 1, over: 3, bucket: '6-10' }),
        })
      ).status,
    ).toBe(409);

    // Settle over 2 with 8 runs (bucket 6-10) -> fan1 gets 10, fan2 gets 3
    await interactionRepo.settleOverPredictions('demo', 1, 2, 8);

    const board = (await (
      await fetch(`${baseUrl}/api/matches/demo/leaderboard`)
    ).json()) as LeaderboardEntry[];
    expect(board).toHaveLength(2);
    expect(board[0]!.name).toBe('Mohan');
    expect(board[0]!.points).toBe(10);
    expect(board[0]!.exactHits).toBe(1);
    expect(board[1]!.name).toBe('Ananya');
    expect(board[1]!.points).toBe(3);
    expect('email' in board[0]!).toBe(false);
    expect('email' in board[1]!).toBe(false);
  });

  it('enforces 5/10s rate limit, 422 moderation rejection, 503 fail-closed, and WS broadcast', async () => {
    const { baseUrl, port, interactionRepo } = await bootServer();

    const fan = (await (
      await fetch(`${baseUrl}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Kabir', email: 'k@example.com', password: 'password123' }),
      })
    ).json()) as AuthResponse;

    const wsFrames: RealtimeEvent[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    ws.on('message', (data) => {
      wsFrames.push(JSON.parse(data.toString()) as RealtimeEvent);
    });

    // Moderation rejection (422) -> NOT persisted, NOT broadcast
    const rejected = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fan.token}`,
      },
      body: JSON.stringify({ text: 'Total abuse here' }),
    });
    expect(rejected.status).toBe(422);
    expect(interactionRepo.chats).toHaveLength(0);

    // Moderation outage -> fails closed with 503
    const outage = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fan.token}`,
      },
      body: JSON.stringify({ text: 'trigger outage' }),
    });
    expect(outage.status).toBe(503);
    expect(interactionRepo.chats).toHaveLength(0);

    // Already consumed 2 rate-limit slots; next 3 succeed (total 5), 6th hits 429
    for (let i = 1; i <= 3; i++) {
      const ok = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fan.token}`,
        },
        body: JSON.stringify({ text: `Great shot #${i}` }),
      });
      expect(ok.status).toBe(201);
    }

    const limited = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fan.token}`,
      },
      body: JSON.stringify({ text: 'One too many' }),
    });
    expect(limited.status).toBe(429);

    await new Promise((r) => setTimeout(r, 50));
    ws.close();

    const chatFrames = wsFrames.filter((e) => e.type === 'chat');
    expect(chatFrames).toHaveLength(3);
    expect(interactionRepo.chats).toHaveLength(3);
  });
});
