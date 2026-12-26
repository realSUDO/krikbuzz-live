import net from 'node:net';
import tls from 'node:tls';
import type { RealtimeEvent } from '@krikbuzz/shared';

export type EventHandler = (event: RealtimeEvent) => void;

export interface EventBus {
  readonly backend: 'valkey' | 'memory';
  isConnected(): boolean;
  publish(channel: string, event: RealtimeEvent): Promise<void>;
  subscribe(channel: string, handler: EventHandler): Promise<() => Promise<void>>;
  close(): Promise<void>;
}

export function getMatchChannel(matchId: string): string {
  return `match:${matchId}:events`;
}

export class InMemoryEventBus implements EventBus {
  readonly backend = 'memory' as const;
  private readonly channels = new Map<string, Set<EventHandler>>();

  isConnected(): boolean {
    return true;
  }

  async publish(channel: string, event: RealtimeEvent): Promise<void> {
    const listeners = this.channels.get(channel);
    if (!listeners) return;
    // Clone via JSON round-trip to match Pub/Sub serialization semantics
    const copy = JSON.parse(JSON.stringify(event)) as RealtimeEvent;
    for (const handler of [...listeners]) {
      handler(copy);
    }
  }

  async subscribe(
    channel: string,
    handler: EventHandler,
  ): Promise<() => Promise<void>> {
    let listeners = this.channels.get(channel);
    if (!listeners) {
      listeners = new Set();
      this.channels.set(channel, listeners);
    }
    listeners.add(handler);

    return async () => {
      const current = this.channels.get(channel);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        this.channels.delete(channel);
      }
    };
  }

  async close(): Promise<void> {
    this.channels.clear();
  }
}

// ── Minimal native RESP2 parser & client for Valkey 8 Pub/Sub ──────────

class RespError {
  constructor(readonly message: string) {}
}

type RespValue = string | number | null | RespError | RespValue[];

function encodeRespCommand(...args: string[]): string {
  let out = `*${args.length}\r\n`;
  for (const arg of args) {
    const byteLen = Buffer.byteLength(arg, 'utf8');
    out += `$${byteLen}\r\n${arg}\r\n`;
  }
  return out;
}

class RespParser {
  private buffer = Buffer.alloc(0);

  push(chunk: Buffer): RespValue[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const values: RespValue[] = [];

    while (this.buffer.length > 0) {
      const parsed = this.parseAt(0);
      if (!parsed) break;
      values.push(parsed.value);
      this.buffer = this.buffer.subarray(parsed.nextOffset);
    }

    return values;
  }

  private readLine(offset: number): { line: string; nextOffset: number } | null {
    const idx = this.buffer.indexOf('\r\n', offset);
    if (idx === -1) return null;
    return {
      line: this.buffer.subarray(offset, idx).toString('utf8'),
      nextOffset: idx + 2,
    };
  }

  private parseAt(offset: number): { value: RespValue; nextOffset: number } | null {
    if (offset >= this.buffer.length) return null;
    const prefix = String.fromCharCode(this.buffer[offset]!);

    if (prefix === '+') {
      const line = this.readLine(offset + 1);
      if (!line) return null;
      return { value: line.line, nextOffset: line.nextOffset };
    }

    if (prefix === '-') {
      const line = this.readLine(offset + 1);
      if (!line) return null;
      return { value: new RespError(line.line), nextOffset: line.nextOffset };
    }

    if (prefix === ':') {
      const line = this.readLine(offset + 1);
      if (!line) return null;
      return { value: Number(line.line), nextOffset: line.nextOffset };
    }

    if (prefix === '$') {
      const line = this.readLine(offset + 1);
      if (!line) return null;
      const len = Number(line.line);
      if (len === -1) return { value: null, nextOffset: line.nextOffset };
      const end = line.nextOffset + len;
      if (this.buffer.length < end + 2) return null;
      return {
        value: this.buffer.subarray(line.nextOffset, end).toString('utf8'),
        nextOffset: end + 2,
      };
    }

    if (prefix === '*') {
      const line = this.readLine(offset + 1);
      if (!line) return null;
      const count = Number(line.line);
      if (count === -1) return { value: null, nextOffset: line.nextOffset };
      const items: RespValue[] = [];
      let cursor = line.nextOffset;
      for (let i = 0; i < count; i++) {
        const item = this.parseAt(cursor);
        if (!item) return null;
        items.push(item.value);
        cursor = item.nextOffset;
      }
      return { value: items, nextOffset: cursor };
    }

    return null;
  }
}

type ParsedRedisUrl = {
  host: string;
  port: number;
  tls: boolean;
  username?: string;
  password?: string;
};

function parseValkeyUrl(rawUrl: string): ParsedRedisUrl {
  const url = new URL(rawUrl);
  return {
    host: url.hostname || '127.0.0.1',
    port: url.port ? Number(url.port) : 6379,
    tls: url.protocol === 'rediss:',
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
  };
}

export class ValkeyEventBus implements EventBus {
  readonly backend = 'valkey' as const;
  private readonly cfg: ParsedRedisUrl;
  private readonly listeners = new Map<string, Set<EventHandler>>();
  private readonly fallback = new InMemoryEventBus();

  private pubSocket: net.Socket | null = null;
  private subSocket: net.Socket | null = null;
  private pubConnected = false;
  private subConnected = false;
  private closed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;

  constructor(url: string) {
    this.cfg = parseValkeyUrl(url);
  }

  async connect(): Promise<boolean> {
    if (this.closed) return false;

    const [pubOk, subOk] = await Promise.all([
      this.openConnection('pub'),
      this.openConnection('sub'),
    ]);

    if (!pubOk || !subOk) {
      this.scheduleReconnect();
      return false;
    }

    this.reconnectAttempts = 0;
    this.startPingLoop();
    return true;
  }

  private startPingLoop(): void {
    if (this.pingTimer || this.closed) return;
    this.pingTimer = setInterval(() => {
      if (this.pubConnected && this.pubSocket) {
        try {
          this.pubSocket.write(encodeRespCommand('PING'));
        } catch (err) {
          console.error('Valkey PING failed:', err instanceof Error ? err.message : err);
        }
      }
    }, 30_000);
    this.pingTimer.unref();
  }

  isConnected(): boolean {
    return this.pubConnected && this.subConnected;
  }

  private openConnection(role: 'pub' | 'sub'): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      let awaitingAuth = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      const finishHandshake = () => {
        socket.setTimeout(0);
        if (role === 'pub') {
          this.pubSocket = socket;
          this.pubConnected = true;
        } else {
          this.subSocket = socket;
          this.subConnected = true;
          for (const channel of this.listeners.keys()) {
            socket.write(encodeRespCommand('SUBSCRIBE', channel));
          }
        }
        done(true);
      };

      const socket = this.cfg.tls
        ? tls.connect({ host: this.cfg.host, port: this.cfg.port })
        : net.createConnection({ host: this.cfg.host, port: this.cfg.port });

      socket.setTimeout(2500);
      socket.setNoDelay(true);

      const parser = new RespParser();

      socket.once('connect', () => {
        if (this.cfg.password) {
          awaitingAuth = true;
          if (this.cfg.username) {
            socket.write(
              encodeRespCommand('AUTH', this.cfg.username, this.cfg.password),
            );
          } else {
            socket.write(encodeRespCommand('AUTH', this.cfg.password));
          }
          return;
        }
        finishHandshake();
      });

      socket.on('data', (chunk) => {
        const frames = parser.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        for (const frame of frames) {
          if (awaitingAuth) {
            awaitingAuth = false;
            if (frame instanceof RespError) {
              console.error(`Valkey ${role} AUTH rejected: ${frame.message}`);
              socket.destroy();
              done(false);
              return;
            }
            finishHandshake();
            continue;
          }

          if (frame instanceof RespError) {
            console.error(`Valkey ${role} error response: ${frame.message}`);
            continue;
          }

          if (role !== 'sub') continue;
          if (
            Array.isArray(frame) &&
            frame[0] === 'message' &&
            typeof frame[1] === 'string' &&
            typeof frame[2] === 'string'
          ) {
            const channel = frame[1];
            const handlers = this.listeners.get(channel);
            if (!handlers) continue;
            try {
              const event = JSON.parse(frame[2]) as RealtimeEvent;
              for (const handler of [...handlers]) {
                handler(event);
              }
            } catch {
              // Ignore malformed external frames
            }
          }
        }
      });

      socket.on('timeout', () => {
        socket.destroy();
        done(false);
      });

      socket.on('error', (err) => {
        console.error(`Valkey ${role} socket error:`, err.message);
        done(false);
      });

      socket.on('close', () => {
        if (role === 'pub') {
          this.pubConnected = false;
          this.pubSocket = null;
        } else {
          this.subConnected = false;
          this.subSocket = null;
        }
        if (!this.closed) {
          this.scheduleReconnect();
        }
        done(false);
      });
    });
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
    const baseDelay = Math.min(30_000, 1_000 * 2 ** Math.min(this.reconnectAttempts, 5));
    const jitter = Math.floor(Math.random() * 500);
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, baseDelay + jitter);
    this.reconnectTimer.unref();
  }

  async publish(channel: string, event: RealtimeEvent): Promise<void> {
    if (this.pubConnected && this.pubSocket) {
      try {
        const serialized = JSON.stringify(event);
        this.pubSocket.write(encodeRespCommand('PUBLISH', channel, serialized));
        return;
      } catch {
        // Fall through to ephemeral local fan-out if socket just dropped
      }
    }
    await this.fallback.publish(channel, event);
  }

  async subscribe(
    channel: string,
    handler: EventHandler,
  ): Promise<() => Promise<void>> {
    let handlers = this.listeners.get(channel);
    const isFirstForChannel = !handlers;
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(channel, handlers);
    }
    handlers.add(handler);

    const unsubFallback = await this.fallback.subscribe(channel, handler);

    if (isFirstForChannel && this.subConnected && this.subSocket) {
      this.subSocket.write(encodeRespCommand('SUBSCRIBE', channel));
    }

    return async () => {
      await unsubFallback();
      const current = this.listeners.get(channel);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        this.listeners.delete(channel);
        if (this.subConnected && this.subSocket) {
          this.subSocket.write(encodeRespCommand('UNSUBSCRIBE', channel));
        }
      }
    };
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.pubSocket?.destroy();
    this.subSocket?.destroy();
    this.pubSocket = null;
    this.subSocket = null;
    this.pubConnected = false;
    this.subConnected = false;
    this.listeners.clear();
    await this.fallback.close();
  }
}

export async function createEventBus(valkeyUrl?: string): Promise<EventBus> {
  if (!valkeyUrl) {
    return new InMemoryEventBus();
  }

  const bus = new ValkeyEventBus(valkeyUrl);
  // Attempt initial connection without failing API startup if Valkey is offline
  await bus.connect();
  return bus;
}
