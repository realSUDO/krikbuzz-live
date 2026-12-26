import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getBallAriaDescription,
  getBallChipClasses,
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
import { cn, formatClockTime } from "@/lib/utils";

const FILTERS: Array<{ value: BallFilter; label: string }> = [
  { value: "all", label: "All Balls" },
  { value: "boundaries", label: "4s & 6s" },
  { value: "wickets", label: "Wickets" },
];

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
  const reversed = [...balls].reverse();
  const filtered = reversed.filter((ball) => {
    if (filter === "boundaries") return ball.batterRuns >= 4;
    if (filter === "wickets") return ball.isWicket;
    return true;
  });

  return (
    <Card tone="sky" className="bg-pastel-sky/75">
      <CardHeader className="flex-wrap gap-2.5">
        <div className="flex items-center gap-2">
          <CardTitle>Ball-by-Ball &amp; Commentary</CardTitle>
          <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground-muted shadow-xs tabular-nums">
            {balls.length}
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter deliveries"
          className="inline-flex items-center gap-1 rounded-full bg-surface p-1 shadow-xs"
        >
          {FILTERS.map((f) => {
            const active = filter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(f.value)}
                className={cn(
                  "rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap transition-colors",
                  active && f.value === "wickets"
                    ? "bg-wicket text-white"
                    : active
                      ? "bg-lime text-lime-foreground"
                      : "text-foreground-muted hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <div className="px-4 pb-4">
        {viewState === "loading" && (
          <div className="rounded-xl bg-surface p-3.5 shadow-xs">
            <ListSkeleton rows={6} />
          </div>
        )}
        {viewState === "error" && (
          <SectionError
            title="Delivery feed unavailable"
            description="Could not fetch sequenced balls. Reconnect will replay from last received sequence."
            onRetry={onRetry}
          />
        )}
        {viewState === "empty" && (
          <SectionEmpty
            title="Waiting for first delivery"
            description="Each ball appears here in strict sequence order with AI commentary."
          />
        )}

        {viewState === "ready" && balls.length === 0 && (
          <SectionEmpty
            title="Waiting for first delivery"
            description="Each ball appears here in order with live AI commentary once play begins."
          />
        )}

        {viewState === "ready" && balls.length > 0 && filtered.length === 0 && (
          <SectionEmpty
            title={`No ${filter} in recent deliveries`}
            description="Switch back to All Balls to view the complete delivery sequence."
            actionLabel="Show all balls"
            onAction={() => onFilterChange("all")}
          />
        )}

        {viewState === "ready" && filtered.length > 0 && (
          <ol aria-label="Ball by ball delivery timeline" className="space-y-2.5">
            {filtered.map((ball, index) => {
              const prevBall = filtered[index - 1];
              const showOverHeader =
                filter === "all" && (!prevBall || prevBall.over !== ball.over);

              return (
                <li key={ball.seq} className="space-y-2">
                  {showOverHeader && (
                    <div className="flex items-center justify-between rounded-full bg-surface/80 px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-foreground-muted tabular-nums">
                      <span>Over {ball.over}</span>
                      <span className="font-mono text-foreground">
                        {ball.bowler} · {ball.score.runs}/{ball.score.wickets}
                      </span>
                    </div>
                  )}

                  <article
                    className={cn(
                      "flex gap-3 rounded-xl px-3.5 py-3 shadow-xs sm:gap-4",
                      ball.isWicket
                        ? "bg-pastel-rose ring-1 ring-wicket-border"
                        : "bg-surface"
                    )}
                  >
                    <div className="flex w-11 shrink-0 flex-col items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-foreground-muted tabular-nums">
                        {ball.over - 1}.{ball.ballInOver}
                      </span>
                      <span
                        aria-label={getBallAriaDescription(ball)}
                        className={cn(
                          "inline-flex h-7 min-w-8 items-center justify-center rounded-lg border px-1.5 font-mono text-xs tabular-nums",
                          getBallChipClasses(ball)
                        )}
                      >
                        {ball.displayLabel}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <p className="text-xs font-bold text-foreground">
                          <span>{ball.bowler}</span>
                          <span className="mx-1.5 font-normal text-foreground-subtle">
                            to
                          </span>
                          <span>{ball.batter}</span>
                          {ball.isWicket && ball.wicketType && (
                            <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-wicket">
                              {ball.wicketType.replace("_", " ")}
                            </span>
                          )}
                          {!ball.isLegal && (
                            <span className="ml-2 rounded-full bg-pastel-sky px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lime">
                              {ball.extraType === "no_ball" ? "No Ball" : "Wide"}
                            </span>
                          )}
                        </p>

                        <div className="flex items-center gap-1.5 font-mono text-[10px] text-foreground-subtle tabular-nums">
                          <span>{formatClockTime(ball.createdAt)}</span>
                        </div>
                      </div>

                      <div className="mt-1.5">
                        <CommentaryLine
                          commentary={ball.commentary}
                          isWicket={ball.isWicket}
                        />
                      </div>

                      <div className="mt-2 flex items-center gap-2 text-[11px] tabular-nums">
                        <span className="rounded-full bg-surface-sunken px-2 py-0.5 font-mono font-semibold text-foreground-muted">
                          {ball.score.runs}/{ball.score.wickets}
                        </span>
                        <span className="font-mono text-foreground-subtle">
                          CRR {ball.score.runRate.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Card>
  );
}
