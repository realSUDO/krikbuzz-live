import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { MatchDetailResponse, PlayerRecord } from "@krikbuzz/shared";
import {
  computeCurrentPartnership,
  computeFallOfWickets,
  type PersistedDeliveryLike,
} from "../../apps/api/src/domain/cricket.js";
import {
  mapMatchDetailToMeta,
  mapMatchesToFeedCards,
} from "../../apps/web/lib/live-match-client.js";

const ROOT = resolve(import.meta.dirname, "../..");
const WEB_DIR = resolve(ROOT, "apps/web");

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe("Stage 6.5 Session 2 — Honesty Pass (Zero Mock Data & Derived Stats)", () => {
  it("contains zero mock fixtures or dev preview menus in runtime web code", () => {
    const runtimeFiles = [
      ...collectSourceFiles(join(WEB_DIR, "app")),
      ...collectSourceFiles(join(WEB_DIR, "components")),
      join(WEB_DIR, "lib/use-live-match.ts"),
      join(WEB_DIR, "lib/live-match-client.ts"),
      join(WEB_DIR, "lib/offline-match-cache.ts"),
    ];

    const forbidden = [
      /MOCK_DATASET/,
      /buildMatchFeedCards/,
      /mock-match/,
      /SA vs ENG/,
      /MI vs RCB/,
      /Border-Gavaskar/,
      /Dev Preview/,
      /Preview 422/,
      /Stage 5 AI Integration/,
    ];

    for (const file of runtimeFiles) {
      const src = readFileSync(file, "utf8");
      for (const pattern of forbidden) {
        expect(src, `Forbidden mock/dev leak ${pattern} in ${file}`).not.toMatch(
          pattern
        );
      }
    }
  });

  it("adds migration 0005 for nullable series, venue, and toss_summary columns", () => {
    const sqlPath = resolve(
      ROOT,
      "apps/api/drizzle/0005_stage6_5_match_metadata.sql"
    );
    expect(existsSync(sqlPath)).toBe(true);
    const sql = readFileSync(sqlPath, "utf8");
    expect(sql).toMatch(/ADD COLUMN "series" text/);
    expect(sql).toMatch(/ADD COLUMN "venue" text/);
    expect(sql).toMatch(/ADD COLUMN "toss_summary" text/);
  });

  it("derives real fall of wickets and current partnership from deliveries", () => {
    const players: PlayerRecord[] = [
      { id: "p1", matchId: "demo", teamCode: "IND", name: "Rohit Sharma", role: "batter", battingOrder: 1 },
      { id: "p2", matchId: "demo", teamCode: "IND", name: "Virat Kohli", role: "batter", battingOrder: 2 },
      { id: "p3", matchId: "demo", teamCode: "IND", name: "Hardik Pandya", role: "all_rounder", battingOrder: 3 },
      { id: "b1", matchId: "demo", teamCode: "AUS", name: "Pat Cummins", role: "bowler", battingOrder: 8 },
    ];
    const playersById = new Map(players.map((p) => [p.id, p]));

    const deliveries: PersistedDeliveryLike[] = [
      {
        seq: 1,
        inningsNumber: 1,
        overNumber: 1,
        ballInOver: 1,
        isLegal: true,
        strikerId: "p1",
        nonStrikerId: "p2",
        bowlerId: "b1",
        batterRuns: 4,
        extraType: "none",
        extraRuns: 0,
        totalRuns: 4,
        isWicket: false,
        wicketType: null,
        dismissedPlayerId: null,
        displayLabel: "4",
        createdAt: new Date("2026-12-26T00:00:01Z"),
      },
      {
        seq: 2,
        inningsNumber: 1,
        overNumber: 1,
        ballInOver: 2,
        isLegal: true,
        strikerId: "p1",
        nonStrikerId: "p2",
        bowlerId: "b1",
        batterRuns: 0,
        extraType: "none",
        extraRuns: 0,
        totalRuns: 0,
        isWicket: true,
        wicketType: "bowled",
        dismissedPlayerId: "p1",
        displayLabel: "W",
        createdAt: new Date("2026-12-26T00:00:02Z"),
      },
      {
        seq: 3,
        inningsNumber: 1,
        overNumber: 1,
        ballInOver: 3,
        isLegal: false,
        strikerId: "p3",
        nonStrikerId: "p2",
        bowlerId: "b1",
        batterRuns: 0,
        extraType: "wide",
        extraRuns: 1,
        totalRuns: 1,
        isWicket: false,
        wicketType: null,
        dismissedPlayerId: null,
        displayLabel: "1wd",
        createdAt: new Date("2026-12-26T00:00:03Z"),
      },
      {
        seq: 4,
        inningsNumber: 1,
        overNumber: 1,
        ballInOver: 3,
        isLegal: true,
        strikerId: "p3",
        nonStrikerId: "p2",
        bowlerId: "b1",
        batterRuns: 6,
        extraType: "none",
        extraRuns: 0,
        totalRuns: 6,
        isWicket: false,
        wicketType: null,
        dismissedPlayerId: null,
        displayLabel: "6",
        createdAt: new Date("2026-12-26T00:00:04Z"),
      },
    ];

    const fow = computeFallOfWickets(deliveries, playersById);
    expect(fow).toEqual([
      {
        wicketNumber: 1,
        score: 4,
        overs: "0.2",
        batterName: "Rohit Sharma",
        dismissal: "b Pat Cummins",
      },
    ]);

    // Wides add to partnership runs (1 + 6 = 7) but NOT balls faced (only 1 legal ball after wicket)
    const partnership = computeCurrentPartnership(
      deliveries,
      playersById,
      "p3",
      "p2",
      false
    );
    expect(partnership).toEqual({
      runs: 7,
      balls: 1,
      batter1Name: "Hardik Pandya",
      batter2Name: "Virat Kohli",
    });

    expect(
      computeCurrentPartnership(deliveries, playersById, "p3", "p2", true)
    ).toBeNull();
  });

  it("maps real match metadata and feed cards without any mock fallback", () => {
    const detail: MatchDetailResponse = {
      match: {
        id: "demo",
        title: "IND vs AUS — Live T20",
        teamA: { code: "IND", name: "India" },
        teamB: { code: "AUS", name: "Australia" },
        format: "T20",
        maxOvers: 20,
        status: "completed",
        currentInnings: 2,
        lastSeq: 120,
        target: 165,
        resultSummary: "IND won by 6 wickets",
        series: "Simulated T20 · Demo Match",
        venue: "Wankhede Stadium, Mumbai",
        tossSummary: "India won the toss and opted to bat first",
        score: { runs: 165, wickets: 4, overs: "18.3", runRate: 8.92 },
        requiredRunRate: null,
        activeViewers: 3,
        updatedAt: "2026-12-26T10:00:00.000Z",
      },
      innings: [],
      currentInnings: {
        id: "demo:2",
        number: 2,
        battingTeam: { code: "IND", name: "India" },
        bowlingTeam: { code: "AUS", name: "Australia" },
        status: "completed",
        score: { runs: 165, wickets: 4, overs: "18.3", runRate: 8.92 },
        legalBalls: 111,
        extras: { total: 5, wide: 3, noBall: 1, bye: 0, legBye: 1 },
        batters: [],
        bowlers: [],
        recentOvers: [],
        currentPartnership: {
          runs: 42,
          balls: 24,
          batter1Name: "Hardik Pandya",
          batter2Name: "Virat Kohli",
        },
        lastWicket: {
          wicketNumber: 4,
          score: 123,
          overs: "14.3",
          batterName: "Rishabh Pant",
          dismissal: "b Pat Cummins",
        },
        fallOfWickets: [],
      },
      recentBalls: [],
      simulation: {
        matchId: "demo",
        mode: "AUTO",
        isRunning: false,
        intervalMs: 2500,
        activeViewers: 3,
        lastSeq: 120,
        startedAt: null,
        lastViewerAt: null,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
      },
      openPredictionWindow: null,
    };

    const meta = mapMatchDetailToMeta(detail);
    expect(meta.series).toBe("Simulated T20 · Demo Match");
    expect(meta.venue).toBe("Wankhede Stadium, Mumbai");
    expect(meta.toss).toBe("India won the toss and opted to bat first");
    expect(meta.resultSummary).toBe("IND won by 6 wickets");
    expect(meta.currentPartnership?.runs).toBe(42);
    expect(meta.lastWicket).toBe("Rishabh Pant 123/4 (14.3 ov)");

    const cards = mapMatchesToFeedCards([detail.match]);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.status).toBe("result");
    expect(cards[0]?.statusLine).toBe("IND won by 6 wickets");

    const queuedCards = mapMatchesToFeedCards([
      {
        ...detail.match,
        id: "queue-1",
        status: "scheduled",
        currentInnings: 1,
        resultSummary: null,
        score: { runs: 0, wickets: 0, overs: "0.0", runRate: 0 },
      },
    ]);
    expect(queuedCards[0]?.status).toBe("upcoming");
    expect(queuedCards[0]?.isInteractive).toBe(false);
    expect(queuedCards[0]?.team1Score).toBeUndefined();
    expect(queuedCards[0]?.crr).toBeUndefined();
    expect(queuedCards[0]?.statusLine).toBe("Up next in queue");
  });
});
