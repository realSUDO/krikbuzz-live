import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildMatchRowsForFixture,
  MATCH_FIXTURE_POOL,
  pickNextFixture,
} from "../../apps/api/src/db/fixtures.js";

const ROOT = resolve(import.meta.dirname, "../..");

describe("Stage 6.5 Session 3.5 — Rotating Match Queue & History Retention", () => {
  it("provides 6 unique T20 fixtures with complete 22-player squads and real metadata", () => {
    expect(MATCH_FIXTURE_POOL.length).toBeGreaterThanOrEqual(6);
    expect(new Set(MATCH_FIXTURE_POOL.map((f) => f.title)).size).toBe(
      MATCH_FIXTURE_POOL.length
    );

    for (const fixture of MATCH_FIXTURE_POOL) {
      expect(fixture.series.length).toBeGreaterThan(0);
      expect(fixture.venue.length).toBeGreaterThan(0);
      expect(fixture.tossSummary.length).toBeGreaterThan(0);
      expect(fixture.teamA.squad).toHaveLength(11);
      expect(fixture.teamB.squad).toHaveLength(11);

      const rows = buildMatchRowsForFixture("queue-1", fixture);
      expect(rows.match.id).toBe("queue-1");
      expect(rows.match.status).toBe("scheduled");
      expect(rows.innings).toHaveLength(2);
      expect(rows.players).toHaveLength(22);
      expect(new Set(rows.players.map((p) => p.id)).size).toBe(22);
    }
  });

  it("excludes active & queued titles when picking the next fixture", () => {
    const exclude = [
      MATCH_FIXTURE_POOL[0]!.title,
      MATCH_FIXTURE_POOL[1]!.title,
    ];
    for (let i = 0; i < 20; i += 1) {
      const picked = pickNextFixture(exclude, () => (i % 10) / 10);
      expect(exclude).not.toContain(picked.title);
    }
  });

  it("uses bulk archive SQL, FK-safe deletion order, and preserves ai_jobs telemetry", () => {
    const repoSrc = readFileSync(
      resolve(ROOT, "apps/api/src/services/match-repository.ts"),
      "utf8"
    );

    expect(repoSrc).toContain("async rotateMatchQueue");
    expect(repoSrc).toMatch(/INSERT INTO deliveries/);
    expect(repoSrc).toMatch(/histRows\.slice\(2\)/);
    expect(repoSrc).toMatch(/histRows\.slice\(5\)/);
    // Must never delete ai_jobs inside rotateMatchQueue
    const rotateBlock = repoSrc.slice(repoSrc.indexOf("async rotateMatchQueue"));
    expect(rotateBlock).not.toMatch(/delete\(aiJobs\)/);
    // Must delete deliveries before players / expired matches (ON DELETE RESTRICT)
    const delDelivIdx = rotateBlock.indexOf("delete(deliveries)");
    const delMatchIdx = rotateBlock.indexOf("delete(matches)");
    expect(delDelivIdx).toBeGreaterThan(-1);
    expect(delMatchIdx).toBeGreaterThan(delDelivIdx);
  });
});
