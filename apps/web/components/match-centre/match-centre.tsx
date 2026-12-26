"use client";

import { useEffect, useMemo, useState } from "react";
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
import {
  MobileScoreStrip,
  MobileTabBar,
  TopNav,
} from "@/components/match-centre/app-shell";
import { AskMatchPanel } from "@/components/match-centre/ask-match-panel";
import { AuthModal } from "@/components/match-centre/auth-modal";
import { BallTimeline } from "@/components/match-centre/ball-timeline";
import { CommentaryFeed } from "@/components/match-centre/commentary-feed";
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
  PredictionStatus,
  PredictionWindow,
  RailTab,
  RecentOverSummary,
  ViewState,
} from "@/components/match-centre/types";
import {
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
import { useLiveMatch } from "@/lib/use-live-match";

const AUTH_TOKEN_KEY = "krikbuzz_auth_token";
const DEFAULT_MATCH_ID = "demo";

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

  const [railTab, setRailTab] = useState<RailTab>("leaderboard");
  const [mobileFansSubTab, setMobileFansSubTab] = useState<"chat" | "leaderboard">("chat");

  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const [ballFilter, setBallFilter] = useState<BallFilter>("all");

  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [matchList, setMatchList] = useState<MatchSummary[]>([]);
  const [matchListLoading, setMatchListLoading] = useState(false);
  const [matchListError, setMatchListError] = useState(false);

  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [liveLeaderboard, setLiveLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const liveMatch = useLiveMatch(activeMatchId, true, authToken);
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

  // Fetch initial chat history & leaderboard when API is live & reachable
  useEffect(() => {
    if (!isApiLive || connectionState === "offline") return;
    void fetchLeaderboard(activeMatchId).then((res) => {
      if (res.ok) setLiveLeaderboard(res.data);
    });
    void fetchChatHistory(activeMatchId, 50).then((res) => {
      if (res.ok) setChatMessages(res.data.messages);
    });
  }, [activeMatchId, isApiLive, connectionState, liveMatch.leaderboardVersion]);

  // Derive merged chat stream cleanly
  const effectiveChatMessages = useMemo(() => {
    if (!isApiLive || liveMatch.liveChatMessages.length === 0) {
      return chatMessages;
    }
    const seen = new Set(chatMessages.map((m) => m.id));
    const added = liveMatch.liveChatMessages.filter((m) => !seen.has(m.id));
    return added.length > 0 ? [...chatMessages, ...added] : chatMessages;
  }, [isApiLive, chatMessages, liveMatch.liveChatMessages]);

  // Load authenticated user's predictions when signed in or after an over settles
  useEffect(() => {
    if (!isApiLive || !authToken) return;
    void fetchMyPredictions(activeMatchId, authToken).then((res) => {
      if (res.ok) setMyPredictions(res.data.predictions);
    });
  }, [activeMatchId, isApiLive, authToken, liveMatch.leaderboardVersion]);

  const effectivePredictionWindow: PredictionWindow | null = useMemo(() => {
    const win = liveMatch.detail?.openPredictionWindow;
    if (!win) return null;

    const latestSettled = [...myPredictions]
      .filter((p) => p.settledAt !== null)
      .sort((a, b) => (b.settledAt ?? "").localeCompare(a.settledAt ?? ""))[0];

    return {
      innings: win.innings,
      over: win.over,
      status: (win.isOpen ? "open" : "locked") as PredictionStatus,
      previousSettlement:
        latestSettled &&
        latestSettled.actualRuns !== null &&
        latestSettled.actualBucket !== null
          ? {
              over: latestSettled.over,
              predictedBucket: latestSettled.bucket,
              actualRuns: latestSettled.actualRuns,
              actualBucket: latestSettled.actualBucket,
              pointsAwarded: (latestSettled.pointsAwarded ?? 0) as 0 | 3 | 10,
              outcome:
                latestSettled.pointsAwarded === 10
                  ? ("exact" as const)
                  : latestSettled.pointsAwarded === 3
                    ? ("adjacent" as const)
                    : ("miss" as const),
            }
          : null,
    };
  }, [liveMatch.detail, myPredictions]);

  const effectiveSubmittedBucket = useMemo(() => {
    if (!effectivePredictionWindow) return null;
    const matchPred = myPredictions.find(
      (p) =>
        p.innings === effectivePredictionWindow.innings &&
        p.over === effectivePredictionWindow.over
    );
    return matchPred?.bucket ?? null;
  }, [myPredictions, effectivePredictionWindow]);

  const latestBallForCurrentInnings = [...displayedBalls]
    .reverse()
    .find((b) => b.innings === liveMatch.detail?.match.currentInnings);

  const activeScore =
    latestBallForCurrentInnings?.score ??
    liveMatch.detail?.currentInnings?.score;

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

  const activeInningsNumber = liveMatch.detail?.match.currentInnings ?? 1;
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

  function handleSelectMatch(matchId: string) {
    setActiveMatchId(matchId);
    setSelectedInnings(null);
    setDesktopTab("match");
    setMobileTab("feed");
    setMobileShowLiveDetail(true);
    setLiveAnnouncement(`Opened match centre for ${matchId}.`);
  }

  function handleMobileTabChange(next: MobileNavTab) {
    setMobileTab(next);
    if (next !== "feed") {
      setMobileShowLiveDetail(false);
    }
  }

  async function handleSendChat(text: string): Promise<boolean> {
    if (!currentUser || !isApiLive || !authToken) return false;
    setChatError(null);

    const res = await postChatMessage(activeMatchId, authToken, text);
    if (!res.ok) {
      setChatError(res.error);
      return false;
    }
    setChatMessages((prev) =>
      prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data]
    );
    return true;
  }

  async function handlePredictionSubmit(bucket: PredictionBucket) {
    if (!isApiLive || !authToken || !effectivePredictionWindow) return;

    const res = await submitPredictionApi(activeMatchId, authToken, {
      innings: effectivePredictionWindow.innings,
      over: effectivePredictionWindow.over,
      bucket,
    });
    if (!res.ok) {
      setLiveAnnouncement(res.error);
      return;
    }
    setMyPredictions((prev) => [...prev, res.data]);
    setLiveAnnouncement(
      `Prediction ${bucket} locked for over ${effectivePredictionWindow.over}.`
    );
  }

  function handleSignOut() {
    if (authToken) {
      void logoutUser(authToken);
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
    setAuthToken(null);
    setCurrentUser(null);
    setMyPredictions([]);
    setChatError(null);
  }

  function handleReconnect() {
    liveMatch.reconnect();
    setLiveAnnouncement("Reconnecting to live match feed.");
  }

  const announcementText = liveAnnouncement || liveMatch.latestAnnouncement;
  const showMobileHero = mobileTab !== "feed" || mobileShowLiveDetail;
  const showDesktopHero = desktopTab !== "matches";

  return (
    <div className="flex min-h-screen flex-col">
      {/* Screen-reader live region for score & reconnect updates */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcementText}
      </div>

      <TopNav
        desktopTab={desktopTab}
        onDesktopTabChange={setDesktopTab}
        connectionState={connectionState}
        matchStatus={liveMatchMeta?.status}
        currentUser={currentUser}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Mobile-only pinned mini scoreboard on live match / detail tabs */}
      {showMobileHero && liveMatchMeta && currentInningsSummary && (
        <MobileScoreStrip match={liveMatchMeta} innings={currentInningsSummary} />
      )}

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1400px] flex-1 px-4 pt-4 pb-28 sm:px-6 lg:py-6 lg:pb-10"
      >
        <div className="space-y-4 lg:space-y-5">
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

          {/* Match Header & Scoreboard */}
          {(showMobileHero || showDesktopHero) && (
            <div
              className={
                showMobileHero && !showDesktopHero
                  ? "lg:hidden"
                  : !showMobileHero && showDesktopHero
                    ? "hidden lg:block"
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
                  />
                </div>
              )}
            </div>
          )}

          {/* ================= DESKTOP VIEW (lg+) ================= */}
          <div className="hidden lg:block">
            {desktopTab === "matches" ? (
              <div className="space-y-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-foreground">
                    Live Cricket Feed
                  </h1>
                  <p className="mt-1 text-sm text-foreground-muted">
                    Real matches streamed from the live engine.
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
              <div className="grid grid-cols-12 items-start gap-5">
                <div className="col-span-8">
                  <LeaderboardTable
                    entries={liveLeaderboard}
                    currentUser={currentUser}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />
                </div>
                <aside className="col-span-4 space-y-5 lg:sticky lg:top-[72px]">
                  <PredictionPanel
                    windowInfo={effectivePredictionWindow}
                    submittedBucket={effectiveSubmittedBucket}
                    onSubmit={(bucket) => void handlePredictionSubmit(bucket)}
                    currentUser={currentUser}
                    onRequestSignIn={() => setAuthModalOpen(true)}
                    connectionState={connectionState}
                    matchStatus={liveMatchMeta?.status}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />
                  <CommentaryFeed
                    balls={displayedBalls}
                    viewState={viewState}
                    onRetry={handleReconnect}
                    limit={4}
                  />
                </aside>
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
                {/* Main Broadcast Column (8 cols) */}
                <div className="col-span-8 space-y-5">
                  <RecentOvers
                    overs={recentOvers}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />
                  {selectedInningsSummary && (
                    <PlayerStats
                      innings={selectedInningsSummary}
                      viewState={viewState}
                      onRetry={handleReconnect}
                    />
                  )}
                  <BallTimeline
                    balls={displayedBalls}
                    filter={ballFilter}
                    onFilterChange={setBallFilter}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />
                </div>

                {/* Sticky Right Rail (4 cols) */}
                <aside
                  aria-label="Predictions and fan interaction"
                  className="col-span-4 space-y-5 lg:sticky lg:top-[72px]"
                >
                  <PredictionPanel
                    windowInfo={effectivePredictionWindow}
                    submittedBucket={effectiveSubmittedBucket}
                    onSubmit={(bucket) => void handlePredictionSubmit(bucket)}
                    currentUser={currentUser}
                    onRequestSignIn={() => setAuthModalOpen(true)}
                    connectionState={connectionState}
                    matchStatus={liveMatchMeta?.status}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />

                  <Card
                    tone={
                      railTab === "leaderboard"
                        ? "butter"
                        : railTab === "chat"
                          ? "mint"
                          : "periwinkle"
                    }
                    className="overflow-hidden"
                  >
                    <CardHeader className="px-3 pt-3 pb-1">
                      <SegmentedTabs<RailTab>
                        idPrefix="rail"
                        ariaLabel="Community panels"
                        size="sm"
                        className="w-full"
                        value={railTab}
                        onChange={setRailTab}
                        items={[
                          { value: "leaderboard", label: "Board" },
                          { value: "chat", label: "Chat" },
                          { value: "ask", label: "Ask AI" },
                        ]}
                      />
                    </CardHeader>

                    {railTab === "leaderboard" && (
                      <div
                        role="tabpanel"
                        id="rail-panel-leaderboard"
                        aria-labelledby="rail-tab-leaderboard"
                      >
                        <LeaderboardTable
                          entries={liveLeaderboard}
                          currentUser={currentUser}
                          viewState={viewState}
                          onRetry={handleReconnect}
                          limit={5}
                          embedded
                        />
                      </div>
                    )}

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
                          isApiLive={isApiLive}
                          authToken={authToken}
                          viewState={viewState}
                          onRetry={handleReconnect}
                          embedded
                        />
                      </div>
                    )}
                  </Card>

                  <CommentaryFeed
                    balls={displayedBalls}
                    viewState={viewState}
                    onRetry={handleReconnect}
                    limit={4}
                  />
                </aside>
              </div>
            )}
          </div>

          {/* ================= MOBILE VIEW (< lg) ================= */}
          <div className="space-y-4 lg:hidden">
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

            {mobileTab === "feed" && mobileShowLiveDetail && (
              <>
                <RecentOvers
                  overs={recentOvers}
                  viewState={viewState}
                  onRetry={handleReconnect}
                  compact
                />
                <PredictionPanel
                  windowInfo={effectivePredictionWindow}
                  submittedBucket={effectiveSubmittedBucket}
                  onSubmit={(bucket) => void handlePredictionSubmit(bucket)}
                  currentUser={currentUser}
                  onRequestSignIn={() => setAuthModalOpen(true)}
                  connectionState={connectionState}
                  matchStatus={liveMatchMeta?.status}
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
              </>
            )}

            {mobileTab === "scorecard" && (
              <>
                {selectedInningsSummary && (
                  <PlayerStats
                    innings={selectedInningsSummary}
                    viewState={viewState}
                    onRetry={handleReconnect}
                    defaultFull
                  />
                )}
                <RecentOvers
                  overs={recentOvers}
                  viewState={viewState}
                  onRetry={handleReconnect}
                  compact
                />
                <CommentaryFeed
                  balls={displayedBalls}
                  viewState={viewState}
                  onRetry={handleReconnect}
                  limit={5}
                />
              </>
            )}

            {mobileTab === "fans" && (
              <>
                <SegmentedTabs<"chat" | "leaderboard">
                  idPrefix="mobile-fans"
                  ariaLabel="Fans view"
                  size="sm"
                  className="w-full"
                  value={mobileFansSubTab}
                  onChange={setMobileFansSubTab}
                  items={[
                    { value: "chat", label: "Fan Chat", badge: effectiveChatMessages.length },
                    {
                      value: "leaderboard",
                      label: "Leaderboard",
                      badge: liveLeaderboard.length,
                    },
                  ]}
                />
                {mobileFansSubTab === "chat" ? (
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
                  />
                ) : (
                  <LeaderboardTable
                    entries={liveLeaderboard}
                    currentUser={currentUser}
                    viewState={viewState}
                    onRetry={handleReconnect}
                  />
                )}
              </>
            )}

            {mobileTab === "ask" && (
              <AskMatchPanel
                quickPrompts={QUICK_ASK_PROMPTS}
                lastSeq={liveMatch.lastSeq}
                currentUser={currentUser}
                onRequestSignIn={() => setAuthModalOpen(true)}
                connectionState={connectionState}
                matchId={activeMatchId}
                isApiLive={isApiLive}
                authToken={authToken}
                viewState={viewState}
                onRetry={handleReconnect}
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

      <MobileTabBar value={mobileTab} onChange={handleMobileTabChange} />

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
