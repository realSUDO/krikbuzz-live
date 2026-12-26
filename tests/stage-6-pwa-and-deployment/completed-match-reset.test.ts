import { describe, expect, it } from "vitest";
import type { MatchDetailResponse, RealtimeEvent, SimulationMode } from "@krikbuzz/shared";
import { InMemoryEventBus, getMatchChannel } from "../../apps/api/src/realtime/pubsub";
import { SimulationManager } from "../../apps/api/src/simulation/simulator";
import type {
  MatchRepository,
  SimulationControlRow,
} from "../../apps/api/src/services/match-repository";

function createStubRepo(initial: {
  status: MatchDetailResponse["match"]["status"];
  mode: SimulationMode;
  isRunning?: boolean;
}) {
  let matchStatus = initial.status;
  let lastSeq = initial.status === "completed" ? 248 : 0;
  let resetCalls = 0;
  let releaseCalls = 0;

  const ctrl: SimulationControlRow = {
    matchId: "demo",
    mode: initial.mode,
    isRunning: initial.isRunning ?? false,
    intervalMs: 250,
    leaseOwner: initial.isRunning ? "sim-old" : null,
    leaseExpiresAt: initial.isRunning ? new Date(Date.now() + 15_000) : null,
    startedAt: initial.isRunning ? new Date() : null,
    lastViewerAt: new Date(),
    lastError: null,
    updatedAt: new Date(),
  };

  const repo: MatchRepository = {
    matchExists: async (id) => id === "demo",
    listMatches: async () => [],
    getMatchDetail: async (id, activeViewers): Promise<MatchDetailResponse | null> => {
      if (id !== "demo") return null;
      return {
        match: {
          id: "demo",
          title: "IND vs AUS — Live T20",
          teamA: { code: "IND", name: "India" },
          teamB: { code: "AUS", name: "Australia" },
          format: "T20",
          maxOvers: 20,
          status: matchStatus,
          currentInnings: matchStatus === "completed" ? 2 : 1,
          lastSeq,
          target: matchStatus === "completed" ? 263 : null,
          resultSummary: matchStatus === "completed" ? "IND won by 94 runs" : null,
          score: { runs: 168, wickets: 10, overs: "19.5", runRate: 8.47 },
          requiredRunRate: null,
          activeViewers,
          updatedAt: new Date().toISOString(),
        },
        innings: [],
        currentInnings: null,
        recentBalls: [],
        openPredictionWindow: null,
        simulation: {
          matchId: "demo",
          mode: ctrl.mode,
          isRunning: ctrl.isRunning,
          intervalMs: ctrl.intervalMs,
          leaseOwner: ctrl.leaseOwner,
          leaseExpiresAt: ctrl.leaseExpiresAt?.toISOString() ?? null,
          startedAt: ctrl.startedAt?.toISOString() ?? null,
          lastViewerAt: ctrl.lastViewerAt?.toISOString() ?? null,
          lastSeq,
          activeViewers,
          lastError: ctrl.lastError,
        },
      };
    },
    getScorecard: async () => null,
    getBallsSince: async () => [],
    getSimulationControl: async () => ({ ...ctrl }),
    listAllSimulationControls: async () => [{ ...ctrl }],
    acquireLease: async (_id, ownerId, ttl, opts) => {
      ctrl.leaseOwner = ownerId;
      ctrl.leaseExpiresAt = new Date(Date.now() + ttl);
      ctrl.isRunning = true;
      ctrl.mode = opts?.mode ?? ctrl.mode;
      ctrl.intervalMs = opts?.intervalMs ?? ctrl.intervalMs;
      ctrl.startedAt = new Date();
      return { ...ctrl };
    },
    renewLease: async () => true,
    releaseLease: async (_id, _ownerId, _opts) => {
      releaseCalls += 1;
      ctrl.isRunning = false;
      ctrl.leaseOwner = null;
      ctrl.leaseExpiresAt = null;
      return { ...ctrl };
    },
    updateSimulationSettings: async (_id, settings) => {
      if (settings.mode) ctrl.mode = settings.mode;
      if (settings.intervalMs) ctrl.intervalMs = settings.intervalMs;
      return { ...ctrl };
    },
    recordViewerActivity: async () => {
      ctrl.lastViewerAt = new Date();
    },
    commitNextDelivery: async () => null,
    resetMatch: async () => {
      resetCalls += 1;
      matchStatus = "scheduled";
      lastSeq = 0;
      ctrl.isRunning = false;
      ctrl.leaseOwner = null;
      ctrl.leaseExpiresAt = null;
      ctrl.startedAt = null;
      return { ...ctrl };
    },
  };

  return {
    repo,
    ctrl,
    getResetCalls: () => resetCalls,
    getReleaseCalls: () => releaseCalls,
  };
}

describe("Completed match lease release & reset", () => {
  it("releases the lease instead of staying falsely isRunning when tick gets null", async () => {
    const stub = createStubRepo({
      status: "completed",
      mode: "AUTO",
      isRunning: true,
    });
    const bus = new InMemoryEventBus();
    const manager = new SimulationManager(stub.repo, bus, {
      ownerId: "sim-old",
    });

    const ok = await manager.tick("demo");
    expect(ok).toBe(false);
    expect(stub.getReleaseCalls()).toBe(1);
    expect(stub.ctrl.isRunning).toBe(false);
    expect(stub.ctrl.leaseOwner).toBeNull();

    await manager.shutdown();
    await bus.close();
  });

  it("refuses phantom isRunning lease when starting a completed match", async () => {
    const stub = createStubRepo({ status: "completed", mode: "MANUAL" });
    const bus = new InMemoryEventBus();
    const manager = new SimulationManager(stub.repo, bus, {
      ownerId: "sim-test",
    });

    const status = await manager.start("demo");
    expect(status.isRunning).toBe(false);
    expect(status.leaseOwner).toBeNull();
    expect(status.lastSeq).toBe(248);

    await manager.shutdown();
    await bus.close();
  });

  it("resets completed match cleanly and emits scheduled match_status event", async () => {
    const stub = createStubRepo({ status: "completed", mode: "MANUAL" });
    const bus = new InMemoryEventBus();
    const events: RealtimeEvent[] = [];
    await bus.subscribe(getMatchChannel("demo"), (evt) => events.push(evt));

    const manager = new SimulationManager(stub.repo, bus, {
      ownerId: "sim-test",
    });

    const status = await manager.reset("demo");
    expect(stub.getResetCalls()).toBe(1);
    expect(status.isRunning).toBe(false);
    expect(status.lastSeq).toBe(0);
    expect(events).toEqual([
      {
        type: "match_status",
        matchId: "demo",
        status: "scheduled",
        currentInnings: 1,
        target: null,
        resultSummary: null,
      },
    ]);

    await manager.shutdown();
    await bus.close();
  });

  it("auto-resets and restarts completed demo match in ALWAYS mode when configured", async () => {
    const stub = createStubRepo({ status: "completed", mode: "ALWAYS" });
    const bus = new InMemoryEventBus();
    const manager = new SimulationManager(stub.repo, bus, {
      ownerId: "sim-test",
      autoResetDelayMs: 40,
    });

    await manager.start("demo", { mode: "ALWAYS" });
    await new Promise((r) => setTimeout(r, 120));

    expect(stub.getResetCalls()).toBe(1);
    expect(stub.ctrl.isRunning).toBe(true);

    await manager.shutdown();
    await bus.close();
  });
});
