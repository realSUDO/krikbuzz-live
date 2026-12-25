import http from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';

const ROOT = resolve(import.meta.dirname, '../..');

describe('Stage 1 — Frozen raw WebSocket (/ws) contract', () => {
  it('documents raw ws freeze (DEC-16) and /ws?matchId=<id>&since=<seq> contract', () => {
    const doc = readFileSync(
      resolve(ROOT, 'specs/03-architecture/realtime-contracts.md'),
      'utf8',
    );
    expect(doc).toMatch(/DEC-16/);
    expect(doc).toMatch(/\/ws\?matchId=<id>&since=<seq>/);
    expect(doc).toMatch(/Raw WebSocket \(`ws`\)/);
  });

  describe('replay ordered JSON ball frames over raw ws', () => {
    let server: http.Server;
    let wss: WebSocketServer;
    let port: number;

    const persistedBalls = [
      { type: 'ball', seq: 1, matchId: 'demo' },
      { type: 'ball', seq: 2, matchId: 'demo' },
      { type: 'ball', seq: 3, matchId: 'demo' },
    ];

    beforeAll(async () => {
      server = http.createServer();
      wss = new WebSocketServer({ server, path: '/ws' });

      wss.on('connection', (socket, req) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const matchId = url.searchParams.get('matchId');
        const since = Number(url.searchParams.get('since') ?? '0');

        if (matchId !== 'demo' || !Number.isInteger(since) || since < 0) {
          socket.close(1008, 'Invalid matchId or since');
          return;
        }

        for (const ball of persistedBalls) {
          if (ball.seq > since) socket.send(JSON.stringify(ball));
        }
      });

      await new Promise<void>((res) => server.listen(0, '127.0.0.1', res));
      port = (server.address() as { port: number }).port;
    });

    afterAll(async () => {
      await new Promise<void>((res) => wss.close(() => res()));
      await new Promise<void>((res) => server.close(() => res()));
    });

    it('replays seqs 2 and 3 (not 1) in order when since=1', async () => {
      const received: Array<{ type: string; seq: number; matchId: string }> = [];

      await new Promise<void>((resolve, reject) => {
        const client = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=1`);

        client.on('message', (data) => {
          received.push(JSON.parse(data.toString()));
          if (received.length === 2) client.close();
        });

        client.on('close', () => resolve());
        client.on('error', reject);
      });

      expect(received).toEqual([
        { type: 'ball', seq: 2, matchId: 'demo' },
        { type: 'ball', seq: 3, matchId: 'demo' },
      ]);
    });
  });
});
