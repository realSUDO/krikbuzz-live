"use client";

import { useMemo, useState } from "react";
import type {
  ChatMessage,
  PredictionBucket,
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
  ScoreboardSkeleton,
  SectionError,
} from "@/components/match-centre/state-views";
import type {
  BallDetail,
  BallFilter,
  ConnectionState,
  DesktopNavTab,
  MobileNavTab,
  PredictionStatus,
  RailTab,
  ViewState,
} from "@/components/match-centre/types";
import {
  buildMatchFeedCards,
  MOCK_DATASET,
  recomputeOversFromBalls,
} from "@/lib/mock-match";
import {
  mapInningsSnapshotToSummary,
  mapMatchDetailToMeta,
} from "@/lib/live-match-client";
import { useLiveMatch } from "@/lib/use-live-match";

export function MatchCentre() {
  const [desktopTab, setDesktopTab] = useState<DesktopNavTab>("match");
  const [mobileTab, setMobileTab] = useState<MobileNavTab>("feed");
  // Mobile `Matches` tab toggles between discovery list (`MatchFeed`) and active live feed
  const [mobileShowLiveDetail, setMobileShowLiveDetail] = useState(false);

  const [railTab, setRailTab] = useState<RailTab>("leaderboard");
  const [mobileFansSubTab, setMobileFansSubTab] = useState<"chat" | "leaderboard">("chat");

  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const [connectionOverride, setConnectionOverride] =
    useState<ConnectionState | null>(null);
  const [viewState, setViewState] = useState<ViewState>("ready");
  const [predictionOverride, setPredictionOverride] =
    useState<PredictionStatus | null>(null);
  const [ballFilter, setBallFilter] = useState<BallFilter>("all");

  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [submittedBucket, setSubmittedBucket] =
    useState<PredictionBucket | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(
    MOCK_DATASET.chatMessages
  );
  const [balls, setBalls] = useState<BallDetail[]>(MOCK_DATASET.balls);
  const [upcomingIdx, setUpcomingIdx] = useState(0);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const liveMatch = useLiveMatch(MOCK_DATASET.match.id, true);
  const isApiLive = liveMatch.source === "api" && liveMatch.detail !== null;
  const connectionState: ConnectionState =
    connectionOverride ??
    (isApiLive ? liveMatch.connectionState : "live");
  const displayedBalls = isApiLive ? liveMatch.liveBalls : balls;

  const activeScore =
    displayedBalls[displayedBalls.length - 1]?.score ??
    liveMatch.detail?.currentInnings?.score;
  const lastSeq = isApiLive
    ? liveMatch.lastSeq
    : displayedBalls[displayedBalls.length - 1]?.seq ??
      MOCK_DATASET.match.lastSeq;
  const lastSyncedAt = isApiLive
    ? liveMatch.lastSyncedAt ?? MOCK_DATASET.match.lastSyncedAt
    : displayedBalls[displayedBalls.length - 1]?.createdAt ??
      MOCK_DATASET.match.lastSyncedAt;

  const liveMatchMeta = useMemo(() => {
    if (isApiLive && liveMatch.detail) {
      return {
        ...mapMatchDetailToMeta(liveMatch.detail, MOCK_DATASET.match),
        lastSeq,
        lastSyncedAt,
      };
    }
    return {
      ...MOCK_DATASET.match,
      lastSeq,
      lastSyncedAt,
    };
  }, [isApiLive, liveMatch.detail, lastSeq, lastSyncedAt]);

  const liveInningsList = useMemo(() => {
    if (isApiLive && liveMatch.detail && liveMatch.detail.innings.length > 0) {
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
    }
    return MOCK_DATASET.inningsList.map((inn) => {
      if (inn.innings !== 2 || !activeScore) return inn;
      return {
        ...inn,
        score: activeScore,
      };
    });
  }, [isApiLive, liveMatch.detail, activeScore]);

  const activeInningsNumber = isApiLive
    ? liveMatch.detail?.match.currentInnings ?? 1
    : 2;
  const currentInningsSummary =
    liveInningsList.find((i) => i.innings === activeInningsNumber) ??
    liveInningsList[0];
  const effectiveSelectedInnings = selectedInnings ?? activeInningsNumber;
  const selectedInningsSummary =
    liveInningsList.find((i) => i.innings === effectiveSelectedInnings) ??
    currentInningsSummary;

  const matchCards = useMemo(
    () => buildMatchFeedCards(activeScore),
    [activeScore]
  );

  const recentOvers = useMemo(
    () => recomputeOversFromBalls(displayedBalls),
    [displayedBalls]
  );
  const canAdvanceBall =
    !isApiLive && upcomingIdx < MOCK_DATASET.upcomingBalls.length;

  function handleSelectMatch(matchId: string) {
    if (matchId !== MOCK_DATASET.match.id) return;
    setDesktopTab("match");
    setMobileTab("feed");
    setMobileShowLiveDetail(true);
    setLiveAnnouncement(`Opened live match centre for ${MOCK_DATASET.match.title}.`);
  }

  function handleMobileTabChange(next: MobileNavTab) {
    setMobileTab(next);
    if (next !== "feed") {
      setMobileShowLiveDetail(false);
    }
  }

  function handleAdvanceBall() {
    if (!canAdvanceBall) return;
    const nextBall = MOCK_DATASET.upcomingBalls[upcomingIdx];

    setBalls((prev) => {
      const enriched = prev.map((b) =>
        b.commentary === null
          ? {
              ...b,
              commentary: `Persisted async note for ${b.over - 1}.${b.ballInOver}: ${b.displayLabel} (${b.batter} vs ${b.bowler}).`,
            }
          : b
      );
      return [...enriched, nextBall];
    });
    setUpcomingIdx((prev) => prev + 1);
    setLiveAnnouncement(
      `Ball ${nextBall.over - 1}.${nextBall.ballInOver}: ${nextBall.displayLabel}. Score ${nextBall.score.runs} for ${nextBall.score.wickets}.`
    );
  }

  function handleResetMock() {
    setBalls(MOCK_DATASET.balls);
    setUpcomingIdx(0);
    setConnectionOverride(null);
    setViewState("ready");
    setPredictionOverride(null);
    setSubmittedBucket(null);
    setBallFilter("all");
    setChatMessages(MOCK_DATASET.chatMessages);
    setLiveAnnouncement("Mock match state reset.");
  }

  function handleSendChat(text: string) {
    if (!currentUser) return;
    const nextMsg: ChatMessage = {
      id: `chat-${Date.now()}`,
      matchId: MOCK_DATASET.match.id,
      userId: currentUser.id,
      displayName: currentUser.name,
      text,
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, nextMsg]);
  }

  function handlePredictionSubmit(bucket: PredictionBucket) {
    setSubmittedBucket(bucket);
    setLiveAnnouncement(
      `Prediction ${bucket} locked for over ${MOCK_DATASET.predictionWindow.over}.`
    );
  }

  function handleReconnect() {
    setConnectionOverride(null);
    setViewState("ready");
    if (isApiLive) {
      liveMatch.reconnect();
    }
    setLiveAnnouncement(`Reconnected live at sequence number ${lastSeq}.`);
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
        onConnectionStateChange={(next) =>
          setConnectionOverride(next === "live" && isApiLive ? null : next)
        }
        viewState={viewState}
        onViewStateChange={setViewState}
        predictionOverride={predictionOverride}
        onPredictionOverrideChange={setPredictionOverride}
        canAdvanceBall={canAdvanceBall}
        onAdvanceBall={handleAdvanceBall}
        onResetMock={handleResetMock}
        currentUser={currentUser}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={() => setCurrentUser(null)}
      />

      {/* Mobile-only pinned mini scoreboard on live match / detail tabs */}
      {showMobileHero && (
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
            lastSeq={lastSeq}
            lastSyncedAt={lastSyncedAt}
            onReconnect={handleReconnect}
          />

          {/* Desktop Multi-Match Ticker Strip (only on Live Match / Leaderboard) */}
          {showDesktopHero && (
            <MatchTickerStrip
              matches={matchCards}
              activeMatchId={liveMatchMeta.id}
              onSelectMatch={handleSelectMatch}
            />
          )}

          {/* Match Header & Pastel-Sky Hero Scoreboard */}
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
              {mobileTab === "feed" && mobileShowLiveDetail && (
                <button
                  type="button"
                  onClick={() => setMobileShowLiveDetail(false)}
                  className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-surface px-3.5 py-1.5 text-xs font-bold text-lime shadow-xs transition-colors hover:bg-pastel-sky lg:hidden"
                >
                  <span aria-hidden="true">←</span>
                  Back to Feed
                </button>
              )}

              {viewState === "loading" ? (
                <ScoreboardSkeleton />
              ) : viewState === "error" ? (
                <SectionError
                  title="Match centre could not load"
                  description="Unable to reach the match snapshot. Use Retry or switch States back to Ready."
                  onRetry={() => setViewState("ready")}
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
                    Live scores first, quick match pulse in the middle, and upcoming fixtures below.
                  </p>
                </div>
                <MatchFeed
                  matches={matchCards}
                  liveMatchMeta={liveMatchMeta}
                  currentInnings={currentInningsSummary}
                  balls={displayedBalls}
                  predictionWindow={MOCK_DATASET.predictionWindow}
                  submittedBucket={submittedBucket}
                  activeMatchId={liveMatchMeta.id}
                  onSelectMatch={handleSelectMatch}
                  viewState={viewState}
                  onRetry={() => setViewState("ready")}
                />
              </div>
            ) : desktopTab === "leaderboard" ? (
              <div className="grid grid-cols-12 items-start gap-5">
                <div className="col-span-8">
                  <LeaderboardTable
                    entries={MOCK_DATASET.leaderboard}
                    currentUser={currentUser}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                  />
                </div>
                <aside className="col-span-4 space-y-5 lg:sticky lg:top-[72px]">
                  <PredictionPanel
                    windowInfo={MOCK_DATASET.predictionWindow}
                    submittedBucket={submittedBucket}
                    onSubmit={handlePredictionSubmit}
                    currentUser={currentUser}
                    onRequestSignIn={() => setAuthModalOpen(true)}
                    connectionState={connectionState}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                    overrideStatus={predictionOverride}
                  />
                  <CommentaryFeed
                    balls={displayedBalls}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                    limit={4}
                  />
                </aside>
              </div>
            ) : (
              <div className="grid grid-cols-12 items-start gap-5">
                {/* Main Broadcast Column (8 cols) */}
                <div className="col-span-8 space-y-5">
                  <RecentOvers
                    overs={recentOvers}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                  />
                  <PlayerStats
                    innings={selectedInningsSummary}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                  />
                  <BallTimeline
                    balls={displayedBalls}
                    filter={ballFilter}
                    onFilterChange={setBallFilter}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                  />
                </div>

                {/* Sticky Right Rail (4 cols) */}
                <aside
                  aria-label="Predictions and fan interaction"
                  className="col-span-4 space-y-5 lg:sticky lg:top-[72px]"
                >
                  <PredictionPanel
                    windowInfo={MOCK_DATASET.predictionWindow}
                    submittedBucket={submittedBucket}
                    onSubmit={handlePredictionSubmit}
                    currentUser={currentUser}
                    onRequestSignIn={() => setAuthModalOpen(true)}
                    connectionState={connectionState}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                    overrideStatus={predictionOverride}
                  />

                  {/* Tabbed Community Dock — pastel tone follows active tab */}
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
                          entries={MOCK_DATASET.leaderboard}
                          currentUser={currentUser}
                          viewState={viewState}
                          onRetry={() => setViewState("ready")}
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
                          messages={chatMessages}
                          onSendMessage={handleSendChat}
                          currentUser={currentUser}
                          onRequestSignIn={() => setAuthModalOpen(true)}
                          connectionState={connectionState}
                          viewState={viewState}
                          onRetry={() => setViewState("ready")}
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
                          quickPrompts={MOCK_DATASET.quickAskPrompts}
                          askCatalog={MOCK_DATASET.askCatalog}
                          lastSeq={lastSeq}
                          currentUser={currentUser}
                          onRequestSignIn={() => setAuthModalOpen(true)}
                          connectionState={connectionState}
                          viewState={viewState}
                          onRetry={() => setViewState("ready")}
                          embedded
                        />
                      </div>
                    )}
                  </Card>

                  <CommentaryFeed
                    balls={displayedBalls}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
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
                liveMatchMeta={liveMatchMeta}
                currentInnings={currentInningsSummary}
                balls={displayedBalls}
                predictionWindow={MOCK_DATASET.predictionWindow}
                submittedBucket={submittedBucket}
                activeMatchId={liveMatchMeta.id}
                onSelectMatch={handleSelectMatch}
                viewState={viewState}
                onRetry={() => setViewState("ready")}
              />
            )}

            {mobileTab === "feed" && mobileShowLiveDetail && (
              <>
                <RecentOvers
                  overs={recentOvers}
                  viewState={viewState}
                  onRetry={() => setViewState("ready")}
                  compact
                />
                {/* One-handed prediction access inside active mobile live feed */}
                <PredictionPanel
                  windowInfo={MOCK_DATASET.predictionWindow}
                  submittedBucket={submittedBucket}
                  onSubmit={handlePredictionSubmit}
                  currentUser={currentUser}
                  onRequestSignIn={() => setAuthModalOpen(true)}
                  connectionState={connectionState}
                  viewState={viewState}
                  onRetry={() => setViewState("ready")}
                  overrideStatus={predictionOverride}
                  compact
                />
                <BallTimeline
                  balls={displayedBalls}
                  filter={ballFilter}
                  onFilterChange={setBallFilter}
                  viewState={viewState}
                  onRetry={() => setViewState("ready")}
                />
              </>
            )}

            {mobileTab === "scorecard" && (
              <>
                <PlayerStats
                  innings={selectedInningsSummary}
                  viewState={viewState}
                  onRetry={() => setViewState("ready")}
                  defaultFull
                />
                <RecentOvers
                  overs={recentOvers}
                  viewState={viewState}
                  onRetry={() => setViewState("ready")}
                  compact
                />
                <CommentaryFeed
                  balls={displayedBalls}
                  viewState={viewState}
                  onRetry={() => setViewState("ready")}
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
                    { value: "chat", label: "Fan Chat", badge: chatMessages.length },
                    {
                      value: "leaderboard",
                      label: "Leaderboard",
                      badge: MOCK_DATASET.leaderboard.length,
                    },
                  ]}
                />
                {mobileFansSubTab === "chat" ? (
                  <FanChat
                    messages={chatMessages}
                    onSendMessage={handleSendChat}
                    currentUser={currentUser}
                    onRequestSignIn={() => setAuthModalOpen(true)}
                    connectionState={connectionState}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                  />
                ) : (
                  <LeaderboardTable
                    entries={MOCK_DATASET.leaderboard}
                    currentUser={currentUser}
                    viewState={viewState}
                    onRetry={() => setViewState("ready")}
                  />
                )}
              </>
            )}

            {mobileTab === "ask" && (
              <AskMatchPanel
                quickPrompts={MOCK_DATASET.quickAskPrompts}
                askCatalog={MOCK_DATASET.askCatalog}
                lastSeq={lastSeq}
                currentUser={currentUser}
                onRequestSignIn={() => setAuthModalOpen(true)}
                connectionState={connectionState}
                viewState={viewState}
                onRetry={() => setViewState("ready")}
              />
            )}
          </div>
        </div>
      </main>

      <footer className="hidden border-t border-border bg-surface py-4 lg:block">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between px-6 text-[11px] text-foreground-subtle">
          <span>Krikbuzz Live · Stage 3 Live Match Engine</span>
          <span className="font-mono text-foreground-muted">
            {isApiLive
              ? `Live API + WS mode · seq ${lastSeq}`
              : "Mock fallback mode · @krikbuzz/shared contracts"}
          </span>
        </div>
      </footer>

      <MobileTabBar value={mobileTab} onChange={handleMobileTabChange} />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        demoUser={MOCK_DATASET.demoUser}
        onSignIn={(user) => {
          setCurrentUser(user);
          setLiveAnnouncement(`Signed in as ${user.name}.`);
        }}
      />
    </div>
  );
}
