"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { IconChevronDown } from "@/components/ui/icons";
import { StretchPill } from "@/components/ui/stretch-pill";
import { EASE_OUT_EXPO, SPRING_POP } from "@/lib/motion";
import {
  getBallAriaDescription,
  getBallChipClasses,
  getBallExtraTag,
  getBallFallbackLine,
} from "@/components/match-centre/ball-style";
import { CommentaryLine } from "@/components/match-centre/commentary-feed";
import {
  ListSkeleton,
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import type {
  BallDetail,
  BallFilter,
  ViewState,
} from "@/components/match-centre/types";
import { cn } from "@/lib/utils";

const FILTERS: Array<{ value: BallFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "boundaries", label: "4s/6s" },
  { value: "wickets", label: "W" },
];

const INITIAL_OVERS_SHOWN = 4;
const OVERS_PAGE_SIZE = 6;
const INITIAL_FILTERED_SHOWN = 20;

function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[parts.length - 1] || fullName;
}

type OverGroup = {
  key: string;
  innings: number;
  over: number;
  bowler: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  scoreRuns: number;
  scoreWickets: number;
  isComplete: boolean;
  balls: BallDetail[];
};

function buildOverGroups(balls: BallDetail[]): OverGroup[] {
  const map = new Map<string, OverGroup>();
  for (const ball of balls) {
    const key = `${ball.innings}:${ball.over}`;
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        innings: ball.innings,
        over: ball.over,
        bowler: ball.bowler,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        scoreRuns: ball.score.runs,
        scoreWickets: ball.score.wickets,
        isComplete: false,
        balls: [],
      };
      map.set(key, group);
    }
    group.runs += ball.totalRuns;
    if (ball.isWicket) group.wickets += 1;
    if (ball.isLegal) group.legalBalls += 1;
    group.scoreRuns = ball.score.runs;
    group.scoreWickets = ball.score.wickets;
    group.isComplete = group.legalBalls >= 6;
    group.balls.push(ball);
  }

  return [...map.values()]
    .sort((a, b) =>
      a.innings !== b.innings ? b.innings - a.innings : b.over - a.over
    )
    .map((group) => ({
      ...group,
      balls: [...group.balls].reverse(),
    }));
}

function BallRow({
  ball,
  showBowler,
  animateEntrance = false,
}: {
  ball: BallDetail;
  showBowler: boolean;
  animateEntrance?: boolean;
}) {
  const isSix = ball.batterRuns === 6 && !ball.isWicket;
  const isFour = ball.batterRuns === 4 && !ball.isWicket;
  const isBoundary = isFour || isSix;
  const extraTag =
    ball.extraType === "bye" || ball.extraType === "leg_bye"
      ? getBallExtraTag(ball)
      : null;

  const leadName = showBowler
    ? `${shortName(ball.bowler)} to ${shortName(ball.batter)}`
    : shortName(ball.batter);

  return (
    <motion.article
      initial={animateEntrance ? { opacity: 0, y: -8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
      className={cn(
        "flex items-start gap-3 px-4 py-3.5",
        ball.isWicket && "bg-wicket-soft/75"
      )}
    >
      {/* Left: outcome chip first (F-pattern anchor for instant vertical scanning) */}
      <motion.span
        initial={
          animateEntrance && (ball.isWicket || isBoundary)
            ? { scale: 0.65 }
            : false
        }
        animate={{ scale: 1 }}
        transition={SPRING_POP}
        aria-label={getBallAriaDescription(ball)}
        className={cn(
          "mt-[1px] inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] leading-none tabular-nums",
          getBallChipClasses(ball)
        )}
      >
        {ball.displayLabel}
      </motion.span>

      {/* Middle: inline batter + concise commentary line (straight left edge) */}
      <div className="min-w-0 flex-1 pt-[1px]">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <CommentaryLine
            commentary={ball.commentary}
            fallbackText={getBallFallbackLine(ball)}
            leadName={leadName}
            isWicket={ball.isWicket}
            isBoundary={isBoundary}
          />
          {ball.isWicket && ball.wicketType && (
            <span className="font-mono text-[10px] font-bold uppercase tracking-wide text-wicket">
              {ball.wicketType.replace("_", " ")}
            </span>
          )}
          {extraTag && (
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-foreground-subtle">
              ({extraTag})
            </span>
          )}
        </div>
      </div>

      {/* Right: quiet over.ball metadata */}
      <span className="w-8 shrink-0 pt-[3px] text-right font-mono text-[11.5px] font-medium text-foreground-subtle tabular-nums">
        {Math.max(0, ball.over - 1)}.{ball.ballInOver}
      </span>
    </motion.article>
  );
}

export function BallTimeline({
  balls,
  filter,
  onFilterChange,
  viewState = "ready",
  onRetry,
}: {
  balls: BallDetail[];
  filter: BallFilter;
  onFilterChange: (next: BallFilter) => void;
  viewState?: ViewState;
  onRetry?: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [visibleOversCount, setVisibleOversCount] = useState(INITIAL_OVERS_SHOWN);
  const [visibleFilteredCount, setVisibleFilteredCount] = useState(
    INITIAL_FILTERED_SHOWN
  );
  const [initialSeqs] = useState<Set<number>>(
    () => new Set(balls.map((b) => b.seq))
  );
  const filterGroupRef = useRef<HTMLDivElement | null>(null);

  const latestBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const overGroups = useMemo(() => buildOverGroups(balls), [balls]);
  const visibleGroups = overGroups.slice(0, visibleOversCount);
  const remainingOvers = Math.max(0, overGroups.length - visibleGroups.length);

  const reversedFiltered = useMemo(
    () =>
      [...balls].reverse().filter((ball) => {
        if (filter === "boundaries") return ball.batterRuns >= 4;
        if (filter === "wickets") return ball.isWicket;
        return true;
      }),
    [balls, filter]
  );
  const visibleFiltered = reversedFiltered.slice(0, visibleFilteredCount);
  const remainingFiltered = Math.max(
    0,
    reversedFiltered.length - visibleFiltered.length
  );

  return (
    <Card tone="periwinkle" className="overflow-hidden">
      {/* Single-row header that never wraps on 390px */}
      <div
        className={cn(
          "flex items-center justify-between gap-2 px-4 py-3",
          !collapsed && "border-b border-hairline"
        )}
      >
        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-foreground">
          Commentary
        </h2>

        <div className="flex shrink-0 items-center gap-1.5">
          <AnimatePresence initial={false}>
            {collapsed && latestBall && (
              <motion.span
                key="latest-ball-preview"
                initial={{ opacity: 0, scale: 0.85, x: 6 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.85, x: 6 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="inline-flex items-center gap-1.5 lg:hidden"
              >
                <span className="font-mono text-[11px] text-foreground-subtle tabular-nums">
                  {Math.max(0, latestBall.over - 1)}.{latestBall.ballInOver}
                </span>
                <span
                  className={cn(
                    "inline-flex h-5 min-w-5 items-center justify-center rounded-full border px-1 font-mono text-[10px] leading-none tabular-nums",
                    getBallChipClasses(latestBall)
                  )}
                >
                  {latestBall.displayLabel}
                </span>
              </motion.span>
            )}
          </AnimatePresence>

          <div
            ref={filterGroupRef}
            role="group"
            aria-label="Filter deliveries"
            className={cn(
              "relative shrink-0 items-center gap-0.5 rounded-lg bg-surface-sunken p-0.5",
              collapsed ? "hidden lg:inline-flex" : "inline-flex"
            )}
          >
            <StretchPill
              containerRef={filterGroupRef}
              activeSelector='[aria-pressed="true"]'
              activeKey={filter}
              className={cn(
                "rounded-md shadow-xs transition-colors",
                filter === "wickets" ? "bg-wicket" : "bg-surface"
              )}
            />
            {FILTERS.map((f) => {
              const active = filter === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onFilterChange(f.value)}
                  className={cn(
                    "relative z-10 rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors",
                    active && f.value === "wickets"
                      ? "text-white"
                      : active
                        ? "text-foreground"
                        : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Mobile/PWA expand-collapse toggle */}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-expanded={!collapsed}
            aria-controls="ball-commentary-body"
            aria-label={collapsed ? "Expand commentary" : "Collapse commentary"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface-sunken text-foreground-muted transition-colors hover:text-foreground lg:hidden"
          >
            <IconChevronDown
              size={14}
              className={cn(
                "transition-transform duration-200",
                !collapsed && "rotate-180"
              )}
            />
          </button>
        </div>
      </div>

      <motion.div
        id="ball-commentary-body"
        initial={false}
        animate={
          collapsed
            ? { height: 0, opacity: 0 }
            : { height: "auto", opacity: 1 }
        }
        transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
        className={cn(
          "overflow-hidden lg:!h-auto lg:!opacity-100",
          collapsed && "pointer-events-none lg:pointer-events-auto"
        )}
      >
        <div className="kb-scroll max-h-[54dvh] overflow-y-auto overscroll-contain lg:max-h-[620px]">
        {viewState === "loading" && (
          <div className="p-4">
            <ListSkeleton rows={6} />
          </div>
        )}
        {viewState === "error" && (
          <div className="p-4">
            <SectionError
              title="Delivery feed unavailable"
              description="Could not fetch sequenced balls. Reconnect will catch up automatically."
              onRetry={onRetry}
            />
          </div>
        )}
        {(viewState === "empty" || (viewState === "ready" && balls.length === 0)) && (
          <div className="p-4">
            <SectionEmpty
              title="Waiting for first delivery"
              description="Each ball appears here in order with live AI commentary once play begins."
            />
          </div>
        )}

        {viewState === "ready" && balls.length > 0 && filter !== "all" && reversedFiltered.length === 0 && (
          <div className="p-4">
            <SectionEmpty
              title={`No ${filter === "wickets" ? "wickets" : "boundaries"} yet`}
              description="Switch back to All to view the full delivery feed."
              actionLabel="Show all"
              onAction={() => onFilterChange("all")}
            />
          </div>
        )}

        {viewState === "ready" && filter === "all" && visibleGroups.length > 0 && (
          <>
            <div aria-label="Ball by ball delivery timeline">
              {visibleGroups.map((group) => (
                <section key={group.key} aria-label={`Over ${group.over}`}>
                  <div
                    className={cn(
                      "sticky top-0 z-10 flex items-center justify-between gap-3 border-y border-hairline px-4 py-2.5 text-[11.5px] tabular-nums",
                      group.isComplete
                        ? "bg-surface-sunken"
                        : "bg-surface-elevated"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "shrink-0 text-[11px] font-bold uppercase tracking-[0.05em]",
                          group.isComplete ? "text-foreground-muted" : "text-lime"
                        )}
                      >
                        {group.isComplete
                          ? `End of Over ${group.over}`
                          : `Over ${group.over}`}
                      </span>
                      <span aria-hidden="true" className="text-foreground-subtle">·</span>
                      <span className="truncate font-medium text-foreground">
                        {shortName(group.bowler)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 font-mono text-[11.5px] font-semibold tabular-nums">
                      <span className="text-foreground-muted">
                        {group.runs} {group.runs === 1 ? "run" : "runs"}
                        {group.wickets > 0 && (
                          <span className="ml-1.5 text-wicket">{group.wickets}w</span>
                        )}
                      </span>
                      <span className="text-foreground">
                        {group.scoreRuns}/{group.scoreWickets}
                      </span>
                    </div>
                  </div>

                  <ol className="divide-y divide-hairline">
                    {group.balls.map((ball) => (
                      <li key={ball.seq}>
                        <BallRow
                          ball={ball}
                          showBowler={false}
                          animateEntrance={!initialSeqs.has(ball.seq)}
                        />
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>

            {remainingOvers > 0 && (
              <div className="border-t border-hairline px-3 py-2.5 text-center sm:px-4">
                <button
                  type="button"
                  onClick={() =>
                    setVisibleOversCount((prev) => prev + OVERS_PAGE_SIZE)
                  }
                  className="w-full rounded-lg bg-surface-sunken px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-elevated sm:w-auto"
                >
                  Show earlier overs ({remainingOvers} more)
                </button>
              </div>
            )}
          </>
        )}

        {viewState === "ready" && filter !== "all" && visibleFiltered.length > 0 && (
          <>
            <ol
              aria-label={`Filtered ${filter} deliveries`}
              className="divide-y divide-hairline"
            >
              {visibleFiltered.map((ball) => (
                <li key={ball.seq}>
                  <BallRow
                    ball={ball}
                    showBowler
                    animateEntrance={!initialSeqs.has(ball.seq)}
                  />
                </li>
              ))}
            </ol>

            {remainingFiltered > 0 && (
              <div className="border-t border-hairline px-3 py-2.5 text-center sm:px-4">
                <button
                  type="button"
                  onClick={() =>
                    setVisibleFilteredCount((prev) => prev + INITIAL_FILTERED_SHOWN)
                  }
                  className="w-full rounded-lg bg-surface-sunken px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-elevated sm:w-auto"
                >
                  Show more ({remainingFiltered} left)
                </button>
              </div>
            )}
          </>
        )}
        </div>
      </motion.div>
    </Card>
  );
}
