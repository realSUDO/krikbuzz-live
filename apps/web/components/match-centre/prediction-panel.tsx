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
  viewState = "ready",
  onRetry,
  overrideStatus,
  compact = false,
}: {
  windowInfo: PredictionWindow;
  submittedBucket: PredictionBucket | null;
  onSubmit: (bucket: PredictionBucket) => void;
  currentUser: PublicUser | null;
  onRequestSignIn: () => void;
  connectionState: ConnectionState;
  viewState?: ViewState;
  onRetry?: () => void;
  overrideStatus?: PredictionStatus | null;
  compact?: boolean;
}) {
  const [selected, setSelected] = useState<PredictionBucket>("6-10");
  const effectiveStatus: PredictionStatus =
    overrideStatus ?? (submittedBucket ? "submitted" : windowInfo.status);

  const isOffline = connectionState === "offline";
  const isInteractive =
    !isOffline && effectiveStatus === "open" && Boolean(currentUser);

  return (
    <Card className={cn(effectiveStatus === "open" && !isOffline && "border-border-strong")}>
      <CardHeader className={cn(compact ? "px-3.5 py-2.5" : "px-4 py-3")}>
        <div className="flex items-center gap-2">
          <IconTarget size={14} className="text-lime" />
          <CardTitle>Predict Over {windowInfo.over}</CardTitle>
        </div>

        {effectiveStatus === "open" && (
          <Badge variant="lime" className="uppercase tracking-[0.08em]">
            Open
          </Badge>
        )}
        {effectiveStatus === "locked" && (
          <Badge variant="stale" className="uppercase tracking-[0.08em]">
            <IconLock size={10} />
            Locked
          </Badge>
        )}
        {effectiveStatus === "submitted" && (
          <Badge variant="lime" className="uppercase tracking-[0.08em]">
            <IconCheckCircle size={10} />
            Saved
          </Badge>
        )}
        {effectiveStatus === "settled" && (
          <Badge variant="neutral" className="uppercase tracking-[0.08em]">
            Settled
          </Badge>
        )}
      </CardHeader>

      <div className={cn("space-y-3.5", compact ? "p-3.5" : "p-4")}>
        {viewState === "loading" && <ListSkeleton rows={2} />}
        {viewState === "error" && (
          <SectionError
            title="Predictions unavailable"
            onRetry={onRetry}
          />
        )}
        {viewState === "empty" && (
          <SectionEmpty
            title="No upcoming over open"
            description="Predictions open for upcoming overs before their first delivery is bowled."
          />
        )}

        {viewState === "ready" && (
          <>
            <div className="flex items-center justify-between gap-2 text-xs text-foreground-muted">
              <span>
                Total runs in{" "}
                <strong className="font-mono text-foreground">
                  Inn {windowInfo.innings} · Over {windowInfo.over}
                </strong>
              </span>
              <span className="font-mono text-[11px] text-foreground-subtle tabular-nums">
                10 exact · 3 adj
              </span>
            </div>

            {/* Large one-handed bucket controls (>=44px height) */}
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
                      "flex min-h-[54px] flex-col items-center justify-center rounded-md border px-2 py-2 transition-colors duration-150 tabular-nums",
                      "disabled:cursor-not-allowed disabled:opacity-55",
                      active
                        ? "border-lime bg-lime-soft text-lime"
                        : "border-border-strong bg-surface-sunken text-foreground hover:bg-surface-elevated"
                    )}
                  >
                    <span className="font-mono text-sm font-semibold">
                      {bucket.label}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 text-[10px]",
                        active ? "text-lime/90" : "text-foreground-subtle"
                      )}
                    >
                      {bucket.hint}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Contextual Action / Guard State */}
            {isOffline ? (
              <div className="flex items-center gap-2 rounded-md border border-[rgba(148,163,155,0.3)] bg-offline-soft px-3 py-2 text-xs text-foreground-muted">
                <IconWifiOff size={14} className="shrink-0 text-offline" />
                <span>Predictions are paused while offline.</span>
              </div>
            ) : !currentUser && effectiveStatus === "open" ? (
              <Button
                variant="secondary"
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
                className="flex items-center gap-2 rounded-md border border-lime-border bg-lime-soft/70 px-3 py-2 text-xs text-foreground"
              >
                <IconCheckCircle size={14} className="shrink-0 text-lime" />
                <span>
                  Locked <strong className="font-mono text-lime">{submittedBucket ?? selected}</strong>{" "}
                  for Over {windowInfo.over}. Scores automatically after ball 6.
                </span>
              </div>
            ) : effectiveStatus === "locked" ? (
              <div className="flex items-center gap-2 rounded-md border border-[rgba(249,115,22,0.35)] bg-stale-soft px-3 py-2 text-xs text-foreground-muted">
                <IconLock size={14} className="shrink-0 text-stale" />
                <span>
                  Over {windowInfo.over} has started — predictions are now locked.
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-md border border-border bg-surface-sunken px-3 py-2 text-xs text-foreground-muted">
                <IconCheckCircle size={14} className="shrink-0 text-lime" />
                <span>
                  Over {windowInfo.over} settled. Next open over unlocks shortly.
                </span>
              </div>
            )}

            {/* Previous Over Settlement Receipt */}
            <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px] tabular-nums">
              <span className="text-foreground-subtle">
                Over {windowInfo.previousSettlement.over}:{" "}
                <strong className="font-mono text-foreground-muted">
                  {windowInfo.previousSettlement.actualRuns} runs
                </strong>{" "}
                ({windowInfo.previousSettlement.actualBucket})
              </span>
              <span
                className={cn(
                  "rounded-sm px-1.5 py-0.5 font-mono font-semibold",
                  windowInfo.previousSettlement.pointsAwarded === 10
                    ? "bg-lime-soft text-lime"
                    : windowInfo.previousSettlement.pointsAwarded === 3
                      ? "bg-boundary-soft text-boundary"
                      : "bg-surface-elevated text-foreground-muted"
                )}
              >
                +{windowInfo.previousSettlement.pointsAwarded} pts{" "}
                {windowInfo.previousSettlement.outcome}
              </span>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
