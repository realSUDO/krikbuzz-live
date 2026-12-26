import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { BallEvent, PublicUser, RealtimeEvent } from '@krikbuzz/shared';
import { DEMO_MATCH } from '../../apps/api/src/db/seed.js';
import {
  createEventBus,
  getMatchChannel,
  InMemoryEventBus,
  type EventBus,
} from '../../apps/api/src/realtime/pubsub.js';
import {
  RealtimeHub,
  WS_AUTH_PROTOCOL,
} from '../../apps/api/src/realtime/ws-server.js';
import type { MatchRepository } from '../../apps/api/src/services/match-repository.js';

function makeBall(seq: number): BallEvent {
  const over = Math.floor((seq - 1) / 6) + 1;
  const ballInOver = ((seq - 1) % 6) + 1;
  return {
    type: 'ball',
    seq,
    innings: 1,
    over,
    ballInOver,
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
    score: {
      runs: seq,
      wickets: 0,
      overs: `${over - 1}.${ballInOver}`,
      runRate: 6,
    },
    commentary: null,
    createdAt: new Date().toISOString(),
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx]!;
}

type TrackedClient = {
  ws: WebSocket;
  seqs: number[];
  latenciesMs: number[];
};

function openClient(
  url: string,
  publishTimes: Map<number, number>,
  protocols?: string[],
): Promise<TrackedClient> {
  return new Promise((resolve, reject) => {
    const ws = protocols ? new WebSocket(url, protocols) : new WebSocket(url);
    const client: TrackedClient = { ws, seqs: [], latenciesMs: [] };

    ws.on('message', (raw) => {
      const receivedAt = performance.now();
      const parsed = JSON.parse(String(raw)) as RealtimeEvent;
      if (parsed.type === 'ball') {
        client.seqs.push(parsed.seq);
        const sentAt = publishTimes.get(parsed.seq);
        if (sentAt !== undefined) {
          client.latenciesMs.push(receivedAt - sentAt);
        }
      }
    });

    ws.once('open', () => resolve(client));
    ws.once('error', reject);
  });
}

function waitForSeq(client: TrackedClient, targetSeq: number, timeoutMs = 5_000): Promise<void> {
  if (client.seqs.includes(targetSeq)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `Timed out waiting for seq ${targetSeq}; got [${client.seqs.join(',')}]`,
        ),
      );
    }, timeoutMs);

    const onMsg = () => {
      if (client.seqs.includes(targetSeq)) {
        clearTimeout(timer);
        client.ws.off('message', onMsg);
        resolve();
      }
    };
    client.ws.on('message', onMsg);
  });
}

function waitForCount(
  client: TrackedClient,
  expectedLength: number,
  timeoutMs = 5_000,
): Promise<void> {
  if (client.seqs.length >= expectedLength) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `Timed out waiting for ${expectedLength} balls; got ${client.seqs.length} [${client.seqs.join(',')}]`,
        ),
      );
    }, timeoutMs);

    const onMsg = () => {
      if (client.seqs.length >= expectedLength) {
        clearTimeout(timer);
        client.ws.off('message', onMsg);
        resolve();
      }
    };
    client.ws.on('message', onMsg);
  });
}

describe('Stage 7 (S7-B) — 50-Client Realtime Load & Reconnect Replay', () => {
  let server: http.Server | null = null;
  let hub: RealtimeHub | null = null;
  let eventBus: EventBus | null = null;
  const openSockets: WebSocket[] = [];

  afterEach(async () => {
    for (const ws of openSockets.splice(0)) {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    }
    await hub?.close();
    hub = null;
    await eventBus?.close();
    eventBus = null;
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  async function bootHub(replayDelayMs = 0) {
    const storedBalls: BallEvent[] = [];
    const repo = {
      async matchExists(matchId: string) {
        return matchId === DEMO_MATCH.id;
      },
      async getBallsSince(matchId: string, since: number) {
        if (matchId !== DEMO_MATCH.id) return null;
        if (replayDelayMs > 0) {
          await new Promise((r) => setTimeout(r, replayDelayMs));
        }
        return storedBalls
          .filter((b) => b.seq > since)
          .sort((a, b) => a.seq - b.seq);
      },
    } as unknown as MatchRepository;

    const adminToken = 'stage7-admin-token';
    const adminUser: PublicUser = {
      id: 'usr_admin',
      name: 'Admin',
      email: 'admin@krikbuzz.test',
      role: 'admin',
    };

    const authService = {
      async validateBearerToken(token: string) {
        return token === adminToken ? adminUser : null;
      },
    };

    const useValkey =
      process.env.RUN_PG_HARDENING_TESTS === '1' && Boolean(process.env.VALKEY_URL);
    eventBus = useValkey
      ? await createEventBus(process.env.VALKEY_URL)
      : new InMemoryEventBus();

    server = http.createServer();
    hub = new RealtimeHub(server, repo, eventBus, {}, 25_000, authService);

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Expected TCP port');
    }
    const wsBase = `ws://127.0.0.1:${addr.port}/ws`;

    return { storedBalls, wsBase, adminToken, bus: eventBus, hub };
  }

  it('delivers 20 live balls to 50 concurrent fans + 1 admin (<1s latency) and replays 15 mid-stream reconnects with zero gaps/duplicates', async () => {
    const { storedBalls, wsBase, adminToken, bus, hub: activeHub } = await bootHub(15);
    const publishTimes = new Map<number, number>();
    const channel = getMatchChannel(DEMO_MATCH.id);

    const publishBall = async (seq: number) => {
      const ball = makeBall(seq);
      storedBalls.push(ball);
      publishTimes.set(seq, performance.now());
      await bus.publish(channel, ball);
    };

    // Connect 50 fan clients + 1 admin client (excluded from activeViewers)
    const fanClients = await Promise.all(
      Array.from({ length: 50 }, () => openClient(`${wsBase}?matchId=demo&since=0`, publishTimes)),
    );
    const adminClient = await openClient(
      `${wsBase}?matchId=demo&since=0`,
      publishTimes,
      [WS_AUTH_PROTOCOL, adminToken],
    );
    for (const c of [...fanClients, adminClient]) openSockets.push(c.ws);

    // Wait briefly for async handleConnection subscriptions to settle
    await new Promise((r) => setTimeout(r, 150));
    expect(activeHub.getActiveViewerCount(DEMO_MATCH.id)).toBe(50);

    // Phase 1: Deliver seq 1..8 to all 50 fans + admin
    for (let seq = 1; seq <= 8; seq += 1) {
      await publishBall(seq);
    }
    await Promise.all([
      ...fanClients.map((c) => waitForSeq(c, 8)),
      waitForSeq(adminClient, 8),
    ]);

    // Disconnect 15 clients mid-stream after seq 8
    const disconnectedCount = 15;
    const staying = fanClients.slice(disconnectedCount);
    const dropping = fanClients.slice(0, disconnectedCount);
    await Promise.all(
      dropping.map(
        (c) =>
          new Promise<void>((resolve) => {
            c.ws.once('close', () => resolve());
            c.ws.close();
          }),
      ),
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(activeHub.getActiveViewerCount(DEMO_MATCH.id)).toBe(35);

    // Phase 2: Deliver seq 9..14 while 15 clients are offline
    for (let seq = 9; seq <= 14; seq += 1) {
      await publishBall(seq);
    }
    await Promise.all([
      ...staying.map((c) => waitForSeq(c, 14)),
      waitForSeq(adminClient, 14),
    ]);

    // Phase 3: Reconnect all 15 with since=8 WHILE live balls 15..20 publish during replay window (15ms delay)
    const reconnectedPromise = Promise.all(
      Array.from({ length: disconnectedCount }, () =>
        openClient(`${wsBase}?matchId=demo&since=8`, publishTimes),
      ),
    );
    // Fire seq 15..20 concurrently with replay queries to stress buffer-and-drain dedupe
    const livePhasePromise = (async () => {
      for (let seq = 15; seq <= 20; seq += 1) {
        await new Promise((r) => setTimeout(r, 5));
        await publishBall(seq);
      }
    })();

    const reconnected = await reconnectedPromise;
    for (const c of reconnected) openSockets.push(c.ws);
    await livePhasePromise;

    const fullExpected = Array.from({ length: 20 }, (_, i) => i + 1);
    const replayExpected = Array.from({ length: 12 }, (_, i) => i + 9);

    await Promise.all([
      ...staying.map((c) => waitForCount(c, 20)),
      waitForCount(adminClient, 20),
      ...reconnected.map((c) => waitForCount(c, 12)),
    ]);

    // Verify zero gaps, zero duplicates, strict ascending order
    for (const c of [...staying, adminClient]) {
      expect(c.seqs).toEqual(fullExpected);
    }
    for (const c of reconnected) {
      expect(c.seqs).toEqual(replayExpected);
    }

    // Measure live propagation latency across staying + admin clients (36 * 20 = 720 deliveries)
    const allLatencies = [...staying, adminClient]
      .flatMap((c) => c.latenciesMs)
      .sort((a, b) => a - b);
    const p50 = percentile(allLatencies, 50);
    const p95 = percentile(allLatencies, 95);
    const p99 = percentile(allLatencies, 99);
    const max = allLatencies[allLatencies.length - 1] ?? 0;

    console.info(
      `[S7-B] 50-client WS (${bus.backend}): samples=${allLatencies.length} p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms p99=${p99.toFixed(2)}ms max=${max.toFixed(2)}ms`,
    );
    expect(p99).toBeLessThan(1_000);
    expect(max).toBeLessThan(1_000);
    expect(activeHub.getActiveViewerCount(DEMO_MATCH.id)).toBe(50);
  });

  it('rejects invalid since and unknown matchId with close code 1008', async () => {
    const { wsBase } = await bootHub(0);

    const checkCloseCode = (url: string) =>
      new Promise<number>((resolve, reject) => {
        const ws = new WebSocket(url);
        openSockets.push(ws);
        ws.once('close', (code) => resolve(code));
        ws.once('error', reject);
      });

    expect(await checkCloseCode(`${wsBase}?matchId=demo&since=-1`)).toBe(1008);
    expect(await checkCloseCode(`${wsBase}?matchId=nonexistent&since=0`)).toBe(1008);
  });
});
