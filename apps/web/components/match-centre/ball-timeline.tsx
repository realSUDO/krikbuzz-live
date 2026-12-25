import { Badge } from "@/components/ui/badge";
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
    <Card>
      <CardHeader className="flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <CardTitle>Ball-by-Ball &amp; Commentary</CardTitle>
          <Badge variant="neutral" className="font-mono tabular-nums">
            {balls.length} balls
          </Badge>
        </div>

        <div
          role="group"
          aria-label="Filter deliveries"
          className="inline-flex items-center gap-1"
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
                  "rounded-sm border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors",
                  active && f.value === "wickets"
                    ? "border-wicket-border bg-wicket-soft text-wicket"
                    : active
                      ? "border-lime-border bg-lime-soft text-lime"
                      : "border-border bg-surface-sunken text-foreground-muted hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <div className="p-0">
        {viewState === "loading" && (
          <div className="p-4">
            <ListSkeleton rows={6} />
          </div>
        )}
        {viewState === "error" && (
          <div className="p-4">
            <SectionError
              title="Delivery feed unavailable"
              description="Could not fetch sequenced balls. Reconnect will replay from your last received sequence number."
              onRetry={onRetry}
            />
          </div>
        )}
        {viewState === "empty" && (
          <div className="p-4">
            <SectionEmpty
              title="Waiting for first delivery"
              description="Each committed ball appears here in strict sequence order with grounded AI commentary."
            />
          </div>
        )}

        {viewState === "ready" && filtered.length === 0 && (
          <div className="p-4">
            <SectionEmpty
              title={`No ${filter} in recent deliveries`}
              description="Switch back to All Balls to view the complete delivery sequence."
              actionLabel="Show all balls"
              onAction={() => onFilterChange("all")}
            />
          </div>
        )}

        {viewState === "ready" && filtered.length > 0 && (
          <ol
            aria-label="Ball by ball delivery timeline"
            className="divide-y divide-border/80"
          >
            {filtered.map((ball, index) => {
              const prevBall = filtered[index - 1];
              const showOverHeader =
                filter === "all" && (!prevBall || prevBall.over !== ball.over);

              return (
                <li
                  key={ball.seq}
                  className={cn(
                    "transition-colors hover:bg-surface-elevated/45",
                    ball.isWicket && "bg-wicket-soft/30"
                  )}
                >
                  {showOverHeader && (
                    <div className="flex items-center justify-between border-b border-border/60 bg-surface-sunken px-4 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-foreground-subtle tabular-nums">
                      <span>Over {ball.over}</span>
                      <span className="font-mono text-foreground-muted">
                        {ball.bowler} · {ball.score.runs}/{ball.score.wickets}
                      </span>
                    </div>
                  )}

                  <article className="flex gap-3 px-4 py-3 sm:gap-4">
                    {/* Over.Ball & Outcome Chip */}
                    <div className="flex w-11 shrink-0 flex-col items-center gap-1.5">
                      <span className="font-mono text-[11px] font-medium text-foreground-muted tabular-nums">
                        {ball.over - 1}.{ball.ballInOver}
                      </span>
                      <span
                        aria-label={getBallAriaDescription(ball)}
                        className={cn(
                          "inline-flex h-7 min-w-8 items-center justify-center rounded-sm border px-1.5 font-mono text-xs tabular-nums",
                          getBallChipClasses(ball)
                        )}
                      >
                        {ball.displayLabel}
                      </span>
                    </div>

                    {/* Delivery Details & AI Commentary */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <p className="text-xs font-medium text-foreground">
                          <span>{ball.bowler}</span>
                          <span className="mx-1.5 text-foreground-subtle">to</span>
                          <span>{ball.batter}</span>
                          {ball.isWicket && ball.wicketType && (
                            <span className="ml-2 rounded-sm bg-wicket-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-wicket">
                              {ball.wicketType.replace("_", " ")}
                            </span>
                          )}
                          {!ball.isLegal && (
                            <span className="ml-2 rounded-sm bg-lime-soft px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-lime">
                              {ball.extraType === "no_ball" ? "No Ball" : "Wide"}
                            </span>
                          )}
                        </p>

                        <div className="flex items-center gap-2 font-mono text-[11px] text-foreground-subtle tabular-nums">
                          <span>seq #{ball.seq}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatClockTime(ball.createdAt)}</span>
                        </div>
                      </div>

                      <div className="mt-1.5">
                        <CommentaryLine
                          commentary={ball.commentary}
                          isWicket={ball.isWicket}
                        />
                      </div>

                      <div className="mt-1.5 flex items-center gap-3 text-[11px] text-foreground-subtle tabular-nums">
                        <span>
                          Score:{" "}
                          <strong className="font-mono font-medium text-foreground-muted">
                            {ball.score.runs}/{ball.score.wickets}
                          </strong>
                        </span>
                        <span>
                          CRR{" "}
                          <strong className="font-mono font-medium text-foreground-muted">
                            {ball.score.runRate.toFixed(2)}
                          </strong>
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
