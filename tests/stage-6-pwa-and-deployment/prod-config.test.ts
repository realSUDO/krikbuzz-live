import { describe, expect, it } from "vitest";
import {
  parseAllowedOrigins,
  resolveCorsOrigin,
} from "../../apps/api/src/http/cors";
import {
  resolveApiBaseUrl,
  resolveWsBaseUrl,
} from "../../apps/web/lib/live-match-client";

describe("Stage 6 — Production URL & CORS Configuration", () => {
  describe("resolveApiBaseUrl / resolveWsBaseUrl", () => {
    it("uses explicit env URLs in local dev", () => {
      const env = {
        apiUrl: "http://localhost:3001/",
        wsUrl: "ws://localhost:3001/ws/",
        location: {
          protocol: "http:",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
      };
      expect(resolveApiBaseUrl(env)).toBe("http://localhost:3001");
      expect(resolveWsBaseUrl(env)).toBe("ws://localhost:3001/ws");
    });

    it("uses same-origin relative API and wss:// automatically behind Caddy", () => {
      const env = {
        apiUrl: "",
        wsUrl: "",
        location: {
          protocol: "https:",
          host: "krikbuzz.example.com",
          origin: "https://krikbuzz.example.com",
        },
      };
      expect(resolveApiBaseUrl(env)).toBe("");
      expect(resolveWsBaseUrl(env)).toBe("wss://krikbuzz.example.com/ws");
    });

    it("supports explicit same-origin sentinel even when env var is set", () => {
      const env = {
        apiUrl: "same-origin",
        wsUrl: "same-origin",
        location: {
          protocol: "https:",
          host: "live.example.com",
          origin: "https://live.example.com",
        },
      };
      expect(resolveApiBaseUrl(env)).toBe("");
      expect(resolveWsBaseUrl(env)).toBe("wss://live.example.com/ws");
    });

    it("falls back to localhost:3001 on local dev :3000 when unset", () => {
      const env = {
        location: {
          protocol: "http:",
          host: "localhost:3000",
          origin: "http://localhost:3000",
        },
      };
      expect(resolveApiBaseUrl(env)).toBe("http://localhost:3001");
      expect(resolveWsBaseUrl(env)).toBe("ws://localhost:3001/ws");
    });
  });

  describe("CORS origin resolution", () => {
    it("parses comma-separated origins and trims trailing slashes", () => {
      expect(
        parseAllowedOrigins("https://a.example.com/, https://b.example.com ")
      ).toEqual(["https://a.example.com", "https://b.example.com"]);
    });

    it("allows only configured origins in production", () => {
      const allowed = "https://krikbuzz.example.com,https://www.krikbuzz.example.com";
      expect(
        resolveCorsOrigin("https://krikbuzz.example.com", allowed, true)
      ).toEqual({
        allowOrigin: "https://krikbuzz.example.com",
        varyOrigin: true,
      });
      expect(
        resolveCorsOrigin("https://evil.example.com", allowed, true)
      ).toEqual({
        allowOrigin: null,
        varyOrigin: true,
      });
    });

    it("disables wildcard by default in production when CORS_ORIGIN is unset", () => {
      expect(
        resolveCorsOrigin("https://any.example.com", undefined, true)
      ).toEqual({
        allowOrigin: null,
        varyOrigin: false,
      });
      expect(
        resolveCorsOrigin("http://localhost:3000", undefined, false)
      ).toEqual({
        allowOrigin: "*",
        varyOrigin: false,
      });
    });
  });
});
