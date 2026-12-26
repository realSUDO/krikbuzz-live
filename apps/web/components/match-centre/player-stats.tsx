"use client";

import { useState } from "react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedTabs } from "@/components/ui/tabs";
import {
  ListSkeleton,
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import type { InningsSummary, ViewState } from "@/components/match-centre/types";
import { cn, formatEconomy, formatStrikeRate } from "@/lib/utils";

type StatsView = "batting" | "bowling";

export function PlayerStats({
  innings,
  viewState = "ready",
  onRetry,
  defaultFull = false,
}: {
  innings: InningsSummary;
  viewState?: ViewState;
  onRetry?: () => void;
  defaultFull?: boolean;
}) {
  const [view, setView] = useState<StatsView>("batting");
  const [expanded, setExpanded] = useState(defaultFull);

  const visibleBatters = expanded
    ? innings.batters
    : innings.batters.filter((b) => b.isStriker || b.isNonStriker || !b.isOut).length > 0
      ? innings.batters.filter((b) => b.isStriker || b.isNonStriker || !b.isOut)
      : innings.batters.slice(0, 3);

  const visibleBowlers = expanded ? innings.bowlers : innings.bowlers.slice(0, 3);

  return (
    <Card tone="periwinkle">
      <CardHeader className="flex-wrap gap-2.5">
        <div className="flex items-center gap-2">
          <CardTitle>{innings.battingTeam.name} Scorecard</CardTitle>
          <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground tabular-nums shadow-xs">
            {innings.score.runs}/{innings.score.wickets} ({innings.score.overs})
          </span>
        </div>

        <div className="flex items-center gap-2">
          <SegmentedTabs<StatsView>
            idPrefix="stats"
            ariaLabel="Player statistics section"
            size="sm"
            value={view}
            onChange={setView}
            items={[
              { value: "batting", label: "Batting" },
              { value: "bowling", label: "Bowling" },
            ]}
          />
          {!defaultFull && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="rounded-full bg-surface px-3 py-1.5 text-[11px] font-bold text-lime shadow-xs transition-colors hover:bg-lime-soft"
            >
              {expanded ? "Compact" : "Full"}
            </button>
          )}
        </div>
      </CardHeader>

      <div className="space-y-3 px-4 pb-4">
        {viewState === "loading" && (
          <div className="rounded-xl bg-surface p-3.5 shadow-xs">
            <ListSkeleton rows={4} />
          </div>
        )}
        {viewState === "error" && (
          <SectionError title="Scorecard unavailable" onRetry={onRetry} />
        )}
        {viewState === "empty" && (
          <SectionEmpty
            title="No player stats yet"
            description="Batting and bowling tables update once deliveries are committed."
          />
        )}

        {viewState === "ready" && view === "batting" && visibleBatters.length === 0 && (
          <SectionEmpty
            title="No batting stats yet"
            description="Batting figures appear once the first ball is bowled."
          />
        )}

        {viewState === "ready" && view === "batting" && visibleBatters.length > 0 && (
          <>
            <div
              role="tabpanel"
              id="stats-panel-batting"
              aria-labelledby="stats-tab-batting"
              className="kb-scroll overflow-x-auto rounded-xl bg-surface shadow-xs"
            >
              <table className="w-full min-w-[320px] border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    <th scope="col" className="px-4 py-2.5">Batter</th>
                    <th scope="col" className="px-2 py-2.5 text-right">R</th>
                    <th scope="col" className="px-2 py-2.5 text-right">B</th>
                    <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">4s</th>
                    <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">6s</th>
                    <th scope="col" className="px-4 py-2.5 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {visibleBatters.map((batter) => {
                    const active = batter.isStriker || batter.isNonStriker;
                    return (
                      <tr
                        key={batter.id}
                        className={cn(
                          "transition-colors hover:bg-surface-sunken",
                          active && "bg-pastel-sky/45"
                        )}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "font-semibold",
                                active ? "text-foreground" : "text-foreground/85"
                              )}
                            >
                              {batter.name}
                              {batter.isStriker ? "*" : ""}
                            </span>
                            {batter.isStriker && (
                              <span
                                className="h-2 w-2 rounded-full bg-live"
                                aria-label="striker"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-foreground-subtle">
                            {batter.dismissal}
                          </p>
                        </td>
                        <td className="px-2 py-3 text-right font-mono text-sm font-black text-foreground">
                          {batter.runs}
                        </td>
                        <td className="px-2 py-3 text-right font-mono text-foreground-muted">
                          {batter.balls}
                        </td>
                        <td className="hidden px-2 py-3 text-right font-mono text-foreground-muted sm:table-cell">
                          {batter.fours}
                        </td>
                        <td className="hidden px-2 py-3 text-right font-mono text-foreground-muted sm:table-cell">
                          {batter.sixes}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-foreground-muted">
                          {formatStrikeRate(batter.runs, batter.balls)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* White pill footer matching MatchFeed status line */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-full bg-surface px-4 py-2 text-[11px] shadow-xs tabular-nums">
              <span className="text-foreground-muted">
                Extras{" "}
                <strong className="font-mono font-bold text-foreground">
                  {innings.extras.total}
                </strong>{" "}
                (wd {innings.extras.wide}, nb {innings.extras.noBall}, b{" "}
                {innings.extras.bye}, lb {innings.extras.legBye})
              </span>
              <span className="font-mono font-bold text-lime">
                Total {innings.score.runs}/{innings.score.wickets} ({innings.score.overs})
              </span>
            </div>

            {innings.fallOfWickets && innings.fallOfWickets.length > 0 && (
              <div className="rounded-xl bg-surface px-4 py-2.5 text-[11px] shadow-xs">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                  Fall of Wickets
                </p>
                <p className="leading-relaxed text-foreground-muted tabular-nums">
                  {innings.fallOfWickets
                    .map(
                      (w) =>
                        `${w.wicketNumber}-${w.score} (${w.batterName}, ${w.overs} ov)`
                    )
                    .join("  ·  ")}
                </p>
              </div>
            )}
          </>
        )}

        {viewState === "ready" && view === "bowling" && visibleBowlers.length === 0 && (
          <SectionEmpty
            title="No bowling stats yet"
            description="Bowling figures appear once the first ball is bowled."
          />
        )}

        {viewState === "ready" && view === "bowling" && visibleBowlers.length > 0 && (
          <div
            role="tabpanel"
            id="stats-panel-bowling"
            aria-labelledby="stats-tab-bowling"
            className="kb-scroll overflow-x-auto rounded-xl bg-surface shadow-xs"
          >
            <table className="w-full min-w-[320px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                  <th scope="col" className="px-4 py-2.5">Bowler</th>
                  <th scope="col" className="px-2 py-2.5 text-right">O</th>
                  <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">M</th>
                  <th scope="col" className="px-2 py-2.5 text-right">R</th>
                  <th scope="col" className="px-2 py-2.5 text-right">W</th>
                  <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">Dots</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {visibleBowlers.map((bowler) => (
                  <tr
                    key={bowler.id}
                    className={cn(
                      "transition-colors hover:bg-surface-sunken",
                      bowler.isCurrent && "bg-pastel-sky/45"
                    )}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {bowler.name}
                        </span>
                        {bowler.isCurrent && (
                          <span className="rounded-full bg-pastel-mint px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-live">
                            Bowling
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-3 text-right font-mono text-foreground-muted">
                      {bowler.overs}
                    </td>
                    <td className="hidden px-2 py-3 text-right font-mono text-foreground-muted sm:table-cell">
                      {bowler.maidens}
                    </td>
                    <td className="px-2 py-3 text-right font-mono text-foreground-muted">
                      {bowler.runs}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-3 text-right font-mono text-sm font-black",
                        bowler.wickets > 0 ? "text-wicket" : "text-foreground"
                      )}
                    >
                      {bowler.wickets}
                    </td>
                    <td className="hidden px-2 py-3 text-right font-mono text-foreground-muted sm:table-cell">
                      {bowler.dots}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-foreground">
                      {formatEconomy(bowler.runs, bowler.legalBalls)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}
