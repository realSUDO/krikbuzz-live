import { describe, expect, it } from 'vitest';
import {
  MOCK_DATASET,
  buildMatchFeedCards,
  getBucketForRuns,
  recomputeOversFromBalls,
  scorePrediction,
} from '../../apps/web/lib/mock-match.ts';
import {
  formatEconomy,
  formatRunRate,
  formatStrikeRate,
  getInitials,
} from '../../apps/web/lib/utils.ts';

function parseLegalBalls(overs: string): number {
  const [completedStr, remStr] = overs.split('.');
  return Number(completedStr) * 6 + Number(remStr);
}

describe('Stage 2 — Mock dataset cricket math & @krikbuzz/shared contracts', () => {
  it('assigns strictly increasing seq numbers across initial and upcoming deliveries', () => {
    const allBalls = [...MOCK_DATASET.balls, ...MOCK_DATASET.upcomingBalls];
    expect(allBalls.length).toBeGreaterThan(0);

    for (let i = 1; i < allBalls.length; i++) {
      expect(allBalls[i]!.seq, `seq at index ${i} must be greater than index ${i - 1}`).toBeGreaterThan(allBalls[i - 1]!.seq);
      expect(allBalls[i]!.type).toBe('ball');
      expect(allBalls[i]!.matchId).toBe(MOCK_DATASET.match.id);
    }
  });

  it('advances overs only on legal balls and keeps running score mathematically exact', () => {
    const balls = MOCK_DATASET.balls;
    let expectedRuns = 101;
    let expectedWickets = 3;
    let expectedLegalBalls = 66;

    for (const ball of balls) {
      expect(ball.totalRuns).toBe(ball.batterRuns + ball.extraRuns);

      expectedRuns += ball.totalRuns;
      if (ball.isWicket) expectedWickets++;
      if (ball.isLegal) expectedLegalBalls++;

      const expectedOvers = `${Math.floor(expectedLegalBalls / 6)}.${expectedLegalBalls % 6}`;
      const expectedRunRate = Number((expectedRuns / (expectedLegalBalls / 6)).toFixed(2));

      expect(ball.score.runs).toBe(expectedRuns);
      expect(ball.score.wickets).toBe(expectedWickets);
      expect(ball.score.overs).toBe(expectedOvers);
      expect(ball.score.runRate).toBe(expectedRunRate);
    }

    const illegals = balls.filter((b) => !b.isLegal);
    expect(illegals.some((b) => b.extraType === 'wide')).toBe(true);
    expect(illegals.some((b) => b.extraType === 'no_ball')).toBe(true);
  });

  it('reconciles innings 2 batting scorecard runs and balls faced with exact ICC rules', () => {
    const inn2 = MOCK_DATASET.inningsList.find((inn) => inn.innings === 2);
    expect(inn2).toBeDefined();

    const batterRuns = inn2!.batters.reduce((sum, b) => sum + b.runs, 0);
    const batterBallsFaced = inn2!.batters.reduce((sum, b) => sum + b.balls, 0);
    const extrasSum =
      inn2!.extras.wide + inn2!.extras.noBall + inn2!.extras.bye + inn2!.extras.legBye;

    expect(extrasSum).toBe(inn2!.extras.total);
    expect(batterRuns + inn2!.extras.total).toBe(inn2!.score.runs);

    // 87 legal balls + 1 no-ball (counts as ball faced; wides do not) = 88
    expect(parseLegalBalls(inn2!.score.overs)).toBe(87);
    expect(batterBallsFaced).toBe(87 + inn2!.extras.noBall);
  });

  it('builds consistent recent overs summaries including partial current over', () => {
    const overs = recomputeOversFromBalls(MOCK_DATASET.balls);
    expect(overs.length).toBe(4); // Overs 12, 13, 14, 15

    expect(overs.map((o) => ({ over: o.over, totalRuns: o.totalRuns, wickets: o.wickets }))).toEqual([
      { over: 12, totalRuns: 10, wickets: 0 },
      { over: 13, totalRuns: 13, wickets: 1 },
      { over: 14, totalRuns: 9, wickets: 0 },
      { over: 15, totalRuns: 9, wickets: 0 },
    ]);

    expect(overs[overs.length - 1]!.isCurrent).toBe(true);
    expect(overs[0]!.isCurrent).toBeUndefined();
  });

  it('scores prediction buckets accurately (10 exact, 3 adjacent, 0 miss)', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');

    expect(scorePrediction('6-10', '6-10')).toEqual({ points: 10, outcome: 'exact' });
    expect(scorePrediction('0-5', '6-10')).toEqual({ points: 3, outcome: 'adjacent' });
    expect(scorePrediction('6-10', '11+')).toEqual({ points: 3, outcome: 'adjacent' });
    expect(scorePrediction('0-5', '11+')).toEqual({ points: 0, outcome: 'miss' });
    expect(scorePrediction('11+', '0-5')).toEqual({ points: 0, outcome: 'miss' });
  });

  it('keeps leaderboard sorted without leaking emails and covers pending AI + Ask refusal', () => {
    for (let i = 0; i < MOCK_DATASET.leaderboard.length; i++) {
      const entry = MOCK_DATASET.leaderboard[i]!;
      expect(entry.rank).toBe(i + 1);
      expect('email' in entry, 'Leaderboard entries must not expose email').toBe(false);
      if (i > 0) {
        expect(entry.points).toBeLessThanOrEqual(MOCK_DATASET.leaderboard[i - 1]!.points);
      }
    }

    expect(
      MOCK_DATASET.balls.some((b) => b.commentary === null),
      'Mock dataset should include pending async commentary lines',
    ).toBe(true);

    expect(
      MOCK_DATASET.askCatalog['who will win this match?']?.refused,
      'Ask catalog must refuse future outcome speculation',
    ).toBe(true);

    expect(MOCK_DATASET.askCatalog['who is the top scorer?']?.refused).toBe(false);
  });

  it('keeps MatchFeed featured demo card synced with live mock scoreboard', () => {
    const cards = buildMatchFeedCards();
    const demoCard = cards.find((c) => c.id === MOCK_DATASET.match.id);
    expect(demoCard).toBeDefined();
    expect(demoCard?.isInteractive).toBe(true);
    expect(demoCard?.team2Score).toBe('142/4');
    expect(demoCard?.statusLine).toBe('India need 45 runs in 33 balls');

    const nextBall = MOCK_DATASET.upcomingBalls[0];
    const updatedCards = buildMatchFeedCards(nextBall.score);
    const updatedDemo = updatedCards.find((c) => c.id === MOCK_DATASET.match.id);
    expect(updatedDemo?.team2Score).toBe(`${nextBall.score.runs}/${nextBall.score.wickets}`);
    expect(updatedDemo?.statusLine).toContain('India need 41 runs in 32 balls');
  });

  it('formats rates and initials safely on zero denominators', () => {
    expect(formatRunRate(Number.NaN)).toBe('0.00');
    expect(formatStrikeRate(0, 0)).toBe('0.0');
    expect(formatStrikeRate(42, 23)).toBe('182.6');
    expect(formatEconomy(0, 0)).toBe('0.00');
    expect(formatEconomy(26, 24)).toBe('6.50');
    expect(getInitials('Ananya R.')).toBe('AR');
    expect(getInitials('Mohan')).toBe('MO');
  });
});
