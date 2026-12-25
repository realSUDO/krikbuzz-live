import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { getBallChipClasses } from "@/components/match-centre/ball-style";
import type {
  RecentOverSummary,
  ViewState,
} from "@/components/match-centre/types";
import {
  ListSkeleton,
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import { cn } from "@/lib/utils";

export function RecentOvers({
  overs,
  viewState = "ready",
  onRetry,
  compact = false,
}: {
  overs: RecentOverSummary[];
  viewState?: ViewState;
  onRetry?: () => void;
  compact?: boolean;
}) {
  return (
    <Card>
      <CardHeader className={cn(compact ? "px-3.5 py-2.5" : "px-4 py-3")}>
        <CardTitle>Recent Overs</CardTitle>
        <span className="font-mono text-[11px] text-foreground-subtle tabular-nums">
          {overs.length > 0 ? `Overs ${overs[0].over}–${overs[overs.length - 1].over}` : "—"}
        </span>
      </CardHeader>

      <div className={cn(compact ? "p-3" : "p-4")}>
        {viewState === "loading" && <ListSkeleton rows={2} />}
        {viewState === "error" && (
          <SectionError
            title="Could not load recent overs"
            onRetry={onRetry}
          />
        )}
        {viewState === "empty" && (
          <SectionEmpty
            title="No completed overs yet"
            description="Ball outcome pills will populate here as deliveries are recorded."
          />
        )}

        {viewState === "ready" && overs.length > 0 && (
          <div
            className="kb-scroll flex gap-3 overflow-x-auto pb-1"
            role="list"
            aria-label="Recent overs breakdown"
          >
            {overs.map((over) => (
              <div
                key={`${over.innings}-${over.over}`}
                role="listitem"
                className={cn(
                  "flex min-w-max shrink-0 flex-col gap-2 rounded-md border px-3 py-2.5",
                  over.isCurrent
                    ? "border-lime-border bg-lime-soft/50"
                    : "border-border bg-surface-sunken"
                )}
              >
                <div className="flex items-center justify-between gap-4 text-[11px] tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "font-mono font-semibold uppercase tracking-wide",
                        over.isCurrent ? "text-lime" : "text-foreground-muted"
                      )}
                    >
                      OV {over.over}
                    </span>
                    <span className="text-foreground-subtle">{over.bowler}</span>
                  </div>
                  <span className="font-mono font-semibold text-foreground">
                    {over.totalRuns}
                    {over.wickets > 0 && (
                      <span className="ml-1 text-wicket">
                        /{over.wickets}w
                      </span>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {over.balls.map((ball) => (
                    <span
                      key={ball.seq}
                      title={`seq #${ball.seq}`}
                      className={cn(
                        "inline-flex h-6 min-w-6 items-center justify-center rounded-sm border px-1 font-mono text-[11px] tabular-nums",
                        getBallChipClasses(ball)
                      )}
                    >
                      {ball.label}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
