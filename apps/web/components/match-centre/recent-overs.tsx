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
    <Card tone="sky">
      <CardHeader className={cn(compact ? "px-3.5 pt-3 pb-2" : undefined)}>
        <CardTitle>Recent Overs</CardTitle>
        <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground-muted shadow-xs tabular-nums">
          {overs.length > 0
            ? `Overs ${overs[0].over}–${overs[overs.length - 1].over}`
            : "—"}
        </span>
      </CardHeader>

      <div className={cn(compact ? "px-3 pb-3" : "px-4 pb-4")}>
        {viewState === "loading" && (
          <div className="rounded-xl bg-surface p-3 shadow-xs">
            <ListSkeleton rows={2} />
          </div>
        )}
        {viewState === "error" && (
          <SectionError title="Could not load recent overs" onRetry={onRetry} />
        )}
        {(viewState === "empty" || (viewState === "ready" && overs.length === 0)) && (
          <SectionEmpty
            title="No completed overs yet"
            description="Ball outcome pills populate here as deliveries are recorded."
          />
        )}

        {viewState === "ready" && overs.length > 0 && (
          <div
            className="kb-scroll flex gap-2.5 overflow-x-auto pb-1"
            role="list"
            aria-label="Recent overs breakdown"
          >
            {overs.map((over) => (
              <div
                key={`${over.innings}-${over.over}`}
                role="listitem"
                className={cn(
                  "flex min-w-max shrink-0 flex-col gap-2 rounded-xl bg-surface px-3.5 py-2.5 shadow-xs",
                  over.isCurrent && "ring-2 ring-lime/35"
                )}
              >
                <div className="flex items-center justify-between gap-4 text-[11px] tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "font-mono text-xs font-black uppercase",
                        over.isCurrent ? "text-lime" : "text-foreground-muted"
                      )}
                    >
                      OV {over.over}
                    </span>
                    <span className="text-foreground-subtle">{over.bowler}</span>
                  </div>
                  <span className="font-mono font-bold text-foreground">
                    {over.totalRuns}
                    {over.wickets > 0 && (
                      <span className="ml-1 text-wicket">/{over.wickets}w</span>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {over.balls.map((ball) => (
                    <span
                      key={ball.seq}
                      className={cn(
                        "inline-flex h-7 min-w-7 items-center justify-center rounded-lg border px-1 font-mono text-[11px] font-bold tabular-nums",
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
