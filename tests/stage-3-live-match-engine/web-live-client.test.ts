import { describe, expect, it } from 'vitest';
import type { BallEvent } from '@krikbuzz/shared';
import {
  buildMatchWsUrl,
  mergeUniqueSortedBalls,
} from '../../apps/web/lib/live-match-client.js';

function makeBall(seq: number, commentary: string | null = null): BallEvent {
  return {
    type: 'ball',
    seq,
    matchId: 'demo',
    innings: 1,
    over: 1,
    ballInOver: Math.min(6, seq),
    isLegal: true,
    batterRuns: 1,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 1,
    isWicket: false,
    wicketType: null,
    displayLabel: '1',
    score: { runs: seq, wickets: 0, overs: `0.${seq}`, runRate: 6 },
    commentary,
    createdAt: '2026-12-26T00:00:00.000Z',
    strikerName: 'Rohit Sharma',
    bowlerName: 'Pat Cummins',
  };
}

describe('Stage 3 — Web live client helpers', () => {
  it('builds valid /ws?matchId=<id>&since=<seq> URLs', () => {
    const url = buildMatchWsUrl('demo', 12);
    expect(url).toMatch(/\/ws\?matchId=demo&since=12$/);

    const clamped = buildMatchWsUrl('demo', -5);
    expect(clamped).toMatch(/\/ws\?matchId=demo&since=0$/);
  });

  it('deduplicates, sorts ascending by seq, and preserves existing commentary', () => {
    const existing = [
      { ...makeBall(2, 'Saved commentary'), batter: 'Rohit Sharma', bowler: 'Pat Cummins' },
      { ...makeBall(1, null), batter: 'Rohit Sharma', bowler: 'Pat Cummins' },
    ];
    const incoming = [makeBall(3, null), makeBall(2, null)];

    const merged = mergeUniqueSortedBalls(existing, incoming);
    expect(merged.map((b) => b.seq)).toEqual([1, 2, 3]);
    expect(merged[1]!.commentary).toBe('Saved commentary');
  });
});
