import net from 'node:net';
import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { AuthResponse, PublicUser } from '@krikbuzz/shared';
import type { AuthService } from '../../apps/api/src/auth/service.js';
import {
  InMemoryEventBus,
  ValkeyEventBus,
  type EventBus,
  type EventHandler,
} from '../../apps/api/src/realtime/pubsub.js';
import { RealtimeHub } from '../../apps/api/src/realtime/ws-server.js';
import { createAppServer, type AppContext } from '../../apps/api/src/server.js';
import type { MatchRepository } from '../../apps/api/src/services/match-repository.js';
import { SlidingWindowRateLimiter } from '../../apps/api/src/services/rate-limiter.js';

function createStubAuth(): AuthService {
  const user: PublicUser = {
    id: 'usr_1',
    name: 'Test Fan',
    email: 'fan@example.com',
    role: 'fan',
  };
  return {
    async signup(): Promise<AuthResponse> {
      return { token: 'tok_1', user };
    },
    async login(): Promise<AuthResponse> {
      return { token: 'tok_1', user };
    },
    async validateBearerToken() {
      return user;
    },
    async logout() {},
  };
}

function createMinimalRepo(): MatchRepository {
  return {
    matchExists: async (id) => id === 'demo',
    listMatches: async () => [],
    getMatchDetail: async () => null,
    getScorecard: async () => null,
    getBallsSince: async () => [],
    getSimulationControl: async () => null,
    listAllSimulationControls: async () => [],
    acquireLease: async () => null,
    renewLease: async () => false,
    releaseLease: async () => null,
    updateSimulationSettings: async () => null,
    recordViewerActivity: async () => {},
    commitNextDelivery: async () => null,
  };
}

describe('Review fixes regression suite', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('returns 503 degraded on GET /api/health when PostgreSQL is disconnected', async () => {
    const ctx: AppContext = createAppServer({
      repo: createMinimalRepo(),
      eventBus: new InMemoryEventBus(),
      checkDatabase: async () => 'disconnected',
      valkeyConfigured: false,
    });
    await new Promise<void>((r) => ctx.server.listen(0, '127.0.0.1', r));
    cleanups.push(() => ctx.close());

    const port = (ctx.server.address() as { port: number }).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      status: 'degraded',
      database: 'disconnected',
      valkey: 'unconfigured',
    });
  });

  it('enforces max password length and rate limiting on auth routes', async () => {
    const ctx = createAppServer({
      repo: createMinimalRepo(),
      eventBus: new InMemoryEventBus(),
      checkDatabase: async () => 'connected',
      authService: createStubAuth(),
      authRateLimiter: new SlidingWindowRateLimiter(2, 60_000),
      valkeyConfigured: false,
    });
    await new Promise<void>((r) => ctx.server.listen(0, '127.0.0.1', r));
    cleanups.push(() => ctx.close());

    const port = (ctx.server.address() as { port: number }).port;
    const longPassword = 'a'.repeat(129);

    const tooLongSignup = await fetch(`http://127.0.0.1:${port}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'long@example.com',
        password: longPassword,
        name: 'Long',
      }),
    });
    expect(tooLongSignup.status).toBe(400);

    const okLogin = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'fan@example.com', password: 'password123' }),
    });
    expect(okLogin.status).toBe(200);

    const limited = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'fan@example.com', password: 'password123' }),
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
  });

  it('fails closed on /simulate in production when requireAdmin is omitted', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const ctx = createAppServer({
        repo: createMinimalRepo(),
        eventBus: new InMemoryEventBus(),
        checkDatabase: async () => 'connected',
        valkeyConfigured: false,
      });
      await new Promise<void>((r) => ctx.server.listen(0, '127.0.0.1', r));
      cleanups.push(() => ctx.close());

      const port = (ctx.server.address() as { port: number }).port;
      const res = await fetch(`http://127.0.0.1:${port}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      });
      expect(res.status).toBe(503);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('unsubscribes and decrements activeViewers when WS closes during async subscribe()', async () => {
    let unsubscribed = false;
    let resolveSubscribe!: () => void;
    const subscribeStarted = new Promise<void>((resolve) => {
      resolveSubscribe = resolve;
    });
    let releaseSubscribe!: () => void;

    const slowBus: EventBus = {
      backend: 'memory',
      isConnected: () => true,
      publish: async () => {},
      subscribe: async (_channel: string, _handler: EventHandler) => {
        resolveSubscribe();
        await new Promise<void>((resolve) => {
          releaseSubscribe = resolve;
        });
        return async () => {
          unsubscribed = true;
        };
      },
      close: async () => {},
    };

    const server = http.createServer();
    const hub = new RealtimeHub(server, createMinimalRepo(), slowBus);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    cleanups.push(async () => {
      await hub.close();
      await new Promise<void>((r) => server.close(() => r()));
    });

    const port = (server.address() as { port: number }).port;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
    const openedPromise = new Promise<void>((resolve) => {
      ws.once('open', () => resolve());
    });

    await Promise.all([subscribeStarted, openedPromise]);
    expect(hub.getActiveViewerCount('demo')).toBe(1);

    const closedPromise = new Promise<void>((resolve) => {
      ws.once('close', () => resolve());
    });
    ws.close();
    await closedPromise;

    // Wait briefly for server close handler before resolving subscribe()
    await new Promise((r) => setTimeout(r, 20));
    releaseSubscribe();
    await new Promise((r) => setTimeout(r, 20));

    expect(hub.getActiveViewerCount('demo')).toBe(0);
    expect(unsubscribed).toBe(true);
  });

  it('rejects bad AUTH responses in ValkeyEventBus instead of marking connected', async () => {
    const server = net.createServer((socket) => {
      socket.on('data', () => {
        socket.write('-ERR WRONGPASS invalid username-password pair\r\n');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;

    const bus = new ValkeyEventBus(`redis://:badpass@127.0.0.1:${port}`);
    cleanups.push(async () => {
      await bus.close();
      await new Promise<void>((r) => server.close(() => r()));
    });

    const ok = await bus.connect();
    expect(ok).toBe(false);
    expect(bus.isConnected()).toBe(false);
  });

  it('evicts expired keys from SlidingWindowRateLimiter when over threshold', () => {
    const limiter = new SlidingWindowRateLimiter(2, 1_000);
    for (let i = 0; i < 600; i += 1) {
      limiter.consume(`user-${i}`, 1_000);
    }
    // Trigger prune well past window
    for (let i = 0; i < 105; i += 1) {
      limiter.consume(`active-${i}`, 5_000);
    }
    const hits = (limiter as unknown as { hits: Map<string, number[]> }).hits;
    expect(hits.has('user-0')).toBe(false);
    expect(hits.size).toBeLessThan(200);
  });
});
