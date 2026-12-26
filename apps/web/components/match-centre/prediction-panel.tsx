"use client";

import { useState } from "react";
import type { PredictionBucket, PublicUser } from "@krikbuzz/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import {
  IconCheckCircle,
  IconLock,
  IconTarget,
  IconWifiOff,
} from "@/components/ui/icons";
import {
  ListSkeleton,
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import type {
  ConnectionState,
  PredictionStatus,
  PredictionWindow,
  ViewState,
} from "@/components/match-centre/types";
import { cn } from "@/lib/utils";

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: "0-5", label: "0–5", hint: "Tight over" },
  { value: "6-10", label: "6–10", hint: "Steady over" },
  { value: "11+", label: "11+", hint: "Big over" },
];

export function PredictionPanel({
  windowInfo,
  submittedBucket,
  onSubmit,
  currentUser,
  onRequestSignIn,
  connectionState,
  matchStatus,
  viewState = "ready",
  onRetry,
  overrideStatus,
  compact = false,
}: {
  windowInfo: PredictionWindow | null;
  submittedBucket: PredictionBucket | null;
  onSubmit: (bucket: PredictionBucket) => void;
  currentUser: PublicUser | null;
  onRequestSignIn: () => void;
  connectionState: ConnectionState;
  matchStatus?: "scheduled" | "live" | "innings_break" | "completed";
  viewState?: ViewState;
  onRetry?: () => void;
  overrideStatus?: PredictionStatus | null;
  compact?: boolean;
}) {
  const [selected, setSelected] = useState<PredictionBucket>("6-10");
  const effectiveStatus: PredictionStatus | null = windowInfo
    ? overrideStatus ?? (submittedBucket ? "submitted" : windowInfo.status)
    : null;

  const isOffline = connectionState === "offline";
  const isInteractive =
    !isOffline &&
    windowInfo !== null &&
    effectiveStatus === "open" &&
    Boolean(currentUser);

  return (
    <Card tone="peach">
      <CardHeader className={cn(compact ? "px-3.5 pt-3 pb-2" : undefined)}>
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-secondary shadow-xs">
            <IconTarget size={14} />
          </span>
          <CardTitle>
            {windowInfo ? `Predict Over ${windowInfo.over}` : "Over Predictions"}
          </CardTitle>
        </div>

        {!windowInfo && (
          <Badge variant="neutral" className="bg-surface uppercase tracking-wider text-[10px]">
            Closed
          </Badge>
        )}
        {effectiveStatus === "open" && (
          <Badge variant="lime" className="bg-surface uppercase tracking-wider text-[10px]">
            Open
          </Badge>
        )}
        {effectiveStatus === "locked" && (
          <Badge variant="stale" className="bg-surface uppercase tracking-wider text-[10px]">
            <IconLock size={10} />
            Locked
          </Badge>
        )}
        {effectiveStatus === "submitted" && (
          <Badge variant="live" className="bg-surface uppercase tracking-wider text-[10px]">
            <IconCheckCircle size={10} />
            Saved
          </Badge>
        )}
        {effectiveStatus === "settled" && (
          <Badge variant="neutral" className="bg-surface uppercase tracking-wider text-[10px]">
            Settled
          </Badge>
        )}
      </CardHeader>

      <div className={cn("space-y-3", compact ? "px-3.5 pb-3.5" : "px-4 pb-4")}>
        {viewState === "loading" && (
          <div className="rounded-xl bg-surface p-3 shadow-xs">
            <ListSkeleton rows={2} />
          </div>
        )}
        {viewState === "error" && (
          <SectionError title="Predictions unavailable" onRetry={onRetry} />
        )}
        {(viewState === "empty" || (viewState === "ready" && !windowInfo)) && (
          <SectionEmpty
            title={
              matchStatus === "completed"
                ? "Match finished — predictions closed"
                : matchStatus === "innings_break"
                  ? "Innings break — next window opens soon"
                  : "No upcoming over open"
            }
            description={
              matchStatus === "completed"
                ? "Final standings are live on the leaderboard."
                : "Predictions open for the next over before its first delivery is bowled."
            }
          />
        )}

        {viewState === "ready" && windowInfo && effectiveStatus && (
          <>
            {/* White inner well matching MatchFeed score box */}
            <div className="space-y-3 rounded-xl bg-surface p-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-2 text-xs text-foreground-muted">
                <span>
                  Runs in{" "}
                  <strong className="font-mono text-foreground">
                    Inn {windowInfo.innings} · Over {windowInfo.over}
                  </strong>
                </span>
                <span className="font-mono text-[10px] font-semibold text-foreground-subtle tabular-nums">
                  10 exact · 3 adj
                </span>
              </div>

              {/* Bucket selector — large, thumb-friendly */}
              <div
                role="group"
                aria-label={`Select run bucket for over ${windowInfo.over}`}
                className="grid grid-cols-3 gap-2"
              >
                {BUCKETS.map((bucket) => {
                  const active =
                    effectiveStatus === "submitted"
                      ? submittedBucket === bucket.value
                      : selected === bucket.value;
                  return (
                    <button
                      key={bucket.value}
                      type="button"
                      aria-pressed={active}
                      disabled={
                        isOffline ||
                        effectiveStatus === "locked" ||
                        effectiveStatus === "submitted" ||
                        effectiveStatus === "settled"
                      }
                      onClick={() => setSelected(bucket.value)}
                      className={cn(
                        "flex min-h-[64px] flex-col items-center justify-center rounded-xl border-2 px-2 py-2 transition-all duration-150 tabular-nums",
                        "disabled:cursor-not-allowed disabled:opacity-45",
                        active
                          ? "border-lime bg-lime text-lime-foreground shadow-sm"
                          : "border-border bg-surface-sunken text-foreground hover:border-lime-border hover:bg-pastel-sky"
                      )}
                    >
                      <span className="font-mono text-base font-black">
                        {bucket.label}
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 text-[10px] font-semibold",
                          active ? "text-lime-foreground/80" : "text-foreground-subtle"
                        )}
                      >
                        {bucket.hint}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Contextual action */}
              {isOffline ? (
                <div className="flex items-center gap-2 rounded-full bg-surface-elevated px-3.5 py-2 text-xs text-foreground-muted">
                  <IconWifiOff size={14} className="shrink-0 text-offline" />
                  <span>Predictions are paused while offline.</span>
                </div>
              ) : !currentUser && effectiveStatus === "open" ? (
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={onRequestSignIn}
                >
                  Sign in to lock prediction
                </Button>
              ) : effectiveStatus === "open" ? (
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  disabled={!isInteractive}
                  onClick={() => onSubmit(selected)}
                >
                  Lock {selected} for Over {windowInfo.over}
                </Button>
              ) : effectiveStatus === "submitted" ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 rounded-xl bg-pastel-mint px-3 py-2 text-xs text-foreground"
                >
                  <IconCheckCircle size={14} className="shrink-0 text-live" />
                  <span>
                    Locked{" "}
                    <strong className="font-mono text-live">
                      {submittedBucket ?? selected}
                    </strong>{" "}
                    for Over {windowInfo.over}. Scores after ball 6.
                  </span>
                </div>
              ) : effectiveStatus === "locked" ? (
                <div className="flex items-center gap-2 rounded-xl border border-six-border bg-pastel-butter px-3 py-2 text-xs text-foreground-muted">
                  <IconLock size={14} className="shrink-0 text-stale" />
                  <span>Over {windowInfo.over} started — predictions locked.</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl bg-surface-sunken px-3 py-2 text-xs text-foreground-muted">
                  <IconCheckCircle size={14} className="shrink-0 text-lime" />
                  <span>Over {windowInfo.over} settled. Next over opens soon.</span>
                </div>
              )}
            </div>

            {/* White settlement pill — shown only for real settled user predictions */}
            {windowInfo.previousSettlement && (
              <div className="flex items-center justify-between gap-2 rounded-full bg-surface px-3.5 py-2 text-[11px] shadow-xs tabular-nums">
                <span className="text-foreground-muted">
                  Over {windowInfo.previousSettlement.over}:{" "}
                  <strong className="font-mono text-foreground">
                    {windowInfo.previousSettlement.actualRuns} runs
                  </strong>{" "}
                  ({windowInfo.previousSettlement.actualBucket})
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold",
                    windowInfo.previousSettlement.pointsAwarded === 10
                      ? "bg-pastel-mint text-live"
                      : windowInfo.previousSettlement.pointsAwarded === 3
                        ? "bg-pastel-periwinkle text-boundary"
                        : "bg-surface-elevated text-foreground-muted"
                  )}
                >
                  +{windowInfo.previousSettlement.pointsAwarded} pts
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
