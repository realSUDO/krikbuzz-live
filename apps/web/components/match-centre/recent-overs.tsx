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
      <CardHeader className={cn(compact ? "px-3.5 py-2.5" : undefined)}>
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3.5 w-1 rounded-full bg-lime" />
          <CardTitle>Recent Overs</CardTitle>
        </div>
        <span className="font-mono text-[11px] font-medium text-foreground-subtle tabular-nums">
          {overs.length === 0
            ? "—"
            : overs.length === 1
              ? `Over ${overs[0].over}`
              : `Overs ${overs[0].over}–${overs[overs.length - 1].over}`}
        </span>
      </CardHeader>

      <div className={cn(compact ? "p-3" : "p-4")}>
        {viewState === "loading" && <ListSkeleton rows={2} />}
        {viewState === "error" && (
          <SectionError title="Could not load recent overs" onRetry={onRetry} />
        )}
        {(viewState === "empty" ||
          (viewState === "ready" && overs.length === 0)) && (
          <SectionEmpty
            title="No overs yet"
            description="Ball outcome pills appear here once play starts."
            className="py-6"
          />
        )}

        {viewState === "ready" && overs.length > 0 && (
          <div
            className="kb-scroll flex gap-2 overflow-x-auto pb-1"
            role="list"
            aria-label="Recent overs breakdown"
          >
            {overs.map((over) => (
              <div
                key={`${over.innings}-${over.over}`}
                role="listitem"
                className={cn(
                  "flex min-w-max shrink-0 flex-col gap-1.5 rounded-xl border px-3 py-2",
                  over.isCurrent
                    ? "border-lime-border bg-foreground/[0.04]"
                    : "border-foreground/[0.08] bg-foreground/[0.015]"
                )}
              >
                <div className="flex items-center justify-between gap-4 text-[11px] tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "font-mono text-[11px] font-bold uppercase",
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
                      <span className="ml-0.5 text-wicket">/{over.wickets}w</span>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {over.balls.map((ball) => (
                    <span
                      key={ball.seq}
                      className={cn(
                        "inline-flex h-6 min-w-6 items-center justify-center rounded-md border px-1 font-mono text-[11px] tabular-nums",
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
