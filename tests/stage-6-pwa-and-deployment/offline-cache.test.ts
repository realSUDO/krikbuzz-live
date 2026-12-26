import { describe, expect, it } from "vitest";
import type { MatchDetailResponse } from "@krikbuzz/shared";
import type { BallDetail } from "../../apps/web/components/match-centre/types";
import { mergeUniqueSortedBalls } from "../../apps/web/lib/live-match-client";
import {
  buildCachedMatchSnapshot,
  clearCachedMatchSnapshot,
  getOfflineMatchCacheKey,
  MAX_CACHED_BALLS,
  OFFLINE_CACHE_VERSION,
  parseCachedMatchSnapshot,
  readCachedMatchSnapshot,
  writeCachedMatchSnapshot,
  type StorageLike,
} from "../../apps/web/lib/offline-match-cache";

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

function makeBall(seq: number, commentary: string | null = null): BallDetail {
  return {
    type: "ball",
    seq,
    matchId: "demo",
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ballInOver: ((seq - 1) % 6) + 1,
    isLegal: true,
    batterRuns: 1,
    extraType: "none",
    extraRuns: 0,
    totalRuns: 1,
    isWicket: false,
    wicketType: null,
    dismissedPlayerId: null,
    strikerId: "p1",
    strikerName: "Rohit Sharma",
    nonStrikerId: "p2",
    bowlerId: "p12",
    bowlerName: "Mitchell Starc",
    score: {
      runs: seq,
      wickets: 0,
      overs: `${Math.floor(seq / 6)}.${seq % 6}`,
      runRate: 6,
    },
    displayLabel: "1",
    commentary,
    createdAt: "2026-12-26T06:00:00.000Z",
    batter: "Rohit Sharma",
    bowler: "Mitchell Starc",
  };
}

function makeDetail(lastSeq = 5): MatchDetailResponse {
  return {
    match: {
      id: "demo",
      title: "IND vs AUS — Live T20",
      teamA: { name: "India", code: "IND" },
      teamB: { name: "Australia", code: "AUS" },
      format: "T20",
      maxOvers: 20,
      status: "live",
      currentInnings: 1,
      lastSeq,
      target: null,
      resultSummary: null,
      score: {
        runs: lastSeq,
        wickets: 0,
        overs: `${Math.floor(lastSeq / 6)}.${lastSeq % 6}`,
        runRate: 6,
      },
      requiredRunRate: null,
      activeViewers: 4,
      updatedAt: "2026-12-26T06:00:00.000Z",
    },
    innings: [],
    currentInnings: null,
    recentBalls: [],
    openPredictionWindow: null,
    simulation: {
      matchId: "demo",
      mode: "AUTO",
      isRunning: true,
      intervalMs: 2500,
      activeViewers: 4,
      lastSeq,
      startedAt: "2026-12-26T05:55:00.000Z",
      lastViewerAt: "2026-12-26T06:00:00.000Z",
      leaseOwner: "secret-internal-owner-uuid",
      leaseExpiresAt: "2026-12-26T06:00:15.000Z",
      lastError: null,
    },
  };
}

describe("Stage 6 — Offline Match Cache", () => {
  it("uses a versioned match-scoped storage key", () => {
    expect(getOfflineMatchCacheKey("demo")).toBe("krikbuzz_match_cache_v1:demo");
  });

  it("caps stored balls to the latest 120 sorted and deduplicated by seq", () => {
    const balls: BallDetail[] = [];
    for (let seq = 1; seq <= MAX_CACHED_BALLS + 30; seq++) {
      balls.push(makeBall(seq, `Line ${seq}`));
    }
    // Insert an out-of-order duplicate without commentary
    balls.push(makeBall(MAX_CACHED_BALLS + 25, null));

    const snapshot = buildCachedMatchSnapshot({
      matchId: "demo",
      detail: makeDetail(10),
      balls,
      lastSeq: 10,
      savedAt: "2026-12-26T06:05:00.000Z",
    });

    expect(snapshot.balls).toHaveLength(MAX_CACHED_BALLS);
    expect(snapshot.balls[0]?.seq).toBe(31);
    expect(snapshot.balls[snapshot.balls.length - 1]?.seq).toBe(
      MAX_CACHED_BALLS + 30
    );
    expect(snapshot.lastSeq).toBe(MAX_CACHED_BALLS + 30);

    // Duplicate without commentary must not erase existing commentary
    const kept = snapshot.balls.find((b) => b.seq === MAX_CACHED_BALLS + 25);
    expect(kept?.commentary).toBe(`Line ${MAX_CACHED_BALLS + 25}`);
  });

  it("strips internal lease metadata and any injected private fields", () => {
    const pollutedDetail = {
      ...makeDetail(4),
      token: "Bearer super-secret",
      email: "fan@example.com",
    } as unknown as MatchDetailResponse;

    const pollutedBall = {
      ...makeBall(4, "Single to mid-on."),
      authToken: "should-not-persist",
      email: "secret@example.com",
    } as unknown as BallDetail;

    const snapshot = buildCachedMatchSnapshot({
      matchId: "demo",
      detail: pollutedDetail,
      balls: [pollutedBall],
      lastSeq: 4,
    });

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain("secret-internal-owner-uuid");
    expect(serialized).not.toContain("super-secret");
    expect(serialized).not.toContain("should-not-persist");
    expect(serialized).not.toContain("fan@example.com");
    expect(serialized).not.toContain("secret@example.com");
    expect(snapshot.detail.simulation.leaseOwner).toBeNull();
    expect(snapshot.detail.simulation.leaseExpiresAt).toBeNull();
  });

  it("round-trips valid snapshots and clears by matchId only", () => {
    const storage = createMemoryStorage();
    const demoSnapshot = buildCachedMatchSnapshot({
      matchId: "demo",
      detail: makeDetail(3),
      balls: [makeBall(1), makeBall(2), makeBall(3)],
      lastSeq: 3,
      savedAt: "2026-12-26T06:01:00.000Z",
    });
    const otherSnapshot = buildCachedMatchSnapshot({
      matchId: "other",
      detail: {
        ...makeDetail(1),
        match: { ...makeDetail(1).match, id: "other" },
      },
      balls: [],
      lastSeq: 1,
      savedAt: "2026-12-26T06:01:00.000Z",
    });

    expect(writeCachedMatchSnapshot(demoSnapshot, storage)).toBe(true);
    expect(writeCachedMatchSnapshot(otherSnapshot, storage)).toBe(true);

    const loaded = readCachedMatchSnapshot("demo", storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.version).toBe(OFFLINE_CACHE_VERSION);
    expect(loaded?.lastSeq).toBe(3);
    expect(loaded?.balls).toHaveLength(3);

    clearCachedMatchSnapshot("demo", storage);
    expect(readCachedMatchSnapshot("demo", storage)).toBeNull();
    expect(readCachedMatchSnapshot("other", storage)).not.toBeNull();
  });

  it("rejects corrupted, outdated, or mismatched cached blobs", () => {
    expect(parseCachedMatchSnapshot(null, "demo")).toBeNull();
    expect(parseCachedMatchSnapshot("{not-json", "demo")).toBeNull();
    expect(
      parseCachedMatchSnapshot(
        JSON.stringify({ version: 99, matchId: "demo" }),
        "demo"
      )
    ).toBeNull();
    expect(
      parseCachedMatchSnapshot(
        JSON.stringify(
          buildCachedMatchSnapshot({
            matchId: "other",
            detail: {
              ...makeDetail(1),
              match: { ...makeDetail(1).match, id: "other" },
            },
            balls: [],
            lastSeq: 1,
          })
        ),
        "demo"
      )
    ).toBeNull();
    expect(
      parseCachedMatchSnapshot(
        JSON.stringify({
          ...buildCachedMatchSnapshot({
            matchId: "demo",
            detail: makeDetail(1),
            balls: [],
            lastSeq: 1,
          }),
          lastSeq: -5,
        }),
        "demo"
      )
    ).toBeNull();
  });

  it("handles storage failures gracefully without throwing", () => {
    const brokenStorage: StorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };

    const snapshot = buildCachedMatchSnapshot({
      matchId: "demo",
      detail: makeDetail(1),
      balls: [makeBall(1)],
      lastSeq: 1,
    });

    expect(writeCachedMatchSnapshot(snapshot, brokenStorage)).toBe(false);
    expect(readCachedMatchSnapshot("demo", brokenStorage)).toBeNull();
    expect(() => clearCachedMatchSnapshot("demo", brokenStorage)).not.toThrow();
  });

  it("merges replayed deliveries after reconnect with zero gaps or duplicates", () => {
    const cached = [makeBall(1, "Dot."), makeBall(2, "Single.")];
    const replayed = [makeBall(2, null), makeBall(4, "Four!"), makeBall(3, "Two.")];
    const merged = mergeUniqueSortedBalls(cached, replayed);

    expect(merged.map((b) => b.seq)).toEqual([1, 2, 3, 4]);
    expect(merged[1]?.commentary).toBe("Single.");
    expect(merged[2]?.commentary).toBe("Two.");
    expect(merged[3]?.commentary).toBe("Four!");
  });
});
