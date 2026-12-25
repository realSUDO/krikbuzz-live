#!/usr/bin/env node
/**
 * Stage 1.5 — Realtime compatibility spike
 *
 * Tests whether a raw WebSocket client connecting to:
 *   ws://127.0.0.1:<port>/ws?matchId=demo&since=0
 * (matching the evaluator contract in brief.md §12) works with:
 *   1. Socket.IO server mounted at /ws (optional; requires socket.io resolvable)
 *   2. Raw `ws` server mounted at /ws
 *
 * Run:
 *   node scripts/spike-realtime.mjs
 *
 * Or pass NODE_PATH pointing to a temp dir containing socket.io to test both:
 *   NODE_PATH=/tmp/krikbuzz-spike/node_modules node scripts/spike-realtime.mjs
 */

import http from 'node:http';
import WebSocket, { WebSocketServer } from '../apps/api/node_modules/ws/wrapper.mjs';

let SocketIOServer = null;
try {
  ({ Server: SocketIOServer } = await import('socket.io'));
} catch {
  // Optional: only required when explicitly re-running the Socket.IO comparison
}

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve(server.address().port);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function testRawWs() {
  const server = http.createServer();
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const matchId = url.searchParams.get('matchId');
    const since = Number(url.searchParams.get('since') ?? '0');

    // Simulate ordered replay for missed deliveries (seq > since)
    for (const seq of [1, 2, 3]) {
      if (seq > since) {
        socket.send(JSON.stringify({ type: 'ball', seq, matchId }));
      }
    }
  });

  const port = await listen(server);
  const received = [];

  await new Promise((resolve, reject) => {
    const client = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
    const timer = setTimeout(() => {
      client.close();
      reject(new Error('Raw ws test timed out'));
    }, 3000);

    client.on('message', (data) => {
      const parsed = JSON.parse(data.toString());
      received.push(parsed);
      if (received.length === 3) {
        clearTimeout(timer);
        client.close();
        resolve();
      }
    });

    client.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  wss.close();
  await closeServer(server);
  return {
    passed:
      received.length === 3 &&
      received.every((m, idx) => m.type === 'ball' && m.seq === idx + 1 && m.matchId === 'demo'),
    frames: received,
  };
}

async function testSocketIO() {
  if (!SocketIOServer) {
    return { skipped: true, reason: 'socket.io not installed in current NODE_PATH' };
  }

  const server = http.createServer();
  const io = new SocketIOServer(server, { path: '/ws' });
  io.on('connection', (socket) => {
    socket.emit('ball', { type: 'ball', seq: 1 });
  });

  const port = await listen(server);
  const outcome = await new Promise((resolve) => {
    const client = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
    const messages = [];
    const timer = setTimeout(() => {
      client.close();
      resolve({ status: 'timeout', messages });
    }, 1500);

    client.on('message', (data) => {
      const text = data.toString();
      let isRawJsonBall = false;
      try {
        const parsed = JSON.parse(text);
        isRawJsonBall = parsed?.type === 'ball' && typeof parsed?.seq === 'number';
      } catch {
        isRawJsonBall = false;
      }
      messages.push({ raw: text, isRawJsonBall });
      clearTimeout(timer);
      client.close();
      resolve({ status: 'message', messages });
    });

    client.on('unexpected-response', (_req, res) => {
      clearTimeout(timer);
      resolve({ status: 'http_rejected', statusCode: res.statusCode, messages });
    });

    client.on('error', (err) => {
      clearTimeout(timer);
      resolve({ status: 'error', error: err.message, messages });
    });
  });

  io.close();
  await closeServer(server);
  return {
    passed: outcome.messages.some((m) => m.isRawJsonBall),
    outcome,
  };
}

async function main() {
  console.log('=== Stage 1.5 Realtime Compatibility Spike ===');
  const rawResult = await testRawWs();
  console.log('\n[1] Raw WebSocket (`ws`) at /ws?matchId=demo&since=0:');
  console.log(JSON.stringify(rawResult, null, 2));

  const sioResult = await testSocketIO();
  console.log('\n[2] Socket.IO server at /ws tested with raw WebSocket client:');
  console.log(JSON.stringify(sioResult, null, 2));

  if (!rawResult.passed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
