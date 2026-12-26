"use client";

import { useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { SegmentedTabs } from "@/components/ui/tabs";
import { TeamFlag } from "@/components/ui/team-flag";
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
  embedded = false,
}: {
  innings: InningsSummary;
  viewState?: ViewState;
  onRetry?: () => void;
  defaultFull?: boolean;
  embedded?: boolean;
}) {
  const [view, setView] = useState<StatsView>("batting");
  const [expanded, setExpanded] = useState(defaultFull);

  const visibleBatters = expanded
    ? innings.batters
    : innings.batters.filter((b) => b.isStriker || b.isNonStriker || !b.isOut)
          .length > 0
      ? innings.batters.filter((b) => b.isStriker || b.isNonStriker || !b.isOut)
      : innings.batters.slice(0, 3);

  const visibleBowlers = expanded
    ? innings.bowlers
    : innings.bowlers.slice(0, 4);

  const idPrefix = embedded ? "stats-inline" : "stats";

  const headerContent = (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-foreground/[0.08] px-4 py-2.5">
      <div className="flex items-center gap-2">
        {embedded ? (
          <h3 className="inline-flex items-center gap-2 text-[13px] font-bold tracking-tight text-foreground">
            <TeamFlag
              code={innings.battingTeam.code}
              name={innings.battingTeam.name}
              size="xs"
            />
            Scorecard
          </h3>
        ) : (
          <div className="flex items-center gap-2">
            <TeamFlag
              code={innings.battingTeam.code}
              name={innings.battingTeam.name}
              size="sm"
            />
            <CardTitle>{innings.battingTeam.name} Scorecard</CardTitle>
          </div>
        )}
        <span className="font-mono text-[11px] font-bold text-foreground-muted tabular-nums">
          {innings.score.runs}/{innings.score.wickets} ({innings.score.overs})
        </span>
      </div>

      <div className="flex items-center gap-2">
        <SegmentedTabs<StatsView>
          idPrefix={idPrefix}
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
            className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground-muted transition-colors hover:border-border-strong hover:text-foreground"
          >
            {expanded ? "Compact" : "Full"}
          </button>
        )}
      </div>
    </div>
  );

  const body = (
    <>
      {headerContent}

      {viewState === "loading" && (
        <div className="p-4">
          <ListSkeleton rows={4} />
        </div>
      )}
      {viewState === "error" && (
        <div className="p-4">
          <SectionError title="Scorecard unavailable" onRetry={onRetry} />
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

      {viewState === "ready" &&
        view === "batting" &&
        visibleBatters.length === 0 && (
          <div className="p-4">
            <SectionEmpty
              title="No batting stats yet"
              description="Batting figures appear once the first ball is bowled."
            />
          </div>
        )}

      {viewState === "ready" &&
        view === "batting" &&
        visibleBatters.length > 0 && (
          <div
            role="tabpanel"
            id={`${idPrefix}-panel-batting`}
            aria-labelledby={`${idPrefix}-tab-batting`}
          >
            <div className="kb-scroll overflow-x-auto">
              <table className="w-full min-w-[320px] border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-foreground/[0.08] bg-foreground/[0.025] text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    <th scope="col" className="px-4 py-2">Batter</th>
                    <th scope="col" className="px-2 py-2 text-right">R</th>
                    <th scope="col" className="px-2 py-2 text-right">B</th>
                    <th scope="col" className="hidden px-2 py-2 text-right sm:table-cell">4s</th>
                    <th scope="col" className="hidden px-2 py-2 text-right sm:table-cell">6s</th>
                    <th scope="col" className="px-4 py-2 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-foreground/[0.07]">
                  {visibleBatters.map((batter) => {
                    const active = batter.isStriker || batter.isNonStriker;
                    return (
                      <tr
                        key={batter.id}
                        className={cn(
                          "transition-colors hover:bg-surface-sunken/80",
                          active && "bg-lime-soft/35"
                        )}
                      >
                        <td className="px-4 py-2.5">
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
                                className="h-1.5 w-1.5 rounded-full bg-live"
                                aria-label="striker"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-foreground-subtle">
                            {batter.dismissal}
                          </p>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[13px] font-bold text-foreground">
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
            </div>

            {/* Flat hairline footer: Extras, Partnership, Fall of Wickets */}
            <div className="divide-y divide-foreground/[0.08] border-t border-foreground/[0.08] bg-foreground/[0.02] text-[11px] tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <span className="text-foreground-muted">
                  Extras{" "}
                  <strong className="font-mono text-foreground">
                    {innings.extras.total}
                  </strong>{" "}
                  (wd {innings.extras.wide}, nb {innings.extras.noBall}, b{" "}
                  {innings.extras.bye}, lb {innings.extras.legBye})
                </span>
                <span className="font-mono font-bold text-foreground">
                  Total {innings.score.runs}/{innings.score.wickets} ({innings.score.overs})
                </span>
              </div>

              {innings.currentPartnership && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                  <span className="text-foreground-muted">
                    Partnership:{" "}
                    <strong className="font-medium text-foreground">
                      {innings.currentPartnership.batter1Name} &amp;{" "}
                      {innings.currentPartnership.batter2Name}
                    </strong>
                  </span>
                  <span className="font-mono font-bold text-foreground">
                    {innings.currentPartnership.runs} ({innings.currentPartnership.balls})
                  </span>
                </div>
              )}

              {innings.fallOfWickets && innings.fallOfWickets.length > 0 && (
                <div className="px-4 py-2.5">
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                    Fall of Wickets
                  </p>
                  <p className="leading-relaxed text-foreground-muted">
                    {innings.fallOfWickets
                      .map(
                        (w) =>
                          `${w.wicketNumber}-${w.score} (${w.batterName}, ${w.overs} ov)`
                      )
                      .join(" · ")}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

      {viewState === "ready" &&
        view === "bowling" &&
        visibleBowlers.length === 0 && (
          <div className="p-4">
            <SectionEmpty
              title="No bowling stats yet"
              description="Bowling figures appear once the first ball is bowled."
            />
          </div>
        )}

      {viewState === "ready" &&
        view === "bowling" &&
        visibleBowlers.length > 0 && (
          <div
            role="tabpanel"
            id={`${idPrefix}-panel-bowling`}
            aria-labelledby={`${idPrefix}-tab-bowling`}
            className="kb-scroll overflow-x-auto"
          >
            <table className="w-full min-w-[320px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-foreground/[0.08] bg-foreground/[0.025] text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                  <th scope="col" className="px-4 py-2">Bowler</th>
                  <th scope="col" className="px-2 py-2 text-right">O</th>
                  <th scope="col" className="hidden px-2 py-2 text-right sm:table-cell">M</th>
                  <th scope="col" className="px-2 py-2 text-right">R</th>
                  <th scope="col" className="px-2 py-2 text-right">W</th>
                  <th scope="col" className="hidden px-2 py-2 text-right sm:table-cell">Dots</th>
                  <th scope="col" className="px-4 py-2 text-right">Econ</th>
                </tr>
              </thead>
                <tbody className="divide-y divide-foreground/[0.07]">
                  {visibleBowlers.map((bowler) => (
                  <tr
                    key={bowler.id}
                    className={cn(
                      "transition-colors hover:bg-surface-sunken/80",
                      bowler.isCurrent && "bg-lime-soft/35"
                    )}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {bowler.name}
                        </span>
                        {bowler.isCurrent && (
                          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-live">
                            Bowling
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
                        "px-2 py-2.5 text-right font-mono text-[13px] font-bold",
                        bowler.wickets > 0 ? "text-wicket" : "text-foreground"
                      )}
                    >
                      {bowler.wickets}
                    </td>
                    <td className="hidden px-2 py-2.5 text-right font-mono text-foreground-muted sm:table-cell">
                      {bowler.dots}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-foreground">
                      {formatEconomy(bowler.runs, bowler.legalBalls)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </>
  );

  if (embedded) return body;

  return (
    <Card tone="periwinkle" className="overflow-hidden">
      {body}
    </Card>
  );
}
