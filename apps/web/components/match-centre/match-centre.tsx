"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ChatMessage,
  LeaderboardEntry,
  MatchSummary,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from "@krikbuzz/shared";
import { Card, CardHeader } from "@/components/ui/card";
import { SegmentedTabs } from "@/components/ui/tabs";
import { TeamFlag } from "@/components/ui/team-flag";
import { getMatchThumbnailSrc } from "@/lib/match-media";
import {
  MobileScoreStrip,
  MobileTabBar,
  TopNav,
} from "@/components/match-centre/app-shell";
import { AskMatchPanel, type AskThreadError } from "@/components/match-centre/ask-match-panel";
import { AuthModal } from "@/components/match-centre/auth-modal";
import { BallTimeline } from "@/components/match-centre/ball-timeline";
import { ConnectionBanner } from "@/components/match-centre/connection-status";
import { FanChat } from "@/components/match-centre/fan-chat";
import { LeaderboardTable } from "@/components/match-centre/leaderboard-table";
import {
  MatchFeed,
  MatchTickerStrip,
} from "@/components/match-centre/match-feed";
import { MatchHeader } from "@/components/match-centre/match-header";
import { PlayerStats } from "@/components/match-centre/player-stats";
import { PredictionPanel } from "@/components/match-centre/prediction-panel";
import { RecentOvers } from "@/components/match-centre/recent-overs";
import { Scoreboard } from "@/components/match-centre/scoreboard";
import {
  ListSkeleton,
  ScoreboardSkeleton,
  SectionError,
} from "@/components/match-centre/state-views";
import type {
  BallDetail,
  BallFilter,
  DesktopNavTab,
  MobileNavTab,
  MockAskItem,
  PredictionStatus,
  PredictionWindow,
  RailTab,
  RecentOverSummary,
  ViewState,
} from "@/components/match-centre/types";
import {
  askMatch,
  fetchChatHistory,
  fetchCurrentUser,
  fetchLeaderboard,
  fetchMatchList,
  fetchMyPredictions,
  logoutUser,
  mapMatchesToFeedCards,
  mapInningsSnapshotToSummary,
  mapMatchDetailToMeta,
  postChatMessage,
  submitPredictionApi,
} from "@/lib/live-match-client";
import {
  computeOpenPredictionOver,
  getActiveInProgressPrediction,
  getLatestSettlement,
  getPredictionTimingInfo,
  getUserPredictionStanding,
  parseLegalBallsFromOvers,
} from "@/lib/prediction-helpers";
import { useLiveMatch } from "@/lib/use-live-match";
import { playSound } from "@/lib/sound";
import { cn } from "@/lib/utils";

const AUTH_TOKEN_KEY = "krikbuzz_auth_token";
const ASK_HISTORY_STORAGE_KEY = "krikbuzz_ask_history_v1";
const MAX_ASK_HISTORY_PER_MATCH = 20;
const DEFAULT_MATCH_ID = "demo";

function readStoredAskHistory(): Record<string, MockAskItem[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(ASK_HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, MockAskItem[]>;
  } catch {
    return {};
  }
}

const QUICK_ASK_PROMPTS = [
  "Who is the top scorer?",
  "What is the current score?",
  "Who has taken the most wickets?",
  "What is the run rate?",
];

function computeRecentOversFromBalls(balls: BallDetail[]): RecentOverSummary[] {
  const map = new Map<string, RecentOverSummary>();

  for (const ball of balls) {
    const key = `${ball.innings}:${ball.over}`;
    let summary = map.get(key);
    if (!summary) {
      summary = {
        innings: ball.innings,
        over: ball.over,
        bowler: ball.bowler,
        totalRuns: 0,
        wickets: 0,
        balls: [],
      };
      map.set(key, summary);
    }

    summary.totalRuns += ball.totalRuns;
    if (ball.isWicket) summary.wickets += 1;
    summary.balls.push({
      seq: ball.seq,
      label: ball.displayLabel,
      isLegal: ball.isLegal,
      isWicket: ball.isWicket,
      batterRuns: ball.batterRuns,
      extraType: ball.extraType,
    });
  }

  const list = [...map.values()].sort((a, b) =>
    a.innings !== b.innings ? a.innings - b.innings : a.over - b.over
  );
  return list.slice(-6).map((over, idx, arr) => ({
    ...over,
    isCurrent: idx === arr.length - 1,
  }));
}

export function MatchCentre() {
  const [activeMatchId, setActiveMatchId] = useState(DEFAULT_MATCH_ID);
  const [desktopTab, setDesktopTab] = useState<DesktopNavTab>("match");
  const [mobileTab, setMobileTab] = useState<MobileNavTab>("feed");
  // Default mobile directly to the live match centre (UQ-65-02 / P1-03)
  const [mobileShowLiveDetail, setMobileShowLiveDetail] = useState(true);
  const [mobileScorecardExpanded, setMobileScorecardExpanded] = useState(false);

  const [desktopMainView, setDesktopMainView] = useState<"commentary" | "scorecard">("commentary");
  const [railTab, setRailTab] = useState<RailTab>("chat");

  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const [ballFilter, setBallFilter] = useState<BallFilter>("all");

  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [matchList, setMatchList] = useState<MatchSummary[]>([]);
  const [matchListLoading, setMatchListLoading] = useState(false);
  const [matchListError, setMatchListError] = useState(false);

  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [selectedPredictionBucket, setSelectedPredictionBucket] =
    useState<PredictionBucket>("6-10");
  const [predictionSubmitting, setPredictionSubmitting] = useState(false);
  const [predictionErrorState, setPredictionErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [liveLeaderboard, setLiveLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [askHistoryByMatch, setAskHistoryByMatch] = useState<
    Record<string, MockAskItem[]>
  >({});
  const askHistoryHydratedRef = useRef(false);
  const mobileTabScrollRef = useRef<Partial<Record<MobileNavTab, number>>>({});
  const lastSoundSeqRef = useRef<{ matchId: string; seq: number } | null>(null);
  const lastSettledKeyRef = useRef<string | null>(null);
  const [askPendingByMatch, setAskPendingByMatch] = useState<
    Record<string, string | null>
  >({});
  const [askErrorByMatch, setAskErrorByMatch] = useState<
    Record<string, AskThreadError | null>
  >({});
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [logoTriggerKey, setLogoTriggerKey] = useState(1);
  const [composerFocused, setComposerFocused] = useState(false);
  const [viewportKbOpen, setViewportKbOpen] = useState(false);
  const [mobileViewportHeight, setMobileViewportHeight] = useState<number | null>(null);
  const baseViewportHeightRef = useRef<number>(0);
  const wasKbRef = useRef(false);

  // Track visualViewport height & soft keyboard state for iOS + Android PWA Chat/Ask pinning
  // (Handles both Android interactiveWidget=resizes-content where window.innerHeight shrinks
  //  and iOS Safari where only visualViewport.height shrinks.)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const vv = window.visualViewport;
    if (!vv) return;

    baseViewportHeightRef.current = Math.max(window.innerHeight, vv.height);

    const update = () => {
      const isMobile = !window.matchMedia("(min-width: 1024px)").matches;
      if (!isMobile) {
        wasKbRef.current = false;
        setViewportKbOpen(false);
        setMobileViewportHeight(null);
        return;
      }
      if (vv.height > baseViewportHeightRef.current) {
        baseViewportHeightRef.current = vv.height;
      }
      const shrinkFromBase = baseViewportHeightRef.current - vv.height;
      const shrinkFromInner = window.innerHeight - vv.height;
      const isKb = shrinkFromBase > 140 || shrinkFromInner > 120;

      // When the soft keyboard closes (e.g. Android back/hide button leaves <input> focused),
      // clear composerFocused so MobileTabBar immediately reappears.
      if (wasKbRef.current && !isKb) {
        setComposerFocused(false);
      }
      wasKbRef.current = isKb;
      setViewportKbOpen(isKb);
      setMobileViewportHeight(isKb ? Math.round(vv.height) : null);
    };

    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  const keyboardOpen = viewportKbOpen || composerFocused;

  const liveMatch = useLiveMatch(
    activeMatchId,
    true,
    authToken,
    currentUser?.role === "admin"
  );
  const hasDetail = liveMatch.detail !== null;
  const isApiLive = liveMatch.source === "api" && hasDetail;
  const connectionState = liveMatch.connectionState;
  const displayedBalls = liveMatch.liveBalls;

  const viewState: ViewState =
    liveMatch.source === "loading"
      ? "loading"
      : liveMatch.source === "error"
        ? "error"
        : "ready";

  // Hydrate Ask AI session history after mount so SSR and first client render always match
  useEffect(() => {
    const stored = readStoredAskHistory();
    if (Object.keys(stored).length > 0) {
      queueMicrotask(() => {
        setAskHistoryByMatch(stored);
      });
    }
    askHistoryHydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!askHistoryHydratedRef.current || typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        ASK_HISTORY_STORAGE_KEY,
        JSON.stringify(askHistoryByMatch)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [askHistoryByMatch]);

  // Restore saved bearer session on reload when API is live (never wipe token while offline)
  useEffect(() => {
    if (!isApiLive || connectionState === "offline" || typeof window === "undefined") {
      return;
    }
    const saved = window.localStorage.getItem(AUTH_TOKEN_KEY);
    if (!saved) return;
    void fetchCurrentUser(saved).then((res) => {
      if (res.ok) {
        setAuthToken(saved);
        setCurrentUser(res.data.user);
      } else if (res.status === 401) {
        window.localStorage.removeItem(AUTH_TOKEN_KEY);
      }
    });
  }, [isApiLive, connectionState]);

  // Fetch real match list from GET /api/matches
  useEffect(() => {
    if (connectionState === "offline") return;
    const controller = new AbortController();
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setMatchListLoading(true);
        setMatchListError(false);
      }
    });

    fetchMatchList(controller.signal)
      .then((res) => {
        if (!cancelled) {
          setMatchList(res.matches);
          setMatchListLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMatchListError(true);
          setMatchListLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeMatchId, connectionState, liveMatch.detail?.match.status]);

  // Fetch initial chat history & leaderboard when API is live & reachable,
  // and refresh cleanly when a match resets/rotates (status changes) or an over settles.
  useEffect(() => {
    if (!isApiLive || connectionState === "offline") return;
    void fetchLeaderboard(activeMatchId).then((res) => {
      if (res.ok) setLiveLeaderboard(res.data);
    });
    void fetchChatHistory(activeMatchId, 50).then((res) => {
      if (res.ok) setChatMessages(res.data.messages);
    });
  }, [
    activeMatchId,
    isApiLive,
    connectionState,
    liveMatch.leaderboardVersion,
    liveMatch.detail?.match.status,
  ]);

  // Derive merged chat stream cleanly, strictly scoped to activeMatchId
  const effectiveChatMessages = useMemo(() => {
    const base = chatMessages.filter((m) => m.matchId === activeMatchId);
    if (!isApiLive || liveMatch.liveChatMessages.length === 0) {
      return base;
    }
    const seen = new Set(base.map((m) => m.id));
    const added = liveMatch.liveChatMessages.filter(
      (m) => m.matchId === activeMatchId && !seen.has(m.id)
    );
    return added.length > 0 ? [...base, ...added] : base;
  }, [activeMatchId, isApiLive, chatMessages, liveMatch.liveChatMessages]);

  // Load authenticated user's predictions when signed in or after an over settles
  useEffect(() => {
    if (!isApiLive || !authToken) return;
    void fetchMyPredictions(activeMatchId, authToken).then((res) => {
      if (res.ok) setMyPredictions(res.data.predictions);
    });
  }, [activeMatchId, isApiLive, authToken, liveMatch.leaderboardVersion]);

  const activeInningsNumber = liveMatch.detail?.match.currentInnings ?? 1;

  const latestBallForCurrentInnings = [...displayedBalls]
    .reverse()
    .find((b) => b.innings === activeInningsNumber);

  const activeScore =
    latestBallForCurrentInnings?.score ??
    liveMatch.detail?.currentInnings?.score;

  const hasAnyDeliveryInCurrentInnings = useMemo(() => {
    if (!liveMatch.detail) return false;
    if (displayedBalls.some((b) => b.innings === activeInningsNumber)) {
      return true;
    }
    const serverInn = liveMatch.detail.currentInnings;
    return Boolean(serverInn && serverInn.legalBalls > 0);
  }, [liveMatch.detail, displayedBalls, activeInningsNumber]);

  const latestSettlement = useMemo(
    () => getLatestSettlement(myPredictions),
    [myPredictions]
  );

  // Trigger subtle audio cues strictly for fresh live balls (never initial load / replay bursts)
  useEffect(() => {
    if (!isApiLive || displayedBalls.length === 0) return;
    const latest = displayedBalls[displayedBalls.length - 1]!;
    const prev = lastSoundSeqRef.current;

    if (!prev || prev.matchId !== activeMatchId) {
      lastSoundSeqRef.current = { matchId: activeMatchId, seq: latest.seq };
      return;
    }

    if (latest.seq <= prev.seq) return;
    const isBurst = latest.seq - prev.seq > 2;
    lastSoundSeqRef.current = { matchId: activeMatchId, seq: latest.seq };
    if (isBurst) return;

    if (latest.isWicket) {
      playSound("wicket");
    } else if (latest.batterRuns === 6) {
      playSound("six");
    } else if (latest.batterRuns === 4) {
      playSound("four");
    } else if (latest.isLegal && latest.ballInOver === 6) {
      playSound("over_complete");
    }
  }, [activeMatchId, displayedBalls, isApiLive]);

  // Subtle reward chime when a prediction settles positively (never buzz on 0 miss)
  useEffect(() => {
    if (!latestSettlement) return;
    const key = `${activeMatchId}:${latestSettlement.innings}:${latestSettlement.over}`;
    if (lastSettledKeyRef.current === null) {
      lastSettledKeyRef.current = key;
      return;
    }
    if (lastSettledKeyRef.current === key) return;
    lastSettledKeyRef.current = key;

    if (latestSettlement.pointsAwarded === 10) {
      playSound("prediction_exact");
    } else if (latestSettlement.pointsAwarded === 3) {
      playSound("prediction_adjacent");
    }
  }, [activeMatchId, latestSettlement]);

  const effectivePredictionWindow: PredictionWindow | null = useMemo(() => {
    const detail = liveMatch.detail;
    if (!detail) return null;
    if (
      detail.match.status === "completed" ||
      detail.match.status === "innings_break"
    ) {
      return null;
    }

    const legalBalls = activeScore
      ? parseLegalBallsFromOvers(activeScore.overs)
      : detail.currentInnings?.legalBalls ?? 0;

    const liveNextOver = computeOpenPredictionOver({
      legalBalls,
      hasAnyInningsDelivery: hasAnyDeliveryInCurrentInnings,
      maxOvers: detail.match.maxOvers,
    });
    if (liveNextOver === null) return null;

    const serverWin = detail.openPredictionWindow;
    const isOpen =
      serverWin &&
      serverWin.innings === activeInningsNumber &&
      serverWin.over === liveNextOver
        ? serverWin.isOpen
        : !displayedBalls.some(
            (b) => b.innings === activeInningsNumber && b.over === liveNextOver
          );

    return {
      innings: activeInningsNumber,
      over: liveNextOver,
      status: (isOpen ? "open" : "locked") as PredictionStatus,
      previousSettlement: latestSettlement,
    };
  }, [
    liveMatch.detail,
    activeScore,
    activeInningsNumber,
    hasAnyDeliveryInCurrentInnings,
    displayedBalls,
    latestSettlement,
  ]);

  const predictionTiming = useMemo(() => {
    if (!effectivePredictionWindow || !liveMatch.detail) return null;
    return getPredictionTimingInfo({
      targetInnings: effectivePredictionWindow.innings,
      targetOver: effectivePredictionWindow.over,
      currentInnings: activeInningsNumber,
      currentOversDisplay: activeScore?.overs ?? "0.0",
      hasAnyInningsDelivery: hasAnyDeliveryInCurrentInnings,
      matchStatus: liveMatch.detail.match.status,
      isOpen: effectivePredictionWindow.status === "open",
    });
  }, [
    effectivePredictionWindow,
    liveMatch.detail,
    activeInningsNumber,
    activeScore,
    hasAnyDeliveryInCurrentInnings,
  ]);

  const activePredictionPick = useMemo(
    () =>
      getActiveInProgressPrediction(
        myPredictions,
        displayedBalls,
        activeInningsNumber,
        effectivePredictionWindow?.over ?? null
      ),
    [
      myPredictions,
      displayedBalls,
      activeInningsNumber,
      effectivePredictionWindow,
    ]
  );

  const userPredictionStanding = useMemo(
    () => getUserPredictionStanding(currentUser, liveLeaderboard, myPredictions),
    [currentUser, liveLeaderboard, myPredictions]
  );

  const effectivePredictionWindowKey = effectivePredictionWindow
    ? `${effectivePredictionWindow.innings}:${effectivePredictionWindow.over}`
    : null;
  const predictionError =
    predictionErrorState &&
    effectivePredictionWindowKey &&
    predictionErrorState.key === effectivePredictionWindowKey
      ? predictionErrorState.message
      : null;

  const effectiveSubmittedBucket = useMemo(() => {
    if (!effectivePredictionWindow) return null;
    const matchPred = myPredictions.find(
      (p) =>
        p.innings === effectivePredictionWindow.innings &&
        p.over === effectivePredictionWindow.over
    );
    return matchPred?.bucket ?? null;
  }, [myPredictions, effectivePredictionWindow]);

  const liveMatchMeta = useMemo(() => {
    if (!liveMatch.detail) return null;
    return {
      ...mapMatchDetailToMeta(liveMatch.detail),
      lastSeq: liveMatch.lastSeq,
      lastSyncedAt: liveMatch.lastSyncedAt ?? liveMatch.detail.match.updatedAt,
    };
  }, [liveMatch.detail, liveMatch.lastSeq, liveMatch.lastSyncedAt]);

  const liveInningsList = useMemo(() => {
    if (!liveMatch.detail) return [];
    return liveMatch.detail.innings.map((inn) => {
      const mapped = mapInningsSnapshotToSummary(inn);
      if (
        activeScore &&
        inn.number === liveMatch.detail!.match.currentInnings
      ) {
        return { ...mapped, score: activeScore };
      }
      return mapped;
    });
  }, [liveMatch.detail, activeScore]);

  const currentInningsSummary =
    liveInningsList.find((i) => i.innings === activeInningsNumber) ??
    liveInningsList[0] ??
    null;
  const effectiveSelectedInnings = selectedInnings ?? activeInningsNumber;
  const selectedInningsSummary =
    liveInningsList.find((i) => i.innings === effectiveSelectedInnings) ??
    currentInningsSummary;

  const matchCards = useMemo(
    () => mapMatchesToFeedCards(matchList),
    [matchList]
  );

  const recentOvers = useMemo(
    () => computeRecentOversFromBalls(displayedBalls),
    [displayedBalls]
  );

  const feedViewState: ViewState = matchListLoading && matchCards.length === 0
    ? "loading"
    : matchListError && matchCards.length === 0
      ? "error"
      : matchCards.length === 0
        ? "empty"
        : "ready";

  const liveMatchOptions = useMemo(
    () =>
      matchList
        .filter((m) => m.status === "live")
        .map((m) => ({
          id: m.id,
          label: `${m.teamA.code} vs ${m.teamB.code}`,
        })),
    [matchList]
  );

  const activeMatchShortLabel = liveMatchMeta
    ? `${liveMatchMeta.teamA.code} vs ${liveMatchMeta.teamB.code}`
    : undefined;

  function handleSelectMatch(matchId: string) {
    const label =
      matchList.find((m) => m.id === matchId)?.title ?? matchId;
    setActiveMatchId(matchId);
    setSelectedInnings(null);
    setPredictionErrorState(null);
    setMyPredictions([]);
    setChatMessages([]);
    setChatError(null);
    setMobileScorecardExpanded(false);
    setDesktopTab("match");
    setMobileTab("feed");
    setMobileShowLiveDetail(true);
    setLogoTriggerKey((k) => k + 1);
    setLiveAnnouncement(`Opened match centre for ${label}.`);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  // In-place live match switcher used inside Chat / Ask AI when >1 match is live
  function handleSwitchLiveMatchInPlace(matchId: string) {
    if (matchId === activeMatchId) return;
    const label =
      matchList.find((m) => m.id === matchId)?.title ?? matchId;
    setActiveMatchId(matchId);
    setSelectedInnings(null);
    setPredictionErrorState(null);
    setMyPredictions([]);
    setChatMessages([]);
    setChatError(null);
    setMobileScorecardExpanded(false);
    setLiveAnnouncement(`Switched chat to ${label}.`);
  }

  function handleMobileTabChange(next: MobileNavTab) {
    if (next === mobileTab) return;
    if (typeof window !== "undefined") {
      mobileTabScrollRef.current[mobileTab] = window.scrollY;
    }
    setMobileTab(next);
    setMobileShowLiveDetail(next === "feed");
    setMobileScorecardExpanded(false);
    setComposerFocused(false);
    if (next === "feed") {
      setLogoTriggerKey((k) => k + 1);
    }
    if (typeof window !== "undefined") {
      const targetY = mobileTabScrollRef.current[next] ?? 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: "auto" });
      });
    }
  }

  async function handleSendChat(
    text: string
  ): Promise<
    | { ok: true; message?: ChatMessage }
    | { ok: false; error: string; status?: number; retryAfterSeconds?: number }
  > {
    if (!currentUser || !isApiLive || !authToken) {
      return { ok: false, error: "Sign in to send messages." };
    }
    setChatError(null);

    const res = await postChatMessage(activeMatchId, authToken, text);
    if (!res.ok) {
      setChatError(res.error);
      return {
        ok: false,
        error: res.error,
        status: res.status,
        retryAfterSeconds: res.retryAfterSeconds,
      };
    }
    setChatMessages((prev) =>
      prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]
    );
    return { ok: true, message: res.data };
  }

  function handleSelectPredictionBucket(bucket: PredictionBucket) {
    setSelectedPredictionBucket(bucket);
    setPredictionErrorState(null);
  }

  async function handlePredictionSubmit(bucket: PredictionBucket) {
    if (!isApiLive || !authToken || !effectivePredictionWindow) return;
    const windowKey = `${effectivePredictionWindow.innings}:${effectivePredictionWindow.over}`;
    setPredictionErrorState(null);
    setPredictionSubmitting(true);

    try {
      const res = await submitPredictionApi(activeMatchId, authToken, {
        innings: effectivePredictionWindow.innings,
        over: effectivePredictionWindow.over,
        bucket,
      });
      if (!res.ok) {
        setPredictionErrorState({ key: windowKey, message: res.error });
        setLiveAnnouncement(res.error);
        return;
      }
      setMyPredictions((prev) =>
        prev.some((p) => p.id === res.data.id) ? prev : [...prev, res.data]
      );
      playSound("prediction_lock");
      setLiveAnnouncement(
        `Prediction ${bucket} locked for over ${effectivePredictionWindow.over}.`
      );
    } finally {
      setPredictionSubmitting(false);
    }
  }

  async function handleAskSubmit(rawQuestion: string) {
    const targetMatchId = activeMatchId;
    const trimmed = rawQuestion.trim();
    if (!trimmed || connectionState === "offline" || !currentUser) return;

    setAskErrorByMatch((prev) => ({ ...prev, [targetMatchId]: null }));
    setAskPendingByMatch((prev) => ({ ...prev, [targetMatchId]: trimmed }));

    if (!isApiLive || !authToken) {
      setAskPendingByMatch((prev) => ({ ...prev, [targetMatchId]: null }));
      setAskErrorByMatch((prev) => ({
        ...prev,
        [targetMatchId]: {
          question: trimmed,
          message: !isApiLive
            ? "Live server unreachable."
            : "Sign in to ask questions.",
        },
      }));
      return;
    }

    const startedAt = performance.now();
    const res = await askMatch(targetMatchId, authToken, trimmed);
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

    if (!res.ok) {
      setAskPendingByMatch((prev) => ({ ...prev, [targetMatchId]: null }));
      setAskErrorByMatch((prev) => ({
        ...prev,
        [targetMatchId]: { question: trimmed, message: res.error },
      }));
      return;
    }

    const item: MockAskItem = {
      id: `ask-${Date.now()}`,
      question: trimmed,
      answer: res.data.answer,
      groundedSeq: res.data.groundedSeq ?? liveMatch.lastSeq,
      refused: Boolean(res.data.refused),
      factsUsed: res.data.factsUsed ?? [],
      latencyMs,
    };
    setAskHistoryByMatch((prev) => ({
      ...prev,
      [targetMatchId]: [...(prev[targetMatchId] ?? []), item].slice(
        -MAX_ASK_HISTORY_PER_MATCH
      ),
    }));
    setAskPendingByMatch((prev) => ({ ...prev, [targetMatchId]: null }));
    playSound("ask_reply");
  }

  function handleClearAskHistory() {
    setAskHistoryByMatch((prev) => ({ ...prev, [activeMatchId]: [] }));
    setAskErrorByMatch((prev) => ({ ...prev, [activeMatchId]: null }));
  }

  function handleSignOut() {
    if (authToken) {
      void logoutUser(authToken);
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
      window.sessionStorage.removeItem(ASK_HISTORY_STORAGE_KEY);
    }
    setAuthToken(null);
    setCurrentUser(null);
    setMyPredictions([]);
    setPredictionErrorState(null);
    setChatError(null);
    setAskHistoryByMatch({});
    setAskPendingByMatch({});
    setAskErrorByMatch({});
  }

  function handleReconnect() {
    liveMatch.reconnect();
    setLiveAnnouncement("Reconnecting to live match feed.");
  }

  const announcementText = liveAnnouncement || liveMatch.latestAnnouncement;
  // Hide full hero on Feed and Leaderboard desktop tabs so rankings sit above the fold (P2-06)
  // Mobile uses the pinned expandable YouTube-Live player card (MobileScoreStrip) across all tabs
  const showDesktopHero = desktopTab === "match";
  const recentResultCards = useMemo(
    () =>
      matchCards.filter(
        (m) => m.id !== activeMatchId && m.status === "result"
      ),
    [matchCards, activeMatchId]
  );
  const upcomingMatchCards = useMemo(
    () =>
      matchCards.filter(
        (m) => m.id !== activeMatchId && m.status === "upcoming"
      ),
    [matchCards, activeMatchId]
  );

  const isMobileComposerTab = mobileTab === "fans" || mobileTab === "ask";

  return (
    <div
      style={
        isMobileComposerTab && mobileViewportHeight
          ? { height: `${mobileViewportHeight}px` }
          : undefined
      }
      className={cn(
        "flex flex-col",
        isMobileComposerTab
          ? "h-[100dvh] overflow-hidden lg:h-auto lg:min-h-screen lg:overflow-visible"
          : "min-h-screen"
      )}
    >
      {/* Screen-reader live region for score & reconnect updates */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcementText}
      </div>

      <TopNav
        desktopTab={desktopTab}
        onDesktopTabChange={(tab) => {
          setDesktopTab(tab);
          if (tab === "match") {
            setLogoTriggerKey((k) => k + 1);
          }
        }}
        logoTriggerKey={logoTriggerKey}
        connectionState={connectionState}
        matchStatus={liveMatchMeta?.status}
        currentUser={currentUser}
        authToken={authToken}
        onUserUpdated={(updated) => {
          setCurrentUser(updated);
          setLiveAnnouncement("Profile updated.");
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Mobile-only pinned "YouTube Live" player card on secondary tabs (Live shows the full bigger hero card) */}
      {mobileTab !== "feed" && liveMatchMeta && currentInningsSummary && (
        <MobileScoreStrip
          match={liveMatchMeta}
          innings={currentInningsSummary}
          inningsList={liveInningsList}
          selectedInnings={effectiveSelectedInnings}
          onSelectInnings={setSelectedInnings}
          expanded={mobileScorecardExpanded}
          onToggleExpanded={() => setMobileScorecardExpanded((prev) => !prev)}
          viewState={viewState}
          onRetry={handleReconnect}
        />
      )}

      <main
        id="main-content"
        className={cn(
          "mx-auto w-full max-w-[1400px] flex-1 px-4 pt-4 sm:px-6 lg:py-6 lg:pb-10",
          isMobileComposerTab
            ? cn(
                "flex min-h-0 flex-col pt-2.5",
                keyboardOpen
                  ? "pb-2"
                  : "pb-[calc(4.75rem+env(safe-area-inset-bottom))]"
              )
            : "pb-28"
        )}
      >
        <div
          className={cn(
            "space-y-4 lg:space-y-5",
            isMobileComposerTab && "flex min-h-0 flex-1 flex-col space-y-2.5 lg:block lg:space-y-5"
          )}
        >
          {/* Connection degradation banner (Reconnecting / Offline / Stale) */}
          <ConnectionBanner
            state={connectionState}
            lastSeq={liveMatch.lastSeq}
            lastSyncedAt={liveMatch.lastSyncedAt}
            onReconnect={handleReconnect}
          />

          {/* Desktop Match Switcher Strip — only rendered when >1 real match exists */}
          {showDesktopHero && matchCards.length > 1 && (
            <MatchTickerStrip
              matches={matchCards}
              activeMatchId={activeMatchId}
              onSelectMatch={handleSelectMatch}
            />
          )}

          {/* Quick return bar when viewing a completed/archived match */}
          {activeMatchId !== DEFAULT_MATCH_ID && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-live-border bg-live-soft px-3.5 py-2.5 text-xs">
              <span className="truncate font-semibold text-foreground">
                Viewing match result
                {liveMatchMeta ? ` · ${liveMatchMeta.teamA.code} vs ${liveMatchMeta.teamB.code}` : ""}
              </span>
              <button
                type="button"
                onClick={() => handleSelectMatch(DEFAULT_MATCH_ID)}
                className="shrink-0 rounded-full bg-live px-3 py-1 font-mono text-[11px] font-bold text-white transition-opacity hover:opacity-90"
              >
                ← Back to Live
              </button>
            </div>
          )}

          {/* Match Header & Bigger Scoreboard (desktop Live Match + mobile Live tab) */}
          {(showDesktopHero || mobileTab === "feed") && (
            <div
              className={
                showDesktopHero && mobileTab !== "feed"
                  ? "hidden lg:block"
                  : !showDesktopHero && mobileTab === "feed"
                    ? "lg:hidden"
                    : "block"
              }
            >
              {viewState === "loading" ? (
                <ScoreboardSkeleton />
              ) : viewState === "error" || !liveMatchMeta || !selectedInningsSummary ? (
                <SectionError
                  title="Match centre could not load"
                  description={
                    liveMatch.loadError ??
                    "Unable to reach the live match server. Please retry in a moment."
                  }
                  onRetry={handleReconnect}
                />
              ) : (
                <div className="space-y-3.5 lg:space-y-4">
                  <MatchHeader
                    match={liveMatchMeta}
                    inningsList={liveInningsList}
                    selectedInnings={effectiveSelectedInnings}
                    onSelectInnings={setSelectedInnings}
                  />
                  <Scoreboard
                    match={liveMatchMeta}
                    innings={selectedInningsSummary}
                    connectionState={connectionState}
                    onToggleScorecard={() =>
                      setMobileScorecardExpanded((prev) => !prev)
                    }
                    scorecardExpanded={mobileScorecardExpanded}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />
                </div>
              )}
            </div>
          )}

          {/* Mobile initial loading / error fallback on secondary tabs */}
          {mobileTab !== "feed" && (!liveMatchMeta || !currentInningsSummary) && (
            <div className="lg:hidden">
              {viewState === "loading" ? (
                <ScoreboardSkeleton />
              ) : (
                <SectionError
                  title="Match centre could not load"
                  description={
                    liveMatch.loadError ??
                    "Unable to reach the live match server. Please retry in a moment."
                  }
                  onRetry={handleReconnect}
                />
              )}
            </div>
          )}

          {/* ================= DESKTOP VIEW (lg+) ================= */}
          <div className="hidden lg:block">
            {desktopTab === "matches" ? (
              <div className="space-y-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-foreground">
                    Matches
                  </h1>
                  <p className="mt-1 text-sm text-foreground-muted">
                    Live scores and upcoming fixtures.
                  </p>
                </div>
                <MatchFeed
                  matches={matchCards}
                  liveMatchMeta={liveMatchMeta ?? undefined}
                  currentInnings={currentInningsSummary ?? undefined}
                  balls={displayedBalls}
                  predictionWindow={effectivePredictionWindow ?? undefined}
                  submittedBucket={effectiveSubmittedBucket}
                  activeMatchId={activeMatchId}
                  onSelectMatch={handleSelectMatch}
                  viewState={feedViewState}
                  onRetry={handleReconnect}
                />
              </div>
            ) : desktopTab === "leaderboard" ? (
              <div className="space-y-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-foreground">
                    Leaderboard
                  </h1>
                  <p className="mt-1 text-sm text-foreground-muted">
                    {liveMatchMeta
                      ? `${liveMatchMeta.teamA.code} vs ${liveMatchMeta.teamB.code} · Over prediction standings`
                      : "Over prediction standings"}
                  </p>
                </div>
                <div className="grid grid-cols-12 items-start gap-5">
                  <div className="col-span-8">
                    <LeaderboardTable
                      entries={liveLeaderboard}
                      currentUser={currentUser}
                      viewState={viewState}
                      onRetry={handleReconnect}
                    />
                  </div>
                  <aside className="col-span-4 space-y-4 lg:sticky lg:top-[72px]">
                    <PredictionPanel
                      windowInfo={effectivePredictionWindow}
                      submittedBucket={effectiveSubmittedBucket}
                      selectedBucket={selectedPredictionBucket}
                      onSelectBucket={handleSelectPredictionBucket}
                      onSubmit={(bucket) => void handlePredictionSubmit(bucket)}
                      isSubmitting={predictionSubmitting}
                      submitError={predictionError}
                      timing={predictionTiming}
                      activePick={activePredictionPick}
                      previousSettlement={latestSettlement}
                      standing={userPredictionStanding}
                      currentUser={currentUser}
                      onRequestSignIn={() => setAuthModalOpen(true)}
                      connectionState={connectionState}
                      matchStatus={liveMatchMeta?.status}
                      viewState={viewState}
                      onRetry={handleReconnect}
                    />
                  </aside>
                </div>
              </div>
            ) : viewState === "loading" ? (
              <div className="grid grid-cols-12 items-start gap-5">
                <div className="col-span-8 space-y-5">
                  <Card className="p-4">
                    <ListSkeleton rows={4} />
                  </Card>
                  <Card className="p-4">
                    <ListSkeleton rows={5} />
                  </Card>
                </div>
                <aside className="col-span-4 space-y-5">
                  <Card className="p-4">
                    <ListSkeleton rows={3} />
                  </Card>
                </aside>
              </div>
            ) : (
              <div className="grid grid-cols-12 items-start gap-5">
                {/* Main Broadcast Column (8 cols) — Commentary OR Scorecard (no duplicate rows) */}
                <div className="col-span-8 space-y-4">
                  <RecentOvers
                    overs={recentOvers}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />

                  <SegmentedTabs<"commentary" | "scorecard">
                    idPrefix="desktop-main"
                    ariaLabel="Match view"
                    size="sm"
                    className="w-fit"
                    value={desktopMainView}
                    onChange={setDesktopMainView}
                    items={[
                      { value: "commentary", label: "Commentary" },
                      { value: "scorecard", label: "Scorecard" },
                    ]}
                  />

                  {desktopMainView === "commentary" ? (
                    <div
                      role="tabpanel"
                      id="desktop-main-panel-commentary"
                      aria-labelledby="desktop-main-tab-commentary"
                    >
                      <BallTimeline
                        balls={displayedBalls}
                        filter={ballFilter}
                        onFilterChange={setBallFilter}
                        viewState={viewState}
                        onRetry={handleReconnect}
                      />
                    </div>
                  ) : (
                    selectedInningsSummary && (
                      <div
                        role="tabpanel"
                        id="desktop-main-panel-scorecard"
                        aria-labelledby="desktop-main-tab-scorecard"
                      >
                        <PlayerStats
                          innings={selectedInningsSummary}
                          viewState={viewState}
                          onRetry={handleReconnect}
                          defaultFull
                        />
                      </div>
                    )
                  )}
                </div>

                {/* Sticky Right Rail (4 cols) — Predictions + Chat / Ask AI (full Leaderboard lives in top nav) */}
                <aside
                  aria-label="Predictions and fan interaction"
                  className="col-span-4 space-y-4 lg:sticky lg:top-[72px]"
                >
                  <PredictionPanel
                    windowInfo={effectivePredictionWindow}
                    submittedBucket={effectiveSubmittedBucket}
                    selectedBucket={selectedPredictionBucket}
                    onSelectBucket={handleSelectPredictionBucket}
                    onSubmit={(bucket) => void handlePredictionSubmit(bucket)}
                    isSubmitting={predictionSubmitting}
                    submitError={predictionError}
                    timing={predictionTiming}
                    activePick={activePredictionPick}
                    previousSettlement={latestSettlement}
                    standing={userPredictionStanding}
                    currentUser={currentUser}
                    onRequestSignIn={() => setAuthModalOpen(true)}
                    connectionState={connectionState}
                    matchStatus={liveMatchMeta?.status}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />

                  <Card
                    tone={railTab === "chat" ? "mint" : "periwinkle"}
                    className="overflow-hidden"
                  >
                    <CardHeader className="px-3 py-2.5">
                      <SegmentedTabs<RailTab>
                        idPrefix="rail"
                        ariaLabel="Fan panels"
                        size="sm"
                        className="w-full"
                        value={railTab}
                        onChange={setRailTab}
                        items={[
                          { value: "chat", label: "Chat" },
                          { value: "ask", label: "Ask AI" },
                        ]}
                      />
                    </CardHeader>

                    {railTab === "chat" && (
                      <div
                        role="tabpanel"
                        id="rail-panel-chat"
                        aria-labelledby="rail-tab-chat"
                      >
                        <FanChat
                          messages={effectiveChatMessages}
                          onSendMessage={handleSendChat}
                          currentUser={currentUser}
                          onRequestSignIn={() => setAuthModalOpen(true)}
                          connectionState={connectionState}
                          isApiLive={isApiLive}
                          viewState={viewState}
                          onRetry={handleReconnect}
                          externalError={chatError}
                          matchLabel={activeMatchShortLabel}
                          liveMatches={liveMatchOptions}
                          activeMatchId={activeMatchId}
                          onSelectMatch={handleSwitchLiveMatchInPlace}
                          embedded
                        />
                      </div>
                    )}

                    {railTab === "ask" && (
                      <div
                        role="tabpanel"
                        id="rail-panel-ask"
                        aria-labelledby="rail-tab-ask"
                      >
                        <AskMatchPanel
                          quickPrompts={QUICK_ASK_PROMPTS}
                          lastSeq={liveMatch.lastSeq}
                          currentUser={currentUser}
                          onRequestSignIn={() => setAuthModalOpen(true)}
                          connectionState={connectionState}
                          matchId={activeMatchId}
                          matchLabel={activeMatchShortLabel}
                          liveMatches={liveMatchOptions}
                          onSelectMatch={handleSwitchLiveMatchInPlace}
                          isApiLive={isApiLive}
                          authToken={authToken}
                          viewState={viewState}
                          onRetry={handleReconnect}
                          history={askHistoryByMatch[activeMatchId] ?? []}
                          pendingQuestion={askPendingByMatch[activeMatchId] ?? null}
                          askError={askErrorByMatch[activeMatchId] ?? null}
                          onSubmitQuestion={handleAskSubmit}
                          onClearHistory={handleClearAskHistory}
                          embedded
                        />
                      </div>
                    )}
                  </Card>
                </aside>
              </div>
            )}
          </div>

          {/* ================= MOBILE VIEW (< lg) ================= */}
          <div
            className={cn(
              "lg:hidden",
              isMobileComposerTab ? "flex min-h-0 flex-1 flex-col" : "space-y-4"
            )}
          >
            {mobileTab === "feed" && !mobileShowLiveDetail && (
              <MatchFeed
                matches={matchCards}
                liveMatchMeta={liveMatchMeta ?? undefined}
                currentInnings={currentInningsSummary ?? undefined}
                balls={displayedBalls}
                predictionWindow={effectivePredictionWindow ?? undefined}
                submittedBucket={effectiveSubmittedBucket}
                activeMatchId={activeMatchId}
                onSelectMatch={handleSelectMatch}
                viewState={feedViewState}
                onRetry={handleReconnect}
              />
            )}

            <div
              className={cn(
                mobileTab === "feed" && mobileShowLiveDetail
                  ? "space-y-4"
                  : "hidden"
              )}
            >
              <>
                <RecentOvers
                  overs={recentOvers}
                  viewState={viewState}
                  onRetry={handleReconnect}
                  compact
                />
                <BallTimeline
                  balls={displayedBalls}
                  filter={ballFilter}
                  onFilterChange={setBallFilter}
                  viewState={viewState}
                  onRetry={handleReconnect}
                />

                {upcomingMatchCards.length > 0 && (
                  <section aria-label="Upcoming matches" className="space-y-3 border-t border-border pt-4">
                    <div className="flex items-center justify-between px-0.5">
                      <h2 className="inline-flex items-center gap-2 text-[15px] font-bold tracking-[-0.02em] text-foreground">
                        <span aria-hidden="true" className="h-3.5 w-1 rounded-full bg-secondary" />
                        Upcoming Matches
                      </h2>
                      <span className="font-mono text-[10px] font-semibold text-foreground-subtle tabular-nums">
                        {upcomingMatchCards.length} upcoming
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {upcomingMatchCards.map((m, idx) => (
                        <article
                          key={m.id}
                          className={cn(
                            "flex items-stretch overflow-hidden rounded-2xl border",
                            idx % 2 === 0
                              ? "border-pastel-peach-border bg-pastel-peach"
                              : "border-pastel-mint-border bg-pastel-mint"
                          )}
                        >
                          <div className="relative w-[96px] shrink-0 bg-surface-elevated">
                            <Image
                              src={getMatchThumbnailSrc(m.venue)}
                              alt={m.venue ? `${m.venue} stadium` : `${m.team1.name} vs ${m.team2.name}`}
                              fill
                              sizes="96px"
                              className="object-cover"
                            />
                            <div
                              aria-hidden="true"
                              className="absolute inset-0 bg-gradient-to-r from-black/15 to-transparent"
                            />
                          </div>

                          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-3.5 py-2.5">
                            <div className="flex items-center justify-between gap-2 text-[10px] text-foreground-muted">
                              <span className="truncate font-semibold uppercase tracking-wide text-foreground-subtle">
                                {m.format}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] font-semibold uppercase text-foreground-subtle">
                                Up next
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                              <TeamFlag code={m.team1.code} name={m.team1.name} size="xs" />
                              <span>{m.team1.code}</span>
                              <span className="font-normal text-foreground-subtle">vs</span>
                              <span>{m.team2.code}</span>
                              <TeamFlag code={m.team2.code} name={m.team2.name} size="xs" />
                            </div>

                            {m.venue && (
                              <p className="truncate text-[11px] text-foreground-subtle">
                                {m.venue}
                              </p>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                {recentResultCards.length > 0 && (
                  <section aria-label="Recent results" className="space-y-3 border-t border-border pt-4">
                    <div className="flex items-center justify-between px-0.5">
                      <h2 className="inline-flex items-center gap-2 text-[15px] font-bold tracking-[-0.02em] text-foreground">
                        <span aria-hidden="true" className="h-3.5 w-1 rounded-full bg-live" />
                        Recent Results
                      </h2>
                      <span className="font-mono text-[10px] font-semibold text-foreground-subtle tabular-nums">
                        {recentResultCards.length} completed
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {recentResultCards.map((m, idx) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectMatch(m.id)}
                          className={cn(
                            "flex w-full items-stretch overflow-hidden rounded-2xl border text-left transition-transform active:scale-[0.99]",
                            idx % 2 === 0
                              ? "border-pastel-sky-border bg-pastel-sky"
                              : "border-pastel-periwinkle-border bg-pastel-periwinkle"
                          )}
                        >
                          <div className="relative w-[96px] shrink-0 bg-surface-elevated">
                            <Image
                              src={getMatchThumbnailSrc(m.venue)}
                              alt={m.venue ? `${m.venue} stadium` : `${m.team1.name} vs ${m.team2.name}`}
                              fill
                              sizes="96px"
                              className="object-cover"
                            />
                            <div
                              aria-hidden="true"
                              className="absolute inset-0 bg-gradient-to-r from-black/15 to-transparent"
                            />
                          </div>

                          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-3.5 py-2.5">
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="truncate font-semibold uppercase tracking-wide text-foreground-subtle">
                                {m.format}
                              </span>
                              <span className="shrink-0 rounded-full bg-live-soft px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase text-live">
                                Result
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-foreground">
                              <TeamFlag code={m.team1.code} name={m.team1.name} size="xs" />
                              <span>{m.team1.code}</span>
                              <span className="font-normal text-foreground-subtle">vs</span>
                              <span>{m.team2.code}</span>
                              <TeamFlag code={m.team2.code} name={m.team2.name} size="xs" />
                              {(m.team2Score || m.team1Score) && (
                                <span className="ml-auto font-mono text-[11px] font-bold text-foreground-muted tabular-nums">
                                  {m.team2Score ?? m.team1Score}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-[11.5px] font-semibold text-live">
                                {m.statusLine}
                              </p>
                              <span className="shrink-0 rounded-full border border-lime-border bg-lime-soft px-2.5 py-0.5 text-[10.5px] font-bold text-lime">
                                View →
                              </span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            </div>

            {mobileTab === "predict" && (
              <>
                <PredictionPanel
                  windowInfo={effectivePredictionWindow}
                  submittedBucket={effectiveSubmittedBucket}
                  selectedBucket={selectedPredictionBucket}
                  onSelectBucket={handleSelectPredictionBucket}
                  onSubmit={(bucket) => void handlePredictionSubmit(bucket)}
                  isSubmitting={predictionSubmitting}
                  submitError={predictionError}
                  timing={predictionTiming}
                  activePick={activePredictionPick}
                  previousSettlement={latestSettlement}
                  standing={userPredictionStanding}
                  currentUser={currentUser}
                  onRequestSignIn={() => setAuthModalOpen(true)}
                  connectionState={connectionState}
                  matchStatus={liveMatchMeta?.status}
                  viewState={viewState}
                  onRetry={handleReconnect}
                  compact
                />
                <LeaderboardTable
                  entries={liveLeaderboard}
                  currentUser={currentUser}
                  viewState={viewState}
                  onRetry={handleReconnect}
                />
              </>
            )}

            {mobileTab === "fans" && (
              <FanChat
                messages={effectiveChatMessages}
                onSendMessage={handleSendChat}
                currentUser={currentUser}
                onRequestSignIn={() => setAuthModalOpen(true)}
                connectionState={connectionState}
                isApiLive={isApiLive}
                viewState={viewState}
                onRetry={handleReconnect}
                externalError={chatError}
                matchLabel={activeMatchShortLabel}
                liveMatches={liveMatchOptions}
                activeMatchId={activeMatchId}
                onSelectMatch={handleSwitchLiveMatchInPlace}
                onComposerFocusChange={setComposerFocused}
              />
            )}

            {mobileTab === "ask" && (
              <AskMatchPanel
                quickPrompts={QUICK_ASK_PROMPTS}
                lastSeq={liveMatch.lastSeq}
                currentUser={currentUser}
                onRequestSignIn={() => setAuthModalOpen(true)}
                connectionState={connectionState}
                matchId={activeMatchId}
                matchLabel={activeMatchShortLabel}
                liveMatches={liveMatchOptions}
                onSelectMatch={handleSwitchLiveMatchInPlace}
                isApiLive={isApiLive}
                authToken={authToken}
                viewState={viewState}
                onRetry={handleReconnect}
                history={askHistoryByMatch[activeMatchId] ?? []}
                pendingQuestion={askPendingByMatch[activeMatchId] ?? null}
                askError={askErrorByMatch[activeMatchId] ?? null}
                onSubmitQuestion={handleAskSubmit}
                onClearHistory={handleClearAskHistory}
                onComposerFocusChange={setComposerFocused}
              />
            )}
          </div>
        </div>
      </main>

      <footer className="hidden border-t border-border bg-surface py-4 lg:block">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between px-6 text-[11px] text-foreground-subtle">
          <span>Krikbuzz Live · Real-time cricket match centre</span>
          <span className="font-mono text-foreground-muted">
            {isApiLive
              ? "Live updates enabled"
              : liveMatch.source === "cache"
                ? "Offline cached view"
                : liveMatch.source === "loading"
                  ? "Connecting…"
                  : "Disconnected"}
          </span>
        </div>
      </footer>

      <MobileTabBar
        value={mobileTab}
        onChange={handleMobileTabChange}
        forceHidden={keyboardOpen}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        isApiLive={isApiLive}
        onSignIn={(user, token) => {
          setCurrentUser(user);
          if (token) {
            setAuthToken(token);
            if (typeof window !== "undefined") {
              window.localStorage.setItem(AUTH_TOKEN_KEY, token);
            }
          }
          setLiveAnnouncement(`Signed in as ${user.name}.`);
        }}
      />
    </div>
  );
}
