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
        <span>AI commentary pending — factual outcome already recorded.</span>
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
 * Standalone CommentaryFeed component matching the pastel-wrapper + white-card DNA.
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
    <Card tone="periwinkle">
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-boundary shadow-xs">
            <IconSparkles size={14} />
          </span>
          <CardTitle>AI Commentary Desk</CardTitle>
        </div>
        <span className="rounded-full bg-surface px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-boundary shadow-xs">
          Async
        </span>
      </CardHeader>

      <div className="px-4 pb-4">
        {viewState === "loading" && (
          <div className="rounded-xl bg-surface p-3 shadow-xs">
            <ListSkeleton rows={3} />
          </div>
        )}
        {viewState === "error" && (
          <SectionError
            title="Commentary unavailable"
            description="Live ball scoring continues unaffected while AI commentary retries."
            onRetry={onRetry}
          />
        )}
        {viewState === "empty" && (
          <SectionEmpty
            title="No commentary lines yet"
            description="One line of grounded commentary is persisted asynchronously for each delivery."
          />
        )}

        {viewState === "ready" && latest.length > 0 && (
          <ul className="space-y-2">
            {latest.map((ball) => (
              <li
                key={ball.seq}
                className="rounded-xl bg-surface px-3.5 py-2.5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-foreground-subtle tabular-nums">
                  <span className="font-semibold text-foreground-muted">
                    {ball.over - 1}.{ball.ballInOver} · #{ball.seq}
                  </span>
                  {ball.commentary === null && (
                    <span className="rounded-full bg-surface-elevated px-2 py-0.5 font-sans font-semibold text-foreground-muted">
                      Queued
                    </span>
                  )}
                </div>
                <div className="mt-1">
                  <CommentaryLine
                    commentary={ball.commentary}
                    isWicket={ball.isWicket}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
