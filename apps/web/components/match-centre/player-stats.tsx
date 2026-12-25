"use client";

import { useState } from "react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SegmentedTabs } from "@/components/ui/tabs";
import {
  ListSkeleton,
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import type {
  InningsSummary,
  ViewState,
} from "@/components/match-centre/types";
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
    <Card>
      <CardHeader className="flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <CardTitle>
            {innings.battingTeam.code} Scorecard
          </CardTitle>
          <Badge variant="neutral" className="font-mono tabular-nums">
            {innings.score.runs}/{innings.score.wickets} ({innings.score.overs})
          </Badge>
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
              className="rounded-sm border border-border-strong px-2 py-1 text-[11px] font-medium text-foreground-muted transition-colors hover:bg-surface-elevated hover:text-foreground"
            >
              {expanded ? "Compact" : "Full"}
            </button>
          )}
        </div>
      </CardHeader>

      <div className="p-0">
        {viewState === "loading" && (
          <div className="p-4">
            <ListSkeleton rows={4} />
          </div>
        )}
        {viewState === "error" && (
          <div className="p-4">
            <SectionError
              title="Scorecard unavailable"
              onRetry={onRetry}
            />
          </div>
        )}
        {viewState === "empty" && (
          <div className="p-4">
            <SectionEmpty
              title="No player stats yet"
              description="Batting and bowling tables update once deliveries are committed."
            />
          </div>
        )}

        {viewState === "ready" && view === "batting" && (
          <div
            role="tabpanel"
            id="stats-panel-batting"
            aria-labelledby="stats-tab-batting"
            className="kb-scroll overflow-x-auto"
          >
            <table className="w-full min-w-[340px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border bg-surface-sunken text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-subtle">
                  <th scope="col" className="px-4 py-2.5">
                    Batter
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right">
                    R
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right">
                    B
                  </th>
                  <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">
                    4s
                  </th>
                  <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">
                    6s
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    SR
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {visibleBatters.map((batter) => {
                  const active = batter.isStriker || batter.isNonStriker;
                  return (
                    <tr
                      key={batter.id}
                      className={cn(
                        "transition-colors hover:bg-surface-elevated/60",
                        active && "bg-lime-soft/25"
                      )}
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              "font-medium",
                              active ? "text-foreground" : "text-foreground/90"
                            )}
                          >
                            {batter.name}
                            {batter.isStriker ? "*" : ""}
                          </span>
                          {batter.isStriker && (
                            <span className="h-1.5 w-1.5 rounded-full bg-lime" aria-label="striker" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-foreground-subtle">
                          {batter.dismissal}
                        </p>
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-sm font-semibold text-foreground">
                        {batter.runs}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-foreground-muted">
                        {batter.balls}
                      </td>
                      <td className="hidden px-2 py-2.5 text-right font-mono text-foreground-muted sm:table-cell">
                        {batter.fours}
                      </td>
                      <td className="hidden px-2 py-2.5 text-right font-mono text-foreground-muted sm:table-cell">
                        {batter.sixes}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-foreground-muted">
                        {formatStrikeRate(batter.runs, batter.balls)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface-sunken px-4 py-2 text-[11px] text-foreground-muted tabular-nums">
              <span>
                Extras{" "}
                <strong className="font-mono text-foreground">
                  {innings.extras.total}
                </strong>{" "}
                (wd {innings.extras.wide}, nb {innings.extras.noBall}, b{" "}
                {innings.extras.bye}, lb {innings.extras.legBye})
              </span>
              <span className="font-mono text-foreground">
                Total {innings.score.runs}/{innings.score.wickets} ({innings.score.overs} ov)
              </span>
            </div>
          </div>
        )}

        {viewState === "ready" && view === "bowling" && (
          <div
            role="tabpanel"
            id="stats-panel-bowling"
            aria-labelledby="stats-tab-bowling"
            className="kb-scroll overflow-x-auto"
          >
            <table className="w-full min-w-[340px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border bg-surface-sunken text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-subtle">
                  <th scope="col" className="px-4 py-2.5">
                    Bowler
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right">
                    O
                  </th>
                  <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">
                    M
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right">
                    R
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right">
                    W
                  </th>
                  <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">
                    Dots
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Econ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {visibleBowlers.map((bowler) => (
                  <tr
                    key={bowler.id}
                    className={cn(
                      "transition-colors hover:bg-surface-elevated/60",
                      bowler.isCurrent && "bg-lime-soft/25"
                    )}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-foreground">
                          {bowler.name}
                        </span>
                        {bowler.isCurrent && (
                          <span className="rounded-sm bg-lime-soft px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-lime">
                            Spell
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-foreground-muted">
                      {bowler.overs}
                    </td>
                    <td className="hidden px-2 py-2.5 text-right font-mono text-foreground-muted sm:table-cell">
                      {bowler.maidens}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-foreground-muted">
                      {bowler.runs}
                    </td>
                    <td
                      className={cn(
                        "px-2 py-2.5 text-right font-mono text-sm font-semibold",
                        bowler.wickets > 0 ? "text-wicket" : "text-foreground"
                      )}
                    >
                      {bowler.wickets}
                    </td>
                    <td className="hidden px-2 py-2.5 text-right font-mono text-foreground-muted sm:table-cell">
                      {bowler.dots}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-foreground">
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
