#!/usr/bin/env node
/**
 * Read-only production/local evaluator smoke test for Krikbuzz Live.
 *
 * Usage:
 *   node scripts/eval-smoke.mjs --base-url https://<APP_DOMAIN>
 *   node scripts/eval-smoke.mjs --base-url http://127.0.0.1:3001 --skip-web
 *
 * Safe by default: performs zero writes, signups, chat posts, or AI calls.
 */

const args = process.argv.slice(2);
const baseUrlIdx = args.indexOf('--base-url');
const rawBaseUrl =
  (baseUrlIdx !== -1 ? args[baseUrlIdx + 1] : process.env.EVAL_BASE_URL) ?? '';
const skipWeb = args.includes('--skip-web');
const skipWs = args.includes('--skip-ws');

if (!rawBaseUrl) {
  console.error(
    'Usage: node scripts/eval-smoke.mjs --base-url https://<APP_DOMAIN> [--skip-web] [--skip-ws]',
  );
  process.exit(1);
}

const baseUrl = rawBaseUrl.replace(/\/+$/, '');
const wsBase = `${baseUrl.replace(/^http/i, 'ws')}/ws`;

let passed = 0;
let failed = 0;

async function check(name, fn) {
  const startedAt = performance.now();
  try {
    const detail = await fn();
    const ms = (performance.now() - startedAt).toFixed(0);
    console.log(`PASS  ${name} (${ms}ms)${detail ? ` — ${detail}` : ''}`);
    passed += 1;
  } catch (err) {
    const ms = (performance.now() - startedAt).toFixed(0);
    console.error(
      `FAIL  ${name} (${ms}ms) — ${err instanceof Error ? err.message : String(err)}`,
    );
    failed += 1;
  }
}

async function fetchJson(pathname, init) {
  const res = await fetch(`${baseUrl}${pathname}`, init);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Expected JSON from ${pathname}, got HTTP ${res.status}`);
  }
  return { res, json };
}

async function getWsCtor() {
  if (typeof globalThis.WebSocket === 'function') return globalThis.WebSocket;
  const mod = await import('ws');
  return mod.WebSocket;
}

await check('GET /api/health', async () => {
  const { res, json } = await fetchJson('/api/health');
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  if (json?.status !== 'ok') throw new Error(`Unexpected payload: ${JSON.stringify(json)}`);
  return `db=${json.database ?? 'n/a'} valkey=${json.valkey ?? 'n/a'}`;
});

await check('GET /api/matches', async () => {
  const { res, json } = await fetchJson('/api/matches');
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const list = Array.isArray(json?.matches) ? json.matches : [];
  if (list.length === 0) throw new Error('Expected at least 1 real match (demo)');
  return `count=${list.length} ids=${list.map((m) => m.id).join(',')}`;
});

await check('GET /api/matches/demo', async () => {
  const { res, json } = await fetchJson('/api/matches/demo');
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  if (json?.match?.id !== 'demo') throw new Error('Missing demo match payload');
  return `status=${json.match.status} lastSeq=${json.match.lastSeq}`;
});

await check('GET /api/matches/demo/balls?since=0', async () => {
  const { res, json } = await fetchJson('/api/matches/demo/balls?since=0');
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const balls = Array.isArray(json?.balls) ? json.balls : [];
  for (let i = 1; i < balls.length; i += 1) {
    if (!(balls[i].seq > balls[i - 1].seq)) {
      throw new Error(`Balls out of order at index ${i}`);
    }
  }
  return `balls=${balls.length}`;
});

await check('GET /api/matches/demo/leaderboard (no PII)', async () => {
  const { res, json } = await fetchJson('/api/matches/demo/leaderboard');
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  if (!Array.isArray(json)) throw new Error('Expected array');
  for (const row of json) {
    if ('email' in row || 'password' in row || 'token' in row) {
      throw new Error('PII field leaked in leaderboard response');
    }
  }
  return `entries=${json.length}`;
});

await check('Unauth guards return 401', async () => {
  const routes = [
    { path: '/api/auth/me', method: 'GET' },
    {
      path: '/api/matches/demo/predictions',
      method: 'POST',
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    },
    {
      path: '/api/matches/demo/chat',
      method: 'POST',
      body: JSON.stringify({ text: 'smoke check' }),
    },
    {
      path: '/api/matches/demo/ask',
      method: 'POST',
      body: JSON.stringify({ question: 'Who is top scorer?' }),
    },
    {
      path: '/api/matches/demo/simulate',
      method: 'POST',
      body: JSON.stringify({ action: 'start' }),
    },
    { path: '/api/admin/matches/demo/status', method: 'GET' },
  ];
  for (const r of routes) {
    const res = await fetch(`${baseUrl}${r.path}`, {
      method: r.method,
      headers: r.body ? { 'Content-Type': 'application/json' } : undefined,
      body: r.body,
    });
    if (res.status !== 401) {
      throw new Error(`${r.method} ${r.path} returned ${res.status}, expected 401`);
    }
  }
  return `${routes.length}/6 returned 401`;
});

if (!skipWeb) {
  await check('GET /manifest.webmanifest', async () => {
    const { res, json } = await fetchJson('/manifest.webmanifest');
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    if (!json?.name) throw new Error('Manifest missing name');
    return json.name;
  });

  await check('GET /serwist/sw.js', async () => {
    const res = await fetch(`${baseUrl}/serwist/sw.js`);
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    if (body.length < 100) throw new Error('Service worker response unexpectedly tiny');
    return `${body.length} bytes`;
  });
}

if (!skipWs) {
  await check('WS /ws?matchId=demo&since=0 handshake', async () => {
    const WsCtor = await getWsCtor();
    await new Promise((resolve, reject) => {
      const ws = new WsCtor(`${wsBase}?matchId=demo&since=0`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WebSocket handshake timed out after 5s'));
      }, 5_000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        ws.close(1000, 'smoke complete');
        resolve();
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('WebSocket error during handshake'));
      });
    });
    return 'connected & closed cleanly';
  });
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
