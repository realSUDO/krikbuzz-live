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
  { value: "all", label: "All" },
  { value: "boundaries", label: "4s & 6s" },
  { value: "wickets", label: "Wickets" },
];

type OverGroupSummary = {
  innings: number;
  over: number;
  bowler: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  scoreRuns: number;
  scoreWickets: number;
  isComplete: boolean;
};

function computeOverSummaries(balls: BallDetail[]): Map<string, OverGroupSummary> {
  const map = new Map<string, OverGroupSummary>();
  for (const ball of balls) {
    const key = `${ball.innings}:${ball.over}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        innings: ball.innings,
        over: ball.over,
        bowler: ball.bowler,
        runs: ball.totalRuns,
        wickets: ball.isWicket ? 1 : 0,
        legalBalls: ball.isLegal ? 1 : 0,
        scoreRuns: ball.score.runs,
        scoreWickets: ball.score.wickets,
        isComplete: ball.isLegal && ball.ballInOver === 6,
      });
      continue;
    }
    existing.runs += ball.totalRuns;
    if (ball.isWicket) existing.wickets += 1;
    if (ball.isLegal) existing.legalBalls += 1;
    existing.scoreRuns = ball.score.runs;
    existing.scoreWickets = ball.score.wickets;
    existing.isComplete = existing.legalBalls >= 6;
  }
  return map;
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
  const overSummaries = computeOverSummaries(balls);
  const reversed = [...balls].reverse();
  const filtered = reversed.filter((ball) => {
    if (filter === "boundaries") return ball.batterRuns >= 4;
    if (filter === "wickets") return ball.isWicket;
    return true;
  });

  return (
    <Card tone="sky" className="overflow-hidden">
      <CardHeader className="flex-wrap gap-2.5">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3.5 w-1 rounded-full bg-lime" />
          <CardTitle>Ball-by-Ball Commentary</CardTitle>
          <span className="font-mono text-[11px] font-medium text-foreground-subtle tabular-nums">
            {balls.length}
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter deliveries"
          className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface-elevated p-0.5"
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
                  "rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors",
                  active && f.value === "wickets"
                    ? "bg-wicket text-white"
                    : active
                      ? "bg-surface text-foreground shadow-xs"
                      : "text-foreground-muted hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </CardHeader>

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

      {viewState === "ready" && balls.length > 0 && filtered.length === 0 && (
        <div className="p-4">
          <SectionEmpty
            title={`No ${filter} in recent deliveries`}
            description="Switch back to All to view the complete delivery sequence."
            actionLabel="Show all balls"
            onAction={() => onFilterChange("all")}
          />
        </div>
      )}

      {viewState === "ready" && filtered.length > 0 && (
        <ol
          aria-label="Ball by ball delivery timeline"
          className="divide-y divide-hairline"
        >
          {filtered.map((ball, index) => {
            const prevBall = filtered[index - 1];
            const showOverBanner =
              filter === "all" &&
              (!prevBall ||
                prevBall.innings !== ball.innings ||
                prevBall.over !== ball.over);
            const overSummary = overSummaries.get(`${ball.innings}:${ball.over}`);

            return (
              <li key={ball.seq}>
                {showOverBanner && overSummary && (
                    <div
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-2 border-y border-hairline px-4 py-2 text-[11px] tabular-nums",
                      index === 0 ? "border-t-0" : "",
                      overSummary.isComplete
                        ? "bg-foreground/[0.04]"
                        : "bg-lime-soft/55"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "text-[11px] font-bold uppercase tracking-[0.06em]",
                          overSummary.isComplete ? "text-foreground" : "text-lime"
                        )}
                      >
                        {overSummary.isComplete
                          ? `End of Over ${overSummary.over}`
                          : `Over ${overSummary.over}`}
                      </span>
                      <span className="text-foreground-muted">
                        {overSummary.bowler}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono font-semibold text-foreground">
                      <span>
                        {overSummary.runs} {overSummary.runs === 1 ? "run" : "runs"}
                        {overSummary.wickets > 0 && (
                          <span className="ml-1 text-wicket">
                            · {overSummary.wickets} wkt
                          </span>
                        )}
                      </span>
                      <span className="text-foreground-muted">
                        {overSummary.scoreRuns}/{overSummary.scoreWickets}
                      </span>
                    </div>
                  </div>
                )}

                <article
                  className={cn(
                    "flex gap-3 px-4 py-3 sm:gap-3.5",
                    ball.isWicket ? "bg-pastel-rose" : "bg-transparent"
                  )}
                >
                  <div className="flex w-10 shrink-0 flex-col items-center gap-1">
                    <span className="font-mono text-[11px] font-medium text-foreground-subtle tabular-nums">
                      {ball.over - 1}.{ball.ballInOver}
                    </span>
                    <span
                      aria-label={getBallAriaDescription(ball)}
                      className={cn(
                        "inline-flex h-7 min-w-7 items-center justify-center rounded-md border px-1 font-mono text-xs tabular-nums",
                        getBallChipClasses(ball)
                      )}
                    >
                      {ball.displayLabel}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                      <p className="text-xs font-semibold text-foreground">
                        <span>{ball.bowler}</span>
                        <span className="mx-1 font-normal text-foreground-subtle">
                          to
                        </span>
                        <span>{ball.batter}</span>
                        {ball.isWicket && ball.wicketType && (
                          <span className="ml-2 font-mono text-[10px] font-bold uppercase text-wicket">
                            {ball.wicketType.replace("_", " ")}
                          </span>
                        )}
                        {!ball.isLegal && (
                          <span className="ml-2 font-mono text-[10px] font-bold uppercase text-lime">
                            {ball.extraType === "no_ball" ? "No Ball" : "Wide"}
                          </span>
                        )}
                      </p>

                      <span className="font-mono text-[10px] text-foreground-subtle tabular-nums">
                        {formatClockTime(ball.createdAt)}
                      </span>
                    </div>

                    <div className="mt-1">
                      <CommentaryLine
                        commentary={ball.commentary}
                        isWicket={ball.isWicket}
                      />
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
