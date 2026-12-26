"use client";

import { useEffect, useRef } from "react";
import { Card } from "@/components/ui/card";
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

function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[parts.length - 1] || fullName;
}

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
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const maxRuns = Math.max(12, ...overs.map((o) => o.totalRuns));
  const lastOverKey =
    overs.length > 0
      ? `${overs[overs.length - 1].innings}:${overs[overs.length - 1].over}`
      : "";

  // Keep the latest live over in view automatically on mobile horizontal scroll
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ left: el.scrollWidth, behavior: "smooth" });
  }, [lastOverKey]);

  return (
    <Card tone="sky" className="overflow-hidden">
      <div
        className={cn(
          "flex items-center justify-between gap-2 border-b border-hairline",
          compact ? "px-4 py-2.5" : "px-4 py-3"
        )}
      >
        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-foreground">
          Recent Overs
        </h2>
        <span className="font-mono text-[11px] font-medium text-foreground-subtle tabular-nums">
          {overs.length === 0
            ? "—"
            : overs.length === 1
              ? `Over ${overs[0].over}`
              : `Overs ${overs[0].over}–${overs[overs.length - 1].over}`}
        </span>
      </div>

      {viewState === "loading" && (
        <div className="p-4">
          <ListSkeleton rows={2} />
        </div>
      )}
      {viewState === "error" && (
        <div className="p-4">
          <SectionError title="Could not load recent overs" onRetry={onRetry} />
        </div>
      )}
      {(viewState === "empty" ||
        (viewState === "ready" && overs.length === 0)) && (
        <div className="p-4">
          <SectionEmpty
            title="No overs yet"
            description="Ball outcome pills appear here once play starts."
            className="py-5"
          />
        </div>
      )}

      {viewState === "ready" && overs.length > 0 && (
        <div
          ref={scrollerRef}
          className="no-scrollbar flex divide-x divide-hairline overflow-x-auto"
          role="list"
          aria-label="Recent overs breakdown"
        >
          {overs.map((over) => {
            const barPct = Math.max(
              6,
              Math.min(100, Math.round((over.totalRuns / maxRuns) * 100))
            );
            return (
              <div
                key={`${over.innings}-${over.over}`}
                role="listitem"
                className={cn(
                  "flex min-w-max shrink-0 flex-col gap-2.5 px-4 py-3.5",
                  over.isCurrent && "bg-lime-soft/35"
                )}
              >
                {/* Over label + bowler + total runs */}
                <div className="flex items-baseline justify-between gap-5 tabular-nums">
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className={cn(
                        "font-mono text-[11px] font-bold uppercase tracking-wide",
                        over.isCurrent ? "text-lime" : "text-foreground-subtle"
                      )}
                    >
                      OV {over.over}
                    </span>
                    <span className="text-[12px] font-medium text-foreground-muted">
                      {shortName(over.bowler)}
                    </span>
                  </div>
                  <span className="font-mono text-[13px] font-bold text-foreground">
                    {over.totalRuns}
                    {over.wickets > 0 && (
                      <span className="ml-1 text-[11px] font-semibold text-wicket">
                        {over.wickets}w
                      </span>
                    )}
                  </span>
                </div>

                {/* Breathing room between outcome pills */}
                <div className="flex items-center gap-1.5">
                  {over.balls.map((ball) => (
                    <span
                      key={ball.seq}
                      className={cn(
                        "inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] leading-none tabular-nums",
                        getBallChipClasses(ball)
                      )}
                    >
                      {ball.label}
                    </span>
                  ))}
                </div>

                {/* Visual momentum bar scaled to max runs across visible overs */}
                <div
                  aria-hidden="true"
                  className="h-1 w-full overflow-hidden rounded-full bg-surface-elevated"
                >
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-300",
                      over.totalRuns >= 12 ? "bg-six" : "bg-lime/65"
                    )}
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
