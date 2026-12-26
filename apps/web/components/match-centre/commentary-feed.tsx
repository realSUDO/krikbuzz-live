import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconClock, IconSparkles } from "@/components/ui/icons";
import {
  ListSkeleton,
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import type { BallDetail, ViewState } from "@/components/match-centre/types";
import { cn } from "@/lib/utils";

/**
 * Single grounded AI commentary line for an individual delivery.
 * Non-blocking: displays factual pending indicator when commentary is null.
 */
export function CommentaryLine({
  commentary,
  isWicket = false,
}: {
  commentary: string | null;
  isWicket?: boolean;
}) {
  if (!commentary) {
    return (
      <p className="inline-flex items-center gap-1.5 text-xs italic text-foreground-subtle">
        <IconClock size={12} className="shrink-0 text-foreground-subtle" />
        <span>Commentary pending…</span>
      </p>
    );
  }

  return (
    <p
      className={cn(
        "text-[13px] leading-relaxed",
        isWicket ? "font-medium text-foreground" : "text-foreground/90"
      )}
    >
      {commentary}
    </p>
  );
}

/**
 * Standalone CommentaryFeed (retained for reuse; live match centre uses BallTimeline).
 */
export function CommentaryFeed({
  balls,
  viewState = "ready",
  onRetry,
  limit = 6,
}: {
  balls: BallDetail[];
  viewState?: ViewState;
  onRetry?: () => void;
  limit?: number;
}) {
  const latest = [...balls].reverse().slice(0, limit);

  return (
    <Card tone="periwinkle" className="overflow-hidden">
      <CardHeader>
        <div className="flex items-center gap-2">
          <IconSparkles size={14} className="text-boundary" />
          <CardTitle>Commentary</CardTitle>
        </div>
      </CardHeader>

      {viewState === "loading" && (
        <div className="p-4">
          <ListSkeleton rows={3} />
        </div>
      )}
      {viewState === "error" && (
        <div className="p-4">
          <SectionError
            title="Commentary unavailable"
            description="Live ball scoring continues unaffected while commentary retries."
            onRetry={onRetry}
          />
        </div>
      )}
      {viewState === "empty" && (
        <div className="p-4">
          <SectionEmpty
            title="No commentary lines yet"
            description="Commentary appears automatically as deliveries are bowled."
          />
        </div>
      )}

      {viewState === "ready" && latest.length > 0 && (
        <ul className="divide-y divide-border">
          {latest.map((ball) => (
            <li key={ball.seq} className="px-4 py-2.5">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-foreground-subtle tabular-nums">
                <span className="font-semibold text-foreground-muted">
                  {ball.over - 1}.{ball.ballInOver}
                </span>
                {ball.commentary === null && (
                  <span className="font-sans text-foreground-subtle">Pending</span>
                )}
              </div>
              <div className="mt-0.5">
                <CommentaryLine
                  commentary={ball.commentary}
                  isWicket={ball.isWicket}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
