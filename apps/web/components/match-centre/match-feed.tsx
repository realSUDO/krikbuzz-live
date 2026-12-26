"use client";

import Image from "next/image";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TeamFlag } from "@/components/ui/team-flag";
import { getBallChipClasses } from "@/components/match-centre/ball-style";
import { getMatchThumbnailSrc } from "@/lib/match-media";
import {
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import type {
  BallDetail,
  InningsSummary,
  MatchCardSummary,
  MatchFeedFormat,
  MatchFeedStatus,
  MatchMeta,
  PredictionWindow,
  ViewState,
} from "@/components/match-centre/types";
import { cn, formatRunRate } from "@/lib/utils";
import type { PredictionBucket } from "@krikbuzz/shared";

type Filter = "all" | "live" | MatchFeedFormat;

function StatusBadge({
  status,
  time,
}: {
  status: MatchFeedStatus;
  time?: string;
}) {
  if (status === "live") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-live-soft px-3 py-0.5 text-[11px] font-bold text-live">
        <span className="h-1.5 w-1.5 rounded-full bg-live animate-pulse" />
        LIVE
      </span>
    );
  }
  if (status === "upcoming") {
    return (
      <span className="shrink-0 rounded-full bg-surface px-3 py-0.5 text-[11px] font-semibold text-foreground-muted">
        {time ?? "Upcoming"}
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full bg-surface px-3 py-0.5 text-[11px] font-semibold text-lime">
      Result
    </span>
  );
}

function MatchCardSkeleton() {
  return (
    <div className="flex w-full flex-col gap-3 rounded-2xl bg-surface-elevated p-4">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-40" />
        <Skeleton className="h-5 w-14 rounded-full" />
      </div>
      <div className="space-y-3 rounded-xl bg-surface p-3.5">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-5 w-16" />
        </div>
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-5 w-14" />
        </div>
      </div>
      <Skeleton className="h-8 w-full rounded-full" />
    </div>
  );
}

const CARD_PASTEL_BY_INDEX = [
  "bg-pastel-sky border-pastel-sky-border",
  "bg-pastel-peach border-pastel-peach-border",
  "bg-pastel-mint border-pastel-mint-border",
  "bg-pastel-butter border-pastel-butter-border",
  "bg-pastel-periwinkle border-pastel-periwinkle-border",
] as const;

function MatchCardItem({
  match,
  isActive,
  onSelect,
  cardTone,
}: {
  match: MatchCardSummary;
  isActive: boolean;
  onSelect?: (matchId: string) => void;
  cardTone?: string;
}) {
  const interactive = Boolean(match.isInteractive && onSelect);
  const thumbSrc = getMatchThumbnailSrc(match.venue);

  const cardBody = (
    <>
      {/* Stadium Thumbnail Header with subtle bottom scrim */}
      <div className="relative h-28 w-full overflow-hidden bg-surface-elevated">
        <Image
          src={thumbSrc}
          alt={match.venue ? `${match.venue} stadium` : `${match.team1.name} vs ${match.team2.name}`}
          fill
          sizes="(min-width: 1280px) 320px, (min-width: 640px) 50vw, 100vw"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/10"
        />

        <div className="absolute inset-x-3 top-2.5 flex items-center justify-between gap-2">
          <span className="rounded-md bg-black/50 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-white backdrop-blur-xs">
            {match.format}
          </span>
          <StatusBadge status={match.status} time={match.time} />
        </div>

        <p className="absolute inset-x-3 bottom-2 truncate text-[11px] font-medium text-white/90">
          {match.venue || match.series}
        </p>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        {/* Team rows with proper 3:2 country flags */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <TeamFlag
                code={match.team1.code}
                name={match.team1.name}
                size="md"
              />
              <span
                className={cn(
                  "truncate text-sm font-semibold",
                  match.team2Batting ? "text-foreground-muted" : "text-foreground"
                )}
              >
                {match.team1.name}
              </span>
            </div>
            {match.team1Score ? (
              <span
                className={cn(
                  "shrink-0 font-mono text-sm tabular-nums",
                  match.team2Batting
                    ? "text-foreground-muted"
                    : "font-bold text-foreground"
                )}
              >
                {match.team1Score}
              </span>
            ) : match.status === "upcoming" ? null : (
              <span className="shrink-0 text-xs text-foreground-subtle">
                Yet to bat
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <TeamFlag
                code={match.team2.code}
                name={match.team2.name}
                size="md"
              />
              <span
                className={cn(
                  "truncate text-sm font-semibold",
                  match.team2Batting ? "text-foreground" : "text-foreground-muted"
                )}
              >
                {match.team2.name}
              </span>
            </div>
            {match.team2Score ? (
              <span
                className={cn(
                  "shrink-0 font-mono leading-none tabular-nums",
                  match.team2Batting
                    ? "text-base font-black text-foreground"
                    : "text-sm font-bold text-foreground-muted"
                )}
              >
                {match.team2Score}
              </span>
            ) : match.status === "upcoming" ? (
              <span className="shrink-0 text-xs font-medium text-foreground-subtle">
                vs
              </span>
            ) : (
              <span className="shrink-0 text-xs text-foreground-subtle">
                Yet to bat
              </span>
            )}
          </div>
        </div>

        {/* Status footer */}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-hairline pt-2.5">
          <span
            className={cn(
              "truncate text-xs font-semibold leading-snug",
              match.status === "upcoming" ? "text-foreground-muted" : "text-lime"
            )}
          >
            {match.statusLine}
          </span>
          {interactive ? (
            <span className="shrink-0 text-[11px] font-semibold text-lime">
              {isActive ? "Watching →" : "Open →"}
            </span>
          ) : (
            match.crr && (
              <span className="shrink-0 font-mono text-[11px] text-foreground-subtle tabular-nums">
                {match.crr}
              </span>
            )
          )}
        </div>
      </div>
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        onClick={() => onSelect?.(match.id)}
        aria-current={isActive ? "true" : undefined}
        className={cn(
          "group flex h-full w-full flex-col overflow-hidden rounded-2xl border text-left transition-colors duration-150",
          cardTone ?? "bg-pastel-sky border-pastel-sky-border",
          isActive
            ? "ring-1 ring-lime-border shadow-xs"
            : "hover:border-border-strong"
        )}
      >
        {cardBody}
      </button>
    );
  }

  return (
    <article
      className={cn(
        "group flex h-full w-full flex-col overflow-hidden rounded-2xl border",
        cardTone ?? "bg-pastel-peach border-pastel-peach-border"
      )}
    >
      {cardBody}
    </article>
  );
}

/**
 * Compact desktop Multi-Match Ticker Strip displayed above the Live Match hero on lg+.
 */
export function MatchTickerStrip({
  matches,
  activeMatchId,
  onSelectMatch,
}: {
  matches: MatchCardSummary[];
  activeMatchId: string;
  onSelectMatch: (matchId: string) => void;
}) {
  return (
    <section aria-label="Match switcher strip" className="hidden lg:block">
      <div className="kb-scroll flex items-stretch gap-3 overflow-x-auto pb-1.5">
        {matches.map((match) => {
          const isActive = match.id === activeMatchId;
          const interactive = Boolean(match.isInteractive);
          const inner = (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
                  {match.format}
                </span>
                {match.status === "live" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-live-soft px-2 py-0.5 text-[9px] font-bold text-live">
                    <span className="h-1.5 w-1.5 rounded-full bg-live" />
                    LIVE
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-foreground-subtle">
                    {match.status === "upcoming" ? "Soon" : "Result"}
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-4 text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                  <TeamFlag code={match.team1.code} name={match.team1.name} size="xs" />
                  {match.team1.code}
                  <span className="font-normal text-foreground-subtle">vs</span>
                  {match.team2.code}
                  <TeamFlag code={match.team2.code} name={match.team2.name} size="xs" />
                </span>
                <span className="font-mono text-[11px] font-semibold text-foreground">
                  {match.team2Score ?? match.team1Score ?? match.time ?? "—"}
                </span>
              </div>

              <p className="mt-1 truncate text-[10px] font-medium text-foreground-muted">
                {match.statusLine}
              </p>
            </>
          );

          if (interactive) {
            return (
              <button
                key={match.id}
                type="button"
                onClick={() => onSelectMatch(match.id)}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "min-w-[225px] shrink-0 rounded-xl border bg-surface px-3.5 py-2.5 text-left transition-colors",
                  isActive
                    ? "border-lime-border"
                    : "border-border hover:border-border-strong"
                )}
              >
                {inner}
              </button>
            );
          }

          return (
            <div
              key={match.id}
              className="min-w-[215px] shrink-0 rounded-xl border border-border bg-surface px-3.5 py-2.5 opacity-90"
            >
              {inner}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Quick Check Pulse — what cricket fans scan in 2 seconds:
 * recent ball sequence, run-rate battle, active partnership, key moment, and quick prediction hook.
 */
function QuickCheckSection({
  match,
  innings,
  balls,
  predictionWindow,
  submittedBucket,
  onOpenLive,
}: {
  match: MatchMeta;
  innings: InningsSummary;
  balls: BallDetail[];
  predictionWindow: PredictionWindow;
  submittedBucket: PredictionBucket | null;
  onOpenLive?: () => void;
}) {
  const recentBalls = [...balls].slice(-10);
  const keyMoments = [...balls]
    .reverse()
    .filter((b) => b.isWicket || b.batterRuns >= 4)
    .slice(0, 4);

  const [cStr, rStr] = innings.score.overs.split(".");
  const legalBalls =
    (Number.parseInt(cStr ?? "0", 10) || 0) * 6 +
    (Number.parseInt(rStr ?? "0", 10) || 0);
  const ballsLeft = Math.max(0, match.maxOvers * 6 - legalBalls);
  const runsNeeded = Math.max(0, match.target - innings.score.runs);
  const rrr = ballsLeft > 0 ? runsNeeded / (ballsLeft / 6) : 0;

  const topBatter = [...innings.batters].sort((a, b) => b.runs - a.runs)[0];

  return (
    <section aria-label="Quick check match pulse" className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="text-sm font-bold tracking-tight text-foreground">
          Quick Check
        </h2>
        <span className="text-[11px] font-medium text-foreground-subtle">
          {innings.innings === 2 && match.status === "live"
            ? `${innings.battingTeam.code} chase snapshot`
            : `${innings.battingTeam.code} innings snapshot`}
        </span>
      </div>

      {/* Recent Balls Pulse Strip */}
      <div className="rounded-2xl border border-pastel-periwinkle-border bg-pastel-periwinkle p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-foreground">
            Last 10 Deliveries
          </span>
          {onOpenLive && (
            <button
              type="button"
              onClick={onOpenLive}
              className="text-[11px] font-semibold text-lime transition-colors hover:underline"
            >
              Full timeline →
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {recentBalls.map((ball) => (
            <span
              key={ball.seq}
              title={`Over ${ball.over - 1}.${ball.ballInOver}`}
              className={cn(
                "inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-md border px-1.5 font-mono text-xs font-bold tabular-nums",
                getBallChipClasses(ball)
              )}
            >
              {ball.displayLabel}
            </span>
          ))}
        </div>
      </div>

      {/* 2x2 / 4-col Quick Glance Grid */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="rounded-xl border border-pastel-sky-border bg-pastel-sky p-3 tabular-nums">
          <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
            Run Rate
          </p>
          <p className="mt-1 font-mono text-base font-black text-foreground">
            {formatRunRate(innings.score.runRate)}
          </p>
          <p className="text-[10px] font-semibold text-lime">
            {innings.innings === 2 && match.target > 0
              ? `RRR ${formatRunRate(rrr)}`
              : "1st innings"}
          </p>
        </div>

        <div className="rounded-xl border border-pastel-mint-border bg-pastel-mint p-3 tabular-nums">
          <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
            Partnership
          </p>
          <p className="mt-1 font-mono text-base font-black text-foreground">
            {match.currentPartnership ? (
              <>
                {match.currentPartnership.runs}
                <span className="ml-1 text-xs font-semibold text-foreground-subtle">
                  ({match.currentPartnership.balls})
                </span>
              </>
            ) : (
              "—"
            )}
          </p>
          <p className="truncate text-[10px] text-foreground-muted">
            {match.currentPartnership?.batter1Name &&
            match.currentPartnership?.batter2Name
              ? `${match.currentPartnership.batter1Name} · ${match.currentPartnership.batter2Name}`
              : "Waiting for play"}
          </p>
        </div>

        <div className="rounded-xl border border-pastel-butter-border bg-pastel-butter p-3 tabular-nums">
          <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
            Top Scorer
          </p>
          <p className="mt-1 font-mono text-base font-black text-foreground">
            {topBatter ? (
              <>
                {topBatter.runs}
                {!topBatter.isOut ? "*" : ""}
                <span className="ml-1 text-xs font-semibold text-foreground-subtle">
                  ({topBatter.balls})
                </span>
              </>
            ) : (
              "—"
            )}
          </p>
          <p className="truncate text-[10px] text-foreground-muted">
            {topBatter?.name ?? "No balls yet"}
          </p>
        </div>

        <div className="rounded-xl border border-pastel-rose-border bg-pastel-rose p-3 tabular-nums">
          <p className="text-[10px] font-bold uppercase tracking-wider text-wicket">
            Last Wicket
          </p>
          <p className="mt-1 truncate text-xs font-bold text-foreground">
            {match.lastWicket ?? "No wickets yet"}
          </p>
          <p className="truncate text-[10px] text-foreground-subtle">
            {innings.score.wickets} down in {innings.score.overs} ov
          </p>
        </div>
      </div>

      {/* Key Moments + Inline Predict Teaser */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
        <div className="rounded-xl border border-pastel-sky-border bg-pastel-sky p-3.5 md:col-span-8">
          <p className="mb-2 text-xs font-bold text-foreground">Key Moments</p>
          <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
            {keyMoments.map((m) => (
              <div
                key={m.seq}
                className="flex min-w-[155px] shrink-0 items-center gap-2.5 rounded-lg border border-border bg-surface-sunken px-2.5 py-2"
              >
                <span
                  className={cn(
                    "inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold",
                    getBallChipClasses(m)
                  )}
                >
                  {m.displayLabel}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-bold text-foreground">
                    {m.batter}
                  </p>
                  <p className="font-mono text-[10px] text-foreground-subtle tabular-nums">
                    {m.over - 1}.{m.ballInOver} ov · {m.score.runs}/{m.score.wickets}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenLive}
          className="flex flex-col justify-between gap-2 rounded-xl border border-pastel-peach-border bg-pastel-peach p-3.5 text-left transition-colors hover:border-lime-border md:col-span-4"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs font-bold text-foreground">
              Predict Over {predictionWindow.over}
            </span>
            <span className="font-mono text-[10px] font-bold text-lime">
              {submittedBucket ? `Locked ${submittedBucket}` : "Open"}
            </span>
          </div>
          <div className="flex w-full items-center justify-between border-t border-border pt-2 text-xs font-semibold text-foreground-muted">
            <span>0–5 · 6–10 · 11+</span>
            <span className="text-lime">Pick →</span>
          </div>
        </button>
      </div>
    </section>
  );
}

/* ─── Feed View (Live Above → Quick Check → All Matches Below) ───── */
export function MatchFeed({
  matches,
  liveMatchMeta,
  currentInnings,
  balls,
  predictionWindow,
  submittedBucket,
  activeMatchId,
  onSelectMatch,
  viewState = "ready",
  onRetry,
}: {
  matches: MatchCardSummary[];
  liveMatchMeta?: MatchMeta;
  currentInnings?: InningsSummary;
  balls?: BallDetail[];
  predictionWindow?: PredictionWindow;
  submittedBucket?: PredictionBucket | null;
  activeMatchId?: string;
  onSelectMatch?: (matchId: string) => void;
  viewState?: ViewState;
  onRetry?: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const liveMatches = matches.filter((m) => m.status === "live");
  const featuredMatches =
    liveMatches.length > 0
      ? liveMatches
      : activeMatchId
        ? matches.filter((m) => m.id === activeMatchId)
        : [];
  const otherMatches = matches.filter(
    (m) => !featuredMatches.some((fm) => fm.id === m.id)
  );

  const availableFormats = new Set(matches.map((m) => m.format));
  const filters: Array<{ id: Filter; label: string; pastel: string }> = [
    { id: "all", label: "All", pastel: "" },
    { id: "live", label: `Live (${liveMatches.length})`, pastel: "bg-live-soft" },
    ...(availableFormats.size > 1
      ? [
          ...(availableFormats.has("t20")
            ? [{ id: "t20" as const, label: "T20I", pastel: "bg-pastel-sky" }]
            : []),
          ...(availableFormats.has("odi")
            ? [{ id: "odi" as const, label: "ODI", pastel: "bg-pastel-periwinkle" }]
            : []),
          ...(availableFormats.has("test")
            ? [{ id: "test" as const, label: "Test", pastel: "bg-pastel-mint" }]
            : []),
        ]
      : []),
  ];

  const filteredMatches = (filter === "all" ? otherMatches : matches).filter((m) => {
    if (filter === "all") return true;
    if (filter === "live") return m.status === "live";
    return m.format === filter;
  });

  if (viewState === "loading") {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <MatchCardSkeleton />
          <MatchCardSkeleton />
        </div>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <MatchCardSkeleton key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (viewState === "error") {
    return (
      <SectionError
        title="Could not load feed"
        description="Unable to reach live match scores. Retry to refresh the feed."
        onRetry={onRetry}
      />
    );
  }

  if (viewState === "empty") {
    return (
      <SectionEmpty
        title="No matches scheduled right now"
        description="Live scores, quick checks, and upcoming fixtures will appear here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Live Matches Above (falls back to active match card when scheduled/completed) */}
      <section aria-label="Live matches" className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            {liveMatches.length > 0 && (
              <span className="h-2 w-2 rounded-full bg-live animate-pulse" aria-hidden="true" />
            )}
            <h2 className="text-sm font-bold tracking-tight text-foreground">
              {liveMatches.length > 0 ? "Live Now" : "Active Match"}
            </h2>
          </div>
          <span className="font-mono text-[11px] font-semibold text-foreground-subtle tabular-nums">
            {liveMatches.length > 0 ? `${liveMatches.length} active` : "Featured"}
          </span>
        </div>

        {featuredMatches.length === 0 ? (
          <SectionEmpty
            title="No match live right now"
            description="Open the active match below to follow live updates once play begins."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {featuredMatches.map((m) => (
              <MatchCardItem
                key={m.id}
                match={m}
                isActive={m.id === activeMatchId}
                onSelect={onSelectMatch}
              />
            ))}
          </div>
        )}
      </section>

      {/* 2. Quick Check Pulse (Recent Balls, Rates, Key Moments, Predict hook) */}
      {liveMatchMeta && currentInnings && balls && balls.length > 0 && predictionWindow && (
        <QuickCheckSection
          match={liveMatchMeta}
          innings={currentInnings}
          balls={balls}
          predictionWindow={predictionWindow}
          submittedBucket={submittedBucket ?? null}
          onOpenLive={
            onSelectMatch ? () => onSelectMatch(liveMatchMeta.id) : undefined
          }
        />
      )}

      {/* 3. All Matches Below */}
      <section aria-label="More matches" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <h2 className="text-sm font-bold tracking-tight text-foreground">
            {filter === "all" ? "Upcoming & Recent" : "Filtered Matches"}
          </h2>

          <div
            role="group"
            aria-label="Filter matches by format or status"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar"
          >
            {filters.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "shrink-0 rounded-full px-3.5 py-1 text-xs font-bold whitespace-nowrap transition-colors",
                    active
                      ? "bg-lime text-lime-foreground shadow-xs"
                      : f.pastel
                        ? `${f.pastel} text-foreground hover:opacity-90`
                        : "bg-surface-elevated text-foreground-muted hover:text-foreground"
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {filteredMatches.length === 0 ? (
          <SectionEmpty
            title="No matches in this category"
            description="Switch back to All to browse upcoming and completed fixtures."
            actionLabel="Show all matches"
            onAction={() => setFilter("all")}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {filteredMatches.map((m, idx) => (
              <MatchCardItem
                key={m.id}
                match={m}
                isActive={m.id === activeMatchId}
                onSelect={onSelectMatch}
                cardTone={CARD_PASTEL_BY_INDEX[(idx + 1) % CARD_PASTEL_BY_INDEX.length]}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
