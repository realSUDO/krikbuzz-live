"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { IconChevronDown } from "@/components/ui/icons";
import { PlayerStats } from "@/components/match-centre/player-stats";
import { getMatchThumbnailSrc } from "@/lib/match-media";
import { EASE_OUT_EXPO } from "@/lib/motion";
import type {
  ConnectionState,
  InningsSummary,
  MatchMeta,
  ViewState,
} from "@/components/match-centre/types";
import { ConnectionBadge } from "@/components/match-centre/connection-status";
import {
  cn,
  formatEconomy,
  formatRunRate,
  formatStrikeRate,
} from "@/lib/utils";

function parseLegalBalls(overs: string): number {
  const [completedStr, ballsStr] = overs.split(".");
  const completed = Number.parseInt(completedStr ?? "0", 10) || 0;
  const rem = Number.parseInt(ballsStr ?? "0", 10) || 0;
  return completed * 6 + rem;
}

export function Scoreboard({
  match,
  innings,
  connectionState,
  onToggleScorecard,
  scorecardExpanded = false,
  viewState = "ready",
  onRetry,
}: {
  match: MatchMeta;
  innings: InningsSummary;
  connectionState: ConnectionState;
  onToggleScorecard?: () => void;
  scorecardExpanded?: boolean;
  viewState?: ViewState;
  onRetry?: () => void;
}) {
  const isLiveChase =
    innings.innings === 2 && match.status === "live" && match.target > 0;
  const legalBallsBowled = parseLegalBalls(innings.score.overs);
  const maxLegalBalls = match.maxOvers * 6;
  const ballsRemaining = Math.max(0, maxLegalBalls - legalBallsBowled);
  const runsNeeded = Math.max(0, match.target - innings.score.runs);
  const requiredRate =
    ballsRemaining > 0 ? runsNeeded / (ballsRemaining / 6) : 0;
  const chasePercent =
    match.target > 0
      ? Math.min(100, Math.round((innings.score.runs / match.target) * 100))
      : 0;

  const striker = innings.batters.find((b) => b.isStriker);
  const nonStriker = innings.batters.find((b) => b.isNonStriker);
  const bowler = innings.bowlers.find((b) => b.isCurrent);

  const stadiumSrc = getMatchThumbnailSrc(match.venue);

  const content = (
    <>
      <div className="relative overflow-hidden p-3.5 sm:p-5">
        {/* Subtle ambient stadium backdrop faded from the right so text contrast stays crisp */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-[68%] overflow-hidden sm:w-[55%]"
          style={{
            WebkitMaskImage:
              "linear-gradient(to left, rgba(0,0,0,0.24), rgba(0,0,0,0.1) 52%, transparent)",
            maskImage:
              "linear-gradient(to left, rgba(0,0,0,0.24), rgba(0,0,0,0.1) 52%, transparent)",
          }}
        >
          <Image
            src={stadiumSrc}
            alt=""
            fill
            sizes="(min-width: 1024px) 520px, 280px"
            className="object-cover"
          />
        </div>

        <div className="relative flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          {/* Dominant Primary Score */}
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-widest text-foreground-muted">
                  {innings.battingTeam.name}
                </span>
                {match.status === "completed" ? (
                  <Badge variant="live" className="text-[10px] uppercase tracking-wider">
                    Final
                  </Badge>
                ) : match.status === "innings_break" ? (
                  <Badge variant="reconnecting" className="text-[10px] uppercase tracking-wider">
                    Innings Break
                  </Badge>
                ) : match.status === "scheduled" ? (
                  <Badge variant="neutral" className="text-[10px] uppercase tracking-wider">
                    Pre-Match
                  </Badge>
                ) : innings.innings === match.currentInnings ? (
                  <ConnectionBadge state={connectionState} compact />
                ) : (
                  <Badge variant="neutral" className="text-[10px] uppercase tracking-wider">
                    Innings Complete
                  </Badge>
                )}
              </div>

              {onToggleScorecard && (
                <button
                  type="button"
                  onClick={onToggleScorecard}
                  aria-expanded={scorecardExpanded}
                  aria-controls="live-mobile-scorecard-drawer"
                  aria-label={scorecardExpanded ? "Hide scorecard" : "Show scorecard"}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-foreground-muted transition-colors hover:bg-foreground/[0.06] hover:text-foreground lg:hidden"
                >
                  <IconChevronDown
                    size={16}
                    className={cn(
                      "transition-transform duration-200",
                      scorecardExpanded && "rotate-180"
                    )}
                  />
                </button>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 tabular-nums">
              <span
                aria-label={`${innings.battingTeam.name} score ${innings.score.runs} for ${innings.score.wickets}`}
                className="score-display inline-flex items-baseline text-[44px] font-bold leading-[0.95] text-foreground sm:text-[66px]"
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={`${innings.score.runs}-${innings.score.wickets}`}
                    initial={{ y: 8, opacity: 0.45 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -8, opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="inline-flex items-baseline"
                  >
                    {innings.score.runs}
                    <span className="mx-0.5 text-[34px] font-semibold text-foreground-subtle sm:text-[50px]">
                      /
                    </span>
                    {innings.score.wickets}
                  </motion.span>
                </AnimatePresence>
              </span>
              <span className="text-[14px] font-medium text-foreground-muted tabular-nums sm:text-base">
                ({innings.score.overs} ov)
              </span>
            </div>

            {/* Key match metrics — clean inline row */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
              <span>
                <span className="text-foreground-subtle">CRR </span>
                <span className="font-mono font-bold text-foreground">
                  {formatRunRate(innings.score.runRate)}
                </span>
              </span>
              {isLiveChase && (
                <>
                  <span>
                    <span className="text-foreground-subtle">RRR </span>
                    <span className="font-mono font-bold text-lime">
                      {formatRunRate(requiredRate)}
                    </span>
                  </span>
                  <span>
                    <span className="text-foreground-subtle">Target </span>
                    <span className="font-mono font-bold text-foreground">
                      {match.target}
                    </span>
                  </span>
                </>
              )}
              {match.currentPartnership && innings.innings === match.currentInnings && (
                <span>
                  <span className="text-foreground-subtle">P&apos;ship </span>
                  <span className="font-mono font-bold text-foreground">
                    {match.currentPartnership.runs}({match.currentPartnership.balls})
                  </span>
                </span>
              )}
              {innings.innings === 1 && match.status === "live" && (
                <span className="text-foreground-muted">
                  Proj{" "}
                  <span className="font-mono font-bold text-foreground">
                    {innings.score.overs !== "0.0"
                      ? Math.round(innings.score.runRate * match.maxOvers)
                      : "—"}
                  </span>
                </span>
              )}
              {innings.innings === 1 && match.status === "completed" && match.target > 0 && (
                <span className="text-foreground-muted">
                  Target set:{" "}
                  <span className="font-mono font-bold text-foreground">
                    {match.target}
                  </span>
                </span>
              )}
              {innings.innings === 1 && match.status === "scheduled" && (
                <span className="text-foreground-muted">
                  Waiting for the first delivery
                </span>
              )}
            </div>
          </div>

          {/* Right Status Callout: Result / Break / Live Chase Equation */}
          {match.status === "completed" && (
            <div className="border-t border-foreground/[0.08] pt-3 lg:min-w-[260px] lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-live">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-live" />
                Result
              </p>
              <p className="mt-1 text-base font-bold text-foreground">
                {match.resultSummary ?? "Match completed"}
              </p>
              {match.target > 0 && (
                <p className="mt-0.5 font-mono text-[11px] text-foreground-subtle tabular-nums">
                  Target was {match.target}
                </p>
              )}
            </div>
          )}

          {match.status === "innings_break" && (
            <div className="border-t border-foreground/[0.08] pt-3 lg:min-w-[260px] lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-six">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-six" />
                Innings Break
              </p>
              <p className="mt-1 text-sm font-bold text-foreground tabular-nums">
                {match.target > 0
                  ? `${match.teamB.code} need ${match.target} runs in ${match.maxOvers} overs`
                  : "Second innings begins shortly"}
              </p>
            </div>
          )}

          {isLiveChase && (
            <div className="border-t border-foreground/[0.08] pt-3 lg:min-w-[280px] lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              <div className="flex items-center justify-between gap-3 text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-lime">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-lime" />
                  Equation
                </span>
                <span className="font-mono text-foreground-subtle">
                  {chasePercent}% of {match.target}
                </span>
              </div>

              <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                {innings.battingTeam.code} need{" "}
                <span className="font-mono font-black text-lime">
                  {runsNeeded}
                </span>{" "}
                off{" "}
                <span className="font-mono font-black text-foreground">
                  {ballsRemaining}
                </span>{" "}
                balls
              </p>

              <div
                role="progressbar"
                aria-valuenow={chasePercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Chase progress toward target"
                className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated"
              >
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${chasePercent}%` }}
                  transition={{ type: "spring", stiffness: 180, damping: 28 }}
                  className="h-full rounded-full bg-lime"
                />
              </div>

              {match.lastWicket && (
                <p className="mt-1.5 truncate text-[11px] text-foreground-subtle">
                  Last wkt:{" "}
                  <span className="text-foreground-muted">{match.lastWicket}</span>
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Crease Strip — compact 2-up batters on mobile, 3-col on desktop */}
      {innings.innings === match.currentInnings &&
        (striker || nonStriker || bowler) && (
          <div className="grid grid-cols-2 divide-x divide-hairline border-t border-hairline bg-foreground/[0.025] sm:grid-cols-3">
            {striker && (
              <div className="flex items-center justify-between gap-1.5 px-3 py-2 text-xs tabular-nums sm:px-4 sm:py-2.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-label="On strike"
                    className="h-2 w-2 shrink-0 rounded-full bg-live"
                  />
                  <span className="truncate font-bold text-foreground">
                    <span className="sm:hidden">{striker.name.split(" ").pop()}*</span>
                    <span className="hidden sm:inline">{striker.name}*</span>
                  </span>
                </div>
                <div className="flex shrink-0 items-baseline gap-1.5">
                  <span className="font-mono text-[12.5px] font-bold text-foreground sm:text-[13px]">
                    {striker.runs}({striker.balls})
                  </span>
                  <span className="hidden font-mono text-[10px] text-foreground-subtle sm:inline">
                    SR {formatStrikeRate(striker.runs, striker.balls)}
                  </span>
                </div>
              </div>
            )}

            {nonStriker && (
              <div className="flex items-center justify-between gap-1.5 px-3 py-2 text-xs tabular-nums sm:px-4 sm:py-2.5">
                <span className="truncate font-medium text-foreground-muted">
                  <span className="sm:hidden">{nonStriker.name.split(" ").pop()}</span>
                  <span className="hidden sm:inline">{nonStriker.name}</span>
                </span>
                <div className="flex shrink-0 items-baseline gap-1.5">
                  <span className="font-mono text-[12.5px] font-semibold text-foreground sm:text-[13px]">
                    {nonStriker.runs}({nonStriker.balls})
                  </span>
                  <span className="hidden font-mono text-[10px] text-foreground-subtle sm:inline">
                    SR {formatStrikeRate(nonStriker.runs, nonStriker.balls)}
                  </span>
                </div>
              </div>
            )}

            {bowler && (
              <div className="col-span-2 flex items-center justify-between gap-2 border-t border-hairline px-3 py-1.5 text-xs tabular-nums sm:col-span-1 sm:border-t-0 sm:px-4 sm:py-2.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold uppercase text-foreground-subtle">
                    Bowl
                  </span>
                  <span className="truncate font-medium text-foreground">
                    {bowler.name}
                  </span>
                </div>
                <div className="flex shrink-0 items-baseline gap-1.5">
                  <span className="font-mono text-[12.5px] font-bold text-foreground sm:text-[13px]">
                    {bowler.wickets}-{bowler.runs}
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[10px] text-foreground-subtle"
                    )}
                  >
                    ({bowler.overs}) · {formatEconomy(bowler.runs, bowler.legalBalls)}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
    </>
  );

  if (!onToggleScorecard) {
    return (
      <Card tone="sky" className="overflow-hidden">
        {content}
      </Card>
    );
  }

  return (
    <Card tone="sky" className="overflow-hidden">
      {content}

      {/* Expands cleanly inside the same live match card on mobile via explicit Scorecard button */}
      <AnimatePresence initial={false}>
        {scorecardExpanded && (
          <motion.div
            id="live-mobile-scorecard-drawer"
            key="live-scorecard-drawer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="overflow-hidden border-t border-hairline lg:hidden"
          >
            <PlayerStats
              innings={innings}
              viewState={viewState}
              onRetry={onRetry}
              defaultFull
              embedded
            />
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
