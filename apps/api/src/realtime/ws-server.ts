import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { RealtimeEvent } from '@krikbuzz/shared';
import type { AuthService } from '../auth/service.js';
import { resolveCorsOrigin } from '../http/cors.js';
import type { MatchRepository } from '../services/match-repository.js';
import { getMatchChannel, type EventBus } from './pubsub.js';

export const WS_AUTH_PROTOCOL = 'krikbuzz-auth';
export const DEFAULT_WS_MAX_PAYLOAD_BYTES = 16 * 1024;
export const DEFAULT_WS_MAX_CONNECTIONS = 500;

export type RealtimeHubOptions = {
  corsOrigin?: string;
  isProduction?: boolean;
  maxPayloadBytes?: number;
  maxConnections?: number;
};

export type ViewerHooks = {
  onViewerConnect?: (matchId: string, activeCount: number) => void;
  onViewerDisconnect?: (matchId: string, activeCount: number) => void;
};

type TrackedSocket = WebSocket & { isAlive?: boolean; isAdminViewer?: boolean };

export function extractWsBearerToken(req: http.IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const rawProto = req.headers['sec-websocket-protocol'];
  const protoHeader = Array.isArray(rawProto) ? rawProto.join(',') : rawProto;
  if (!protoHeader) return null;

  const parts = protoHeader
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2 && parts[0] === WS_AUTH_PROTOCOL) {
    return parts[1] ?? null;
  }
  return null;
}

export class RealtimeHub {
  private readonly wss: WebSocketServer;
  private readonly viewersByMatch = new Map<string, Set<TrackedSocket>>();
  private readonly heartbeatTimer: NodeJS.Timeout;

  constructor(
    server: http.Server,
    private readonly repo: MatchRepository,
    private readonly eventBus: EventBus,
    private readonly hooks: ViewerHooks = {},
    private readonly heartbeatIntervalMs = 25_000,
    private readonly authService: Pick<AuthService, 'validateBearerToken'> | null = null,
    options: RealtimeHubOptions = {},
  ) {
    const maxPayload = options.maxPayloadBytes ?? DEFAULT_WS_MAX_PAYLOAD_BYTES;
    const maxConnections = options.maxConnections ?? DEFAULT_WS_MAX_CONNECTIONS;
    const isProduction = options.isProduction ?? process.env.NODE_ENV === 'production';

    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      maxPayload,
      handleProtocols: (protocols) =>
        protocols.has(WS_AUTH_PROTOCOL) ? WS_AUTH_PROTOCOL : false,
      verifyClient: (info, callback) => {
        if (this.wss.clients.size >= maxConnections) {
          callback(false, 503, 'Too many WebSocket connections');
          return;
        }
        const origin = info.origin;
        // Allow non-browser / evaluator clients that omit Origin header
        if (origin && isProduction) {
          const { allowOrigin } = resolveCorsOrigin(
            origin,
            options.corsOrigin,
            true,
          );
          if (!allowOrigin) {
            callback(false, 403, 'Origin not allowed');
            return;
          }
        }
        callback(true);
      },
    });

    this.wss.on('connection', (socket, req) => {
      void this.handleConnection(socket as TrackedSocket, req);
    });

    this.heartbeatTimer = setInterval(() => {
      for (const client of this.wss.clients) {
        const ws = client as TrackedSocket;
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        ws.ping();
      }
    }, this.heartbeatIntervalMs);
    this.heartbeatTimer.unref();
  }

  getActiveViewerCount(matchId: string): number {
    return this.viewersByMatch.get(matchId)?.size ?? 0;
  }

  private addViewer(matchId: string, socket: TrackedSocket): number {
    let set = this.viewersByMatch.get(matchId);
    if (!set) {
      set = new Set();
      this.viewersByMatch.set(matchId, set);
    }
    set.add(socket);
    return set.size;
  }

  private removeViewer(matchId: string, socket: TrackedSocket): number {
    const set = this.viewersByMatch.get(matchId);
    if (!set) return 0;
    set.delete(socket);
    const size = set.size;
    if (size === 0) {
      this.viewersByMatch.delete(matchId);
    }
    return size;
  }

  private sendFrame(socket: TrackedSocket, event: RealtimeEvent): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  }

  private async handleConnection(
    socket: TrackedSocket,
    req: http.IncomingMessage,
  ): Promise<void> {
    socket.isAlive = true;
    socket.on('pong', () => {
      socket.isAlive = true;
    });

    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const matchId = url.searchParams.get('matchId')?.trim() ?? '';
    const sinceParam = url.searchParams.get('since');
    const since = sinceParam === null || sinceParam === '' ? 0 : Number(sinceParam);

    if (!matchId || !Number.isInteger(since) || since < 0) {
      socket.close(1008, 'Invalid matchId or since query parameter');
      return;
    }

    let exists: boolean;
    try {
      exists = await this.repo.matchExists(matchId);
    } catch {
      socket.close(1011, 'Unable to verify match');
      return;
    }

    if (!exists) {
      socket.close(1008, `Unknown matchId: ${matchId}`);
      return;
    }

    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }

    // Server-verified admin check: admin sessions still receive live updates
    // but are excluded from active viewer count, AUTO auto-start, and idle keep-alive.
    let isAdminViewer = false;
    if (this.authService) {
      const token = extractWsBearerToken(req);
      if (token) {
        try {
          const user = await this.authService.validateBearerToken(token);
          isAdminViewer = user?.role === 'admin';
        } catch {
          isAdminViewer = false;
        }
      }
    }
    socket.isAdminViewer = isAdminViewer;

    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }

    // Track non-admin fan viewer & notify AUTO simulation controller
    let countedAsViewer = false;
    if (!isAdminViewer) {
      countedAsViewer = true;
      const viewerCount = this.addViewer(matchId, socket);
      this.hooks.onViewerConnect?.(matchId, viewerCount);
    }

    // ── Ordered Replay Protocol (zero gaps, zero duplicates) ──────────
    // 1. Register close/error cleanup BEFORE awaiting subscribe() so early
    //    disconnects never leak subscribers or leave phantom activeViewers.
    // 2. Subscribe to live channel BEFORE querying PostgreSQL.
    // 3. Buffer any live events that arrive while replay query is in flight.
    // 4. Query DB for all deliveries with seq > since in ascending order.
    // 5. Send replay rows, tracking lastSentSeq.
    // 6. Drain buffer ordered & deduped by seq > lastSentSeq.
    // 7. Switch to LIVE forwarding.
    let replaying = true;
    let lastSentSeq = since;
    const buffer: RealtimeEvent[] = [];
    let closed = false;
    let unsubscribeFn: (() => Promise<void>) | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      const unsub = unsubscribeFn;
      unsubscribeFn = null;
      if (unsub) {
        void unsub();
      }
      if (countedAsViewer) {
        countedAsViewer = false;
        const remaining = this.removeViewer(matchId, socket);
        this.hooks.onViewerDisconnect?.(matchId, remaining);
      }
    };

    socket.once('close', cleanup);
    socket.once('error', cleanup);

    const deliverLiveEvent = (event: RealtimeEvent) => {
      if (closed || socket.readyState !== WebSocket.OPEN) return;
      if (event.type === 'ball') {
        if (event.seq <= lastSentSeq) return;
        lastSentSeq = event.seq;
      }
      this.sendFrame(socket, event);
    };

    const unsubscribe = await this.eventBus.subscribe(
      getMatchChannel(matchId),
      (event) => {
        if (closed) return;
        if (replaying) {
          buffer.push(event);
        } else {
          deliverLiveEvent(event);
        }
      },
    );

    if (closed || socket.readyState !== WebSocket.OPEN) {
      void unsubscribe();
      cleanup();
      return;
    }
    unsubscribeFn = unsubscribe;

    try {
      const missed = await this.repo.getBallsSince(matchId, since);
      if (closed || socket.readyState !== WebSocket.OPEN) return;

      for (const ball of missed ?? []) {
        if (ball.seq > lastSentSeq) {
          lastSentSeq = ball.seq;
          this.sendFrame(socket, ball);
        }
      }

      // Sort buffered ball frames by seq while keeping non-ball frames ordered
      const bufferedBalls = buffer
        .filter((e): e is Extract<RealtimeEvent, { type: 'ball' }> => e.type === 'ball')
        .sort((a, b) => a.seq - b.seq);
      const bufferedOther = buffer.filter((e) => e.type !== 'ball');

      for (const ball of bufferedBalls) {
        deliverLiveEvent(ball);
      }
      for (const evt of bufferedOther) {
        deliverLiveEvent(evt);
      }

      buffer.length = 0;
      replaying = false;
    } catch {
      socket.close(1011, 'Failed to replay deliveries');
      cleanup();
    }
  }

  async close(): Promise<void> {
    clearInterval(this.heartbeatTimer);
    for (const client of this.wss.clients) {
      client.close(1001, 'Server shutting down');
    }
    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
  }
}
