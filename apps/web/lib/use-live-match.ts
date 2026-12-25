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

export type LiveMatchHookResult = {
  source: "mock" | "api";
  detail: MatchDetailResponse | null;
  liveBalls: BallDetail[];
  liveChatMessages: ChatMessage[];
  leaderboardVersion: number;
  connectionState: ConnectionState;
  lastSeq: number;
  lastSyncedAt: string | null;
  reconnect: () => void;
  latestAnnouncement: string;
};

const MAX_RECONNECT_DELAY_MS = 15_000;

export function useLiveMatch(
  matchId: string,
  enabled = true
): LiveMatchHookResult {
  const [source, setSource] = useState<"mock" | "api">("mock");
  const [detail, setDetail] = useState<MatchDetailResponse | null>(null);
  const [liveBalls, setLiveBalls] = useState<BallDetail[]>([]);
  const [liveChatMessages, setLiveChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboardVersion, setLeaderboardVersion] = useState(0);
  const [connectionState, setConnectionState] = useState<ConnectionState>("live");
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [latestAnnouncement, setLatestAnnouncement] = useState("");
  const [reconnectToken, setReconnectToken] = useState(0);

  const lastSeqRef = useRef(0);
  const retryAttemptRef = useRef(0);
  const mountedRef = useRef(true);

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

    const refreshSnapshot = async () => {
      try {
        const snap = await fetchMatchDetail(matchId, controller.signal);
        if (cancelled || !mountedRef.current) return;
        setDetail(snap);
        setSource("api");
        if (snap.recentBalls.length > 0) {
          setLiveBalls((prev) => mergeUniqueSortedBalls(prev, snap.recentBalls));
        }
        const highestSeq = Math.max(
          lastSeqRef.current,
          snap.match.lastSeq,
          snap.recentBalls[snap.recentBalls.length - 1]?.seq ?? 0
        );
        lastSeqRef.current = highestSeq;
        setLastSeq(highestSeq);
        setLastSyncedAt(
          snap.recentBalls[snap.recentBalls.length - 1]?.createdAt ??
            snap.match.updatedAt
        );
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
      const ws = new WebSocket(wsUrl);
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
          setLiveBalls((prev) => {
            if (prev.some((b) => b.seq === detailBall.seq)) return prev;
            return [...prev, detailBall].sort((a, b) => a.seq - b.seq);
          });
          if (frame.seq > lastSeqRef.current) {
            lastSeqRef.current = frame.seq;
            setLastSeq(frame.seq);
          }
          setLastSyncedAt(frame.createdAt);
          setLatestAnnouncement(
            `Ball ${frame.over - 1}.${frame.ballInOver}: ${frame.displayLabel}. Score ${frame.score.runs} for ${frame.score.wickets}.`
          );
          return;
        }

        if (frame.type === "commentary") {
          setLiveBalls((prev) =>
            prev.map((b) =>
              b.seq === frame.seq ? { ...b, commentary: frame.line } : b
            )
          );
          return;
        }

        if (frame.type === "chat") {
          const nextMsg: ChatMessage = {
            id: frame.message.id,
            matchId: frame.matchId,
            userId: frame.message.userId,
            displayName: frame.message.displayName,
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
          setConnectionState("offline");
          return;
        }

        setConnectionState("reconnecting");
        const attempt = retryAttemptRef.current;
        retryAttemptRef.current += 1;
        const delay = Math.min(
          1000 * 2 ** attempt,
          MAX_RECONNECT_DELAY_MS
        );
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
                setLiveBalls((prev) =>
                  mergeUniqueSortedBalls(prev, replay.balls)
                );
                const maxSeq = replay.balls[replay.balls.length - 1]!.seq;
                if (maxSeq > lastSeqRef.current) {
                  lastSeqRef.current = maxSeq;
                  setLastSeq(maxSeq);
                }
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
      setConnectionState("offline");
      socket?.close();
    };

    const handleOnline = () => {
      retryAttemptRef.current = 0;
      setConnectionState("reconnecting");
      void refreshSnapshot().then((snap) => {
        if (snap && !cancelled) {
          connectSocket(lastSeqRef.current);
        }
      });
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    void refreshSnapshot().then((snap) => {
      if (cancelled || !snap) {
        // Backend API not running/reachable — stay gracefully on Stage 2 mock dataset
        setSource("mock");
        return;
      }
      connectSocket(lastSeqRef.current);
    });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      socket?.close();
    };
  }, [matchId, enabled, reconnectToken]);

  return {
    source,
    detail,
    liveBalls,
    liveChatMessages,
    leaderboardVersion,
    connectionState,
    lastSeq,
    lastSyncedAt,
    reconnect,
    latestAnnouncement,
  };
}
