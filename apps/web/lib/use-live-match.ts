"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage, MatchDetailResponse, RealtimeEvent } from "@krikbuzz/shared";
import type {
  BallDetail,
  ConnectionState,
} from "@/components/match-centre/types";
import {
  buildMatchWsUrl,
  fetchBallsSince,
  fetchMatchDetail,
  mapBallEventToDetail,
  mergeUniqueSortedBalls,
} from "@/lib/live-match-client";
import {
  buildCachedMatchSnapshot,
  clearCachedMatchSnapshot,
  readCachedMatchSnapshot,
  writeCachedMatchSnapshot,
} from "@/lib/offline-match-cache";

export type LiveMatchHookResult = {
  source: "loading" | "api" | "cache" | "error";
  detail: MatchDetailResponse | null;
  liveBalls: BallDetail[];
  liveChatMessages: ChatMessage[];
  leaderboardVersion: number;
  connectionState: ConnectionState;
  lastSeq: number;
  lastSyncedAt: string | null;
  loadError: string | null;
  reconnect: () => void;
  latestAnnouncement: string;
};

const MAX_RECONNECT_DELAY_MS = 15_000;
const CACHE_WRITE_THROTTLE_MS = 1_500;
const AUTH_TOKEN_KEY = "krikbuzz_auth_token";
const WS_AUTH_PROTOCOL = "krikbuzz-auth";

function readStoredAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function useLiveMatch(
  matchId: string,
  enabled = true,
  authToken?: string | null,
  isAdminSession = false
): LiveMatchHookResult {
  const [source, setSource] = useState<"loading" | "api" | "cache" | "error">("loading");
  const [detail, setDetail] = useState<MatchDetailResponse | null>(null);
  const [liveBalls, setLiveBalls] = useState<BallDetail[]>([]);
  const [liveChatMessages, setLiveChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);
  const [connectionState, setConnectionState] = useState<ConnectionState>("live");
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [latestAnnouncement, setLatestAnnouncement] = useState("");
  const [reconnectToken, setReconnectToken] = useState(0);

  const lastSeqRef = useRef(0);
  const authTokenRef = useRef<string | null>(authToken ?? null);
  const detailRef = useRef<MatchDetailResponse | null>(null);
  const liveBallsRef = useRef<BallDetail[]>([]);
  const retryAttemptRef = useRef(0);
  const mountedRef = useRef(true);
  const cacheDirtyRef = useRef(false);
  const cacheTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    authTokenRef.current = authToken ?? null;
  }, [authToken]);

  const reconnect = useCallback(() => {
    retryAttemptRef.current = 0;
    setConnectionState("reconnecting");
    setReconnectToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    mountedRef.current = true;

    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    const controller = new AbortController();

    const flushCache = (savedAt?: string) => {
      if (cacheTimerRef.current) {
        clearTimeout(cacheTimerRef.current);
        cacheTimerRef.current = null;
      }
      const currentDetail = detailRef.current;
      if (!currentDetail) return;
      cacheDirtyRef.current = false;
      writeCachedMatchSnapshot(
        buildCachedMatchSnapshot({
          matchId,
          detail: currentDetail,
          balls: liveBallsRef.current,
          lastSeq: lastSeqRef.current,
          savedAt,
        })
      );
    };

    const scheduleCacheFlush = () => {
      cacheDirtyRef.current = true;
      if (cacheTimerRef.current) return;
      cacheTimerRef.current = setTimeout(() => {
        cacheTimerRef.current = null;
        if (cacheDirtyRef.current) {
          flushCache();
        }
      }, CACHE_WRITE_THROTTLE_MS);
    };

    const hydrateFromCache = (targetState: ConnectionState): boolean => {
      const cached = readCachedMatchSnapshot(matchId);
      if (!cached || cancelled || !mountedRef.current) return false;
      detailRef.current = cached.detail;
      liveBallsRef.current = cached.balls;
      lastSeqRef.current = cached.lastSeq;
      setDetail(cached.detail);
      setLiveBalls(cached.balls);
      setLastSeq(cached.lastSeq);
      setLastSyncedAt(cached.savedAt);
      setLoadError(null);
      setSource("cache");
      setConnectionState(targetState);
      return true;
    };

    const refreshSnapshot = async () => {
      try {
        const snap = await fetchMatchDetail(matchId, controller.signal);
        if (cancelled || !mountedRef.current) return null;
        const wasReset = snap.match.lastSeq < lastSeqRef.current;
        detailRef.current = snap;
        setDetail(snap);
        setLoadError(null);
        setSource("api");

        const mergedBalls = wasReset
          ? mergeUniqueSortedBalls([], snap.recentBalls)
          : snap.recentBalls.length > 0
            ? mergeUniqueSortedBalls(liveBallsRef.current, snap.recentBalls)
            : liveBallsRef.current;
        liveBallsRef.current = mergedBalls;
        if (wasReset || snap.recentBalls.length > 0) {
          setLiveBalls(mergedBalls);
        }

        const highestSeq = wasReset
          ? Math.max(
              snap.match.lastSeq,
              snap.recentBalls[snap.recentBalls.length - 1]?.seq ?? 0
            )
          : Math.max(
              lastSeqRef.current,
              snap.match.lastSeq,
              snap.recentBalls[snap.recentBalls.length - 1]?.seq ?? 0
            );
        lastSeqRef.current = highestSeq;
        setLastSeq(highestSeq);

        const syncedAt =
          snap.recentBalls[snap.recentBalls.length - 1]?.createdAt ??
          snap.match.updatedAt;
        setLastSyncedAt(syncedAt);

        if (wasReset) {
          setLiveChatMessages([]);
          clearCachedMatchSnapshot(matchId);
        }
        flushCache(syncedAt);
        return snap;
      } catch {
        return null;
      }
    };

    const connectSocket = (sinceSeq: number) => {
      if (cancelled || typeof WebSocket === "undefined") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setConnectionState("offline");
        return;
      }

      const wsUrl = buildMatchWsUrl(matchId, sinceSeq);
      const token = authTokenRef.current ?? readStoredAuthToken();
      const ws = token
        ? new WebSocket(wsUrl, [WS_AUTH_PROTOCOL, token])
        : new WebSocket(wsUrl);
      socket = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        retryAttemptRef.current = 0;
        setConnectionState("live");
      };

      ws.onmessage = (evt) => {
        if (cancelled) return;
        let frame: RealtimeEvent;
        try {
          frame = JSON.parse(String(evt.data)) as RealtimeEvent;
        } catch {
          return;
        }

        if (frame.type === "ball") {
          const detailBall = mapBallEventToDetail(frame);
          const nextBalls = liveBallsRef.current.some(
            (b) => b.seq === detailBall.seq
          )
            ? liveBallsRef.current
            : [...liveBallsRef.current, detailBall].sort((a, b) => a.seq - b.seq);
          liveBallsRef.current = nextBalls;
          setLiveBalls(nextBalls);

          if (frame.seq > lastSeqRef.current) {
            lastSeqRef.current = frame.seq;
            setLastSeq(frame.seq);
          }
          setLastSyncedAt(frame.createdAt);
          setLatestAnnouncement(
            `Ball ${frame.over - 1}.${frame.ballInOver}: ${frame.displayLabel}. Score ${frame.score.runs} for ${frame.score.wickets}.`
          );
          scheduleCacheFlush();
          return;
        }

        if (frame.type === "commentary") {
          const nextBalls = liveBallsRef.current.map((b) =>
            b.seq === frame.seq ? { ...b, commentary: frame.line } : b
          );
          liveBallsRef.current = nextBalls;
          setLiveBalls(nextBalls);
          scheduleCacheFlush();
          return;
        }

        if (frame.type === "chat") {
          const nextMsg: ChatMessage = {
            id: frame.message.id,
            matchId: frame.matchId,
            userId: frame.message.userId,
            displayName: frame.message.displayName,
            image: frame.message.image ?? null,
            text: frame.message.text,
            createdAt: frame.message.createdAt,
          };
          setLiveChatMessages((prev) =>
            prev.some((m) => m.id === nextMsg.id) ? prev : [...prev, nextMsg]
          );
          return;
        }

        if (
          frame.type === "leaderboard_updated" ||
          frame.type === "match_status"
        ) {
          if (frame.type === "leaderboard_updated") {
            setLeaderboardVersion((v) => v + 1);
          }
          void refreshSnapshot();
        }
      };

      ws.onerror = () => {
        if (cancelled) return;
        setConnectionState(
          typeof navigator !== "undefined" && navigator.onLine === false
            ? "offline"
            : "reconnecting"
        );
      };

      ws.onclose = () => {
        if (cancelled) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          flushCache();
          setConnectionState("offline");
          return;
        }

        setConnectionState("reconnecting");
        const attempt = retryAttemptRef.current;
        retryAttemptRef.current += 1;
        const delay = Math.min(1000 * 2 ** attempt, MAX_RECONNECT_DELAY_MS);
        retryTimer = setTimeout(() => {
          void (async () => {
            // REST catch-up as defense in depth before opening replayed WS
            try {
              const replay = await fetchBallsSince(
                matchId,
                lastSeqRef.current,
                controller.signal
              );
              if (!cancelled && replay.balls.length > 0) {
                const merged = mergeUniqueSortedBalls(
                  liveBallsRef.current,
                  replay.balls
                );
                liveBallsRef.current = merged;
                setLiveBalls(merged);
                const maxSeq = replay.balls[replay.balls.length - 1]!.seq;
                if (maxSeq > lastSeqRef.current) {
                  lastSeqRef.current = maxSeq;
                  setLastSeq(maxSeq);
                }
                flushCache();
              }
            } catch {
              // Rely on WS reconnect replay if REST catch-up is unavailable
            }
            connectSocket(lastSeqRef.current);
          })();
        }, delay);
      };
    };

    const handleOffline = () => {
      flushCache();
      setConnectionState("offline");
      socket?.close();
    };

    const handleOnline = () => {
      retryAttemptRef.current = 0;
      setConnectionState("reconnecting");
      void refreshSnapshot().then((snap) => {
        if (cancelled) return;
        if (snap) {
          connectSocket(lastSeqRef.current);
          return;
        }
        // Still unreachable — keep cached snapshot visible and keep trying WS
        if (detailRef.current) {
          connectSocket(lastSeqRef.current);
        }
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden" && cacheDirtyRef.current) {
        flushCache();
      }
    };

    const handlePageHide = () => {
      if (cacheDirtyRef.current) {
        flushCache();
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    const isInitiallyOffline =
      typeof navigator !== "undefined" && navigator.onLine === false;

    if (isInitiallyOffline) {
      if (!hydrateFromCache("offline")) {
        setConnectionState("offline");
        setLoadError("You are offline and no match snapshot is cached on this device yet.");
        setSource("error");
      }
    } else {
      void refreshSnapshot().then((snap) => {
        if (cancelled) return;
        if (snap) {
          connectSocket(lastSeqRef.current);
          return;
        }
        // If API is unreachable, prefer real cached snapshot; never fall back to fake mock data.
        const offlineNow =
          typeof navigator !== "undefined" && navigator.onLine === false;
        const hydrated = hydrateFromCache(offlineNow ? "offline" : "reconnecting");
        if (!hydrated) {
          setConnectionState(offlineNow ? "offline" : "stale");
          setLoadError("Unable to reach the live match server right now.");
          setSource("error");
        }
      });
    }

    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (cacheDirtyRef.current) {
        flushCache();
      }
      if (cacheTimerRef.current) {
        clearTimeout(cacheTimerRef.current);
        cacheTimerRef.current = null;
      }
      controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      socket?.close();
    };
  }, [matchId, enabled, reconnectToken, isAdminSession]);

  return {
    source,
    detail,
    liveBalls,
    liveChatMessages: liveChatMessages.filter((m) => m.matchId === matchId),
    leaderboardVersion,
    connectionState,
    lastSeq,
    lastSyncedAt,
    loadError,
    reconnect,
    latestAnnouncement,
  };
}
