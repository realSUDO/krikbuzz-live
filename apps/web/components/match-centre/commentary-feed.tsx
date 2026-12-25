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
        isWicket ? "text-foreground" : "text-foreground/90"
      )}
    >
      {commentary}
    </p>
  );
}

/**
 * Standalone CommentaryFeed component summarizing the latest grounded commentary notes.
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
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <IconSparkles size={14} className="text-lime" />
          <CardTitle>AI Commentary Desk</CardTitle>
        </div>
        <span className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle">
          Delivery-grounded · Async
        </span>
      </CardHeader>

      <div className="p-4">
        {viewState === "loading" && <ListSkeleton rows={3} />}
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
          <ul className="space-y-3">
            {latest.map((ball) => (
              <li
                key={ball.seq}
                className="flex gap-3 border-l-2 border-border-strong pl-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-foreground-subtle">
                    <span className="text-foreground-muted">
                      {ball.over - 1}.{ball.ballInOver}
                    </span>
                    <span>·</span>
                    <span>seq #{ball.seq}</span>
                    {ball.commentary === null && (
                      <span className="rounded-sm bg-surface-elevated px-1.5 py-0.5 text-[10px] font-sans text-foreground-muted">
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
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
