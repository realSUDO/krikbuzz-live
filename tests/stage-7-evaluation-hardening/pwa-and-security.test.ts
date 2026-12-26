import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MatchDetailResponse } from '@krikbuzz/shared';
import { resolveCorsOrigin } from '../../apps/api/src/http/cors.js';
import { buildCachedMatchSnapshot } from '../../apps/web/lib/offline-match-cache.js';

const ROOT = resolve(import.meta.dirname, '../..');

describe('Stage 7 (S7-E) — PWA Caching & Security Hygiene Audit', () => {
  it('strictly bypasses API, auth, admin, WS, non-GET, and Authorization requests in Service Worker', () => {
    const sw = readFileSync(resolve(ROOT, 'apps/web/app/sw.ts'), 'utf8');

    expect(sw).toContain('request.method !== "GET"');
    expect(sw).toContain('request.headers.has("authorization")');
    expect(sw).toContain('pathname.startsWith("/api/")');
    expect(sw).toContain('pathname.startsWith("/ws")');
    expect(sw).toContain('pathname.startsWith("/serwist/")');
    expect(sw).toContain('handler: new NetworkOnly()');
    // Default catch-all must remain NetworkOnly
    expect(sw).toMatch(/matcher:\s*\(\)\s*=>\s*true[\s\S]*?new NetworkOnly\(\)/);
  });

  it('keeps postgres and valkey private in docker-compose.prod.yml with no published host ports', () => {
    const compose = readFileSync(resolve(ROOT, 'docker-compose.prod.yml'), 'utf8');

    // Only Caddy may publish 80/443
    expect(compose).toContain('"80:80"');
    expect(compose).toContain('"443:443"');
    expect(compose).not.toMatch(/^\s*-\s*["']?.*:?(5432|6379)["']?\s*$/m);

    // Ensure postgres & valkey service blocks contain no `ports:` key
    const postgresBlock = compose.split('  postgres:')[1]?.split('  valkey:')[0] ?? '';
    const valkeyBlock = compose.split('  valkey:')[1]?.split('volumes:')[0] ?? '';
    expect(postgresBlock).not.toMatch(/^\s+ports:/m);
    expect(valkeyBlock).not.toMatch(/^\s+ports:/m);
  });

  it('preserves public Stage 6.5 match metadata while stripping auth/lease fields from offline cache', () => {
    const detail = {
      match: {
        id: 'demo',
        title: 'IND vs AUS — Live T20',
        teamA: { code: 'IND', name: 'India' },
        teamB: { code: 'AUS', name: 'Australia' },
        format: 'T20',
        maxOvers: 20,
        status: 'live',
        currentInnings: 1,
        lastSeq: 12,
        target: null,
        resultSummary: null,
        series: 'Simulated T20 · Demo Match',
        venue: 'Wankhede Stadium, Mumbai',
        tossSummary: 'India won the toss and opted to bat first',
        score: { runs: 18, wickets: 0, overs: '2.0', runRate: 9 },
        requiredRunRate: null,
        activeViewers: 5,
        updatedAt: '2026-12-26T12:00:00.000Z',
        email: 'leak@example.com',
        token: 'secret-token',
      },
      innings: [],
      currentInnings: null,
      recentBalls: [],
      openPredictionWindow: null,
      simulation: {
        matchId: 'demo',
        mode: 'AUTO',
        isRunning: true,
        intervalMs: 2999,
        activeViewers: 5,
        lastSeq: 12,
        startedAt: '2026-12-26T11:55:00.000Z',
        lastViewerAt: '2026-12-26T12:00:00.000Z',
        leaseOwner: 'internal-worker-id',
        leaseExpiresAt: '2026-12-26T12:00:30.000Z',
        lastError: 'internal error detail',
      },
    } as unknown as MatchDetailResponse;

    const snapshot = buildCachedMatchSnapshot({
      matchId: 'demo',
      detail,
      balls: [],
      lastSeq: 12,
    });

    expect(snapshot.detail.match.series).toBe('Simulated T20 · Demo Match');
    expect(snapshot.detail.match.venue).toBe('Wankhede Stadium, Mumbai');
    expect(snapshot.detail.match.tossSummary).toBe(
      'India won the toss and opted to bat first',
    );
    expect(snapshot.detail.match).not.toHaveProperty('email');
    expect(snapshot.detail.match).not.toHaveProperty('token');
    expect(snapshot.detail.simulation.leaseOwner).toBeNull();
    expect(snapshot.detail.simulation.leaseExpiresAt).toBeNull();
    expect(snapshot.detail.simulation.lastError).toBeNull();
  });

  it('rejects untrusted cross-origin requests in production CORS config', () => {
    const allowed = resolveCorsOrigin(
      'https://krikbuzz.example.com',
      'https://krikbuzz.example.com',
      true,
    );
    expect(allowed.allowOrigin).toBe('https://krikbuzz.example.com');

    const blocked = resolveCorsOrigin(
      'https://evil.example.com',
      'https://krikbuzz.example.com',
      true,
    );
    expect(blocked.allowOrigin).toBeNull();

    const unsetProd = resolveCorsOrigin('https://evil.example.com', undefined, true);
    expect(unsetProd.allowOrigin).toBeNull();
  });

  it('tracks zero .env, private key, or credential files in git', () => {
    const tracked = execFileSync('git', ['ls-files'], {
      cwd: ROOT,
      encoding: 'utf8',
    })
      .split(/\r?\n/)
      .filter(Boolean);

    const forbidden = tracked.filter((file) =>
      /^(?:.*\/)?\.env$|^(?:.*\/)?private(?:\.pub)?$|\.pem$|\.key$|id_rsa|id_ed25519/.test(
        file,
      ),
    );
    expect(forbidden).toEqual([]);
  });
});
