import http from "node:http";
import { describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import type { BallEvent, PublicUser, SimulationMode } from "@krikbuzz/shared";
import { InMemoryEventBus, getMatchChannel } from "../../apps/api/src/realtime/pubsub";
import {
  RealtimeHub,
  WS_AUTH_PROTOCOL,
  extractWsBearerToken,
} from "../../apps/api/src/realtime/ws-server";
import { SimulationManager } from "../../apps/api/src/simulation/simulator";
import type {
  MatchRepository,
  SimulationControlRow,
} from "../../apps/api/src/services/match-repository";

function createMinimalRepo(ctrlOverride: Partial<SimulationControlRow> = {}): MatchRepository {
  const ctrl: SimulationControlRow = {
    matchId: "demo",
    mode: "AUTO",
    isRunning: true,
    intervalMs: 2500,
    autoIdleStopMs: 60_000,
    leaseOwner: "sim-1",
    leaseExpiresAt: new Date(Date.now() + 15_000),
    startedAt: new Date(Date.now() - 120_000),
    lastViewerAt: new Date(Date.now() - 70_000),
    lastError: null,
    updatedAt: new Date(),
    ...ctrlOverride,
  };

  return {
    matchExists: async (id) => id === "demo",
    listMatches: async () => [],
    getMatchDetail: async () => null,
    getScorecard: async () => null,
    getBallsSince: async () => [],
    getSimulationControl: async () => ({ ...ctrl }),
    listAllSimulationControls: async () => [{ ...ctrl }],
    acquireLease: async () => ({ ...ctrl }),
    renewLease: async () => true,
    releaseLease: async () => {
      ctrl.isRunning = false;
      return { ...ctrl };
    },
    updateSimulationSettings: async (_id, s) => {
      if (s.mode) ctrl.mode = s.mode;
      if (s.intervalMs !== undefined) ctrl.intervalMs = s.intervalMs;
      if (s.autoIdleStopMs !== undefined) ctrl.autoIdleStopMs = s.autoIdleStopMs;
      return { ...ctrl };
    },
    recordViewerActivity: async () => {},
    commitNextDelivery: async () => null,
  };
}

describe("Admin viewer exclusion & configurable AUTO idle timeout", () => {
  it("extracts bearer token safely from header or Sec-WebSocket-Protocol", () => {
    expect(
      extractWsBearerToken({
        headers: { authorization: "Bearer hdr-token" },
      } as http.IncomingMessage)
    ).toBe("hdr-token");

    expect(
      extractWsBearerToken({
        headers: {
          "sec-websocket-protocol": `${WS_AUTH_PROTOCOL}, ws-secret-token`,
        },
      } as http.IncomingMessage)
    ).toBe("ws-secret-token");

    expect(
      extractWsBearerToken({
        headers: { "sec-websocket-protocol": "other-proto, ignored" },
      } as http.IncomingMessage)
    ).toBeNull();
  });

  it("excludes verified admin WS sessions from viewer count & AUTO hooks while still streaming balls", async () => {
    const repo = createMinimalRepo();
    const bus = new InMemoryEventBus();
    const server = http.createServer();
    const connects: number[] = [];
    const disconnects: number[] = [];

    const usersByToken: Record<string, PublicUser> = {
      "admin-tok": {
        id: "u1",
        name: "Admin",
        email: "admin@krikbuzz.test",
        role: "admin",
      },
      "fan-tok": {
        id: "u2",
        name: "Fan",
        email: "fan@krikbuzz.test",
        role: "fan",
      },
    };

    const hub = new RealtimeHub(
      server,
      repo,
      bus,
      {
        onViewerConnect: (_id, count) => connects.push(count),
        onViewerDisconnect: (_id, count) => disconnects.push(count),
      },
      25_000,
      {
        validateBearerToken: async (tok) => usersByToken[tok] ?? null,
      }
    );

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as { port: number };
    const baseWs = `ws://127.0.0.1:${addr.port}/ws?matchId=demo&since=0`;

    const adminMessages: BallEvent[] = [];
    const adminWs = new WebSocket(baseWs, [WS_AUTH_PROTOCOL, "admin-tok"]);
    await new Promise<void>((resolve, reject) => {
      adminWs.once("open", resolve);
      adminWs.once("error", reject);
    });
    adminWs.on("message", (data) => {
      adminMessages.push(JSON.parse(String(data)) as BallEvent);
    });
    await new Promise((r) => setTimeout(r, 40));

    expect(hub.getActiveViewerCount("demo")).toBe(0);
    expect(connects).toEqual([]);

    // Admin still receives live balls
    await bus.publish(getMatchChannel("demo"), {
      type: "ball",
      seq: 1,
      matchId: "demo",
      innings: 1,
      over: 1,
      ballInOver: 1,
      isLegal: true,
      batterRuns: 4,
      extraType: "none",
      extraRuns: 0,
      totalRuns: 4,
      isWicket: false,
      wicketType: null,
      displayLabel: "4",
      score: { runs: 4, wickets: 0, overs: "0.1", runRate: 24 },
      commentary: null,
      createdAt: new Date().toISOString(),
    });
    await new Promise((r) => setTimeout(r, 40));
    expect(adminMessages).toHaveLength(1);
    expect(adminMessages[0]?.seq).toBe(1);

    // Regular fan increments viewer count & fires connect/disconnect hooks
    const fanWs = new WebSocket(baseWs, [WS_AUTH_PROTOCOL, "fan-tok"]);
    await new Promise<void>((resolve, reject) => {
      fanWs.once("open", resolve);
      fanWs.once("error", reject);
    });
    await new Promise((r) => setTimeout(r, 40));
    expect(hub.getActiveViewerCount("demo")).toBe(1);
    expect(connects).toEqual([1]);

    fanWs.close();
    adminWs.close();
    await new Promise((r) => setTimeout(r, 40));
    expect(hub.getActiveViewerCount("demo")).toBe(0);
    expect(disconnects).toEqual([0]);

    await hub.close();
    await bus.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("uses persisted per-match autoIdleStopMs threshold in checkAutoIdleStops", async () => {
    const now = Date.now();
    const repo = createMinimalRepo({
      mode: "AUTO" as SimulationMode,
      isRunning: true,
      autoIdleStopMs: 60_000, // 1 min
      lastViewerAt: new Date(now - 70_000), // idle 70s
    });
    const bus = new InMemoryEventBus();
    const manager = new SimulationManager(repo, bus, {
      ownerId: "sim-1",
      autoIdleStopMs: 1_200_000, // fallback 20 min must NOT override DB 1 min!
    });

    // Inject active loop entry cleanly via start()
    await manager.start("demo", { mode: "AUTO" });
    const stopped = await manager.checkAutoIdleStops(now);
    expect(stopped).toEqual(["demo"]);

    await manager.shutdown();
    await bus.close();
  });
});
