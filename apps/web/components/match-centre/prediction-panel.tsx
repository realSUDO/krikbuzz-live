"use client";

import type { PredictionBucket, PublicUser } from "@krikbuzz/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  IconCheckCircle,
  IconLock,
  IconWifiOff,
} from "@/components/ui/icons";
import {
  ListSkeleton,
  SectionError,
} from "@/components/match-centre/state-views";
import type {
  ConnectionState,
  PredictionStatus,
  PredictionWindow,
  ViewState,
} from "@/components/match-centre/types";
import {
  formatBucketLabel,
  type ActiveInProgressPrediction,
  type PredictionSettlementSummary,
  type PredictionTimingInfo,
  type UserPredictionStanding,
} from "@/lib/prediction-helpers";
import { cn } from "@/lib/utils";

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: "0-5", label: "0–5", hint: "Tight" },
  { value: "6-10", label: "6–10", hint: "Par" },
  { value: "11+", label: "11+", hint: "Big" },
];

function getBucketRangeBounds(bucket: PredictionBucket): [number, number] {
  if (bucket === "0-5") return [0, 5];
  if (bucket === "6-10") return [6, 10];
  return [11, Number.POSITIVE_INFINITY];
}

function getHeaderStatusText({
  windowInfo,
  effectiveStatus,
  timing,
  matchStatus,
}: {
  windowInfo: PredictionWindow | null;
  effectiveStatus: PredictionStatus | null;
  timing: PredictionTimingInfo | null;
  matchStatus?: "scheduled" | "live" | "innings_break" | "completed";
}): string {
  if (!windowInfo) {
    if (matchStatus === "completed") return "Final";
    if (matchStatus === "innings_break") return "Break";
    return "Closed";
  }
  if (effectiveStatus === "submitted") return "Saved";
  if (effectiveStatus === "locked") return "Locked";
  if (effectiveStatus === "settled") return "Settled";
  if (!timing) return "Open";
  if (timing.ballsToLock === 0 && windowInfo.over === 1) {
    return "Locks on 1st ball";
  }
  if (timing.ballsToLock === 0) {
    return `${timing.currentOversDisplay} ov · next ball locks`;
  }
  if (timing.ballsToLock === 1) {
    return `${timing.currentOversDisplay} ov · 1 ball left`;
  }
  if (timing.ballsToLock !== null) {
    return `${timing.currentOversDisplay} ov · ${timing.ballsToLock} balls left`;
  }
  return timing.lockCountdownLabel;
}

export function PredictionPanel({
  windowInfo,
  submittedBucket,
  selectedBucket,
  onSelectBucket,
  onSubmit,
  isSubmitting = false,
  submitError = null,
  timing = null,
  activePick = null,
  previousSettlement = null,
  standing = null,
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
  selectedBucket: PredictionBucket;
  onSelectBucket: (bucket: PredictionBucket) => void;
  onSubmit: (bucket: PredictionBucket) => void;
  isSubmitting?: boolean;
  submitError?: string | null;
  timing?: PredictionTimingInfo | null;
  activePick?: ActiveInProgressPrediction | null;
  previousSettlement?: PredictionSettlementSummary | null;
  standing?: UserPredictionStanding | null;
  currentUser: PublicUser | null;
  onRequestSignIn: () => void;
  connectionState: ConnectionState;
  matchStatus?: "scheduled" | "live" | "innings_break" | "completed";
  viewState?: ViewState;
  onRetry?: () => void;
  overrideStatus?: PredictionStatus | null;
  compact?: boolean;
}) {
  const effectiveStatus: PredictionStatus | null = windowInfo
    ? overrideStatus ?? (submittedBucket ? "submitted" : windowInfo.status)
    : null;

  const isOffline = connectionState === "offline";
  const resolvedSettlement =
    previousSettlement ??
    (windowInfo?.previousSettlement
      ? {
          innings: windowInfo.previousSettlement.innings ?? windowInfo.innings,
          over: windowInfo.previousSettlement.over,
          predictedBucket: windowInfo.previousSettlement.predictedBucket,
          actualRuns: windowInfo.previousSettlement.actualRuns,
          actualBucket: windowInfo.previousSettlement.actualBucket,
          pointsAwarded: windowInfo.previousSettlement.pointsAwarded,
          outcome: windowInfo.previousSettlement.outcome,
        }
      : null);

  const canSelectBucket =
    !isOffline &&
    !isSubmitting &&
    windowInfo !== null &&
    effectiveStatus === "open";

  const canSubmit = canSelectBucket && Boolean(currentUser);
  const selectedLabel = formatBucketLabel(selectedBucket);

  const headerStatus = getHeaderStatusText({
    windowInfo,
    effectiveStatus,
    timing,
    matchStatus,
  });

  const emptyCopy =
    matchStatus === "completed"
      ? "Match finished. Check final standings on the leaderboard."
      : matchStatus === "innings_break"
        ? "Innings break. Over 1 opens when the chase begins."
        : matchStatus === "live"
          ? "Final over in progress. No more windows left."
          : "Predictions open before the first ball of each over.";

  const hasFooterRows =
    viewState === "ready" &&
    Boolean(activePick || resolvedSettlement || (currentUser && standing));

  return (
    <Card tone="peach" className="overflow-hidden">
      {/* Single clean header row: target over on left, live lock countdown on right */}
      <div
        className={cn(
          "flex items-center justify-between gap-2 border-b border-hairline",
          compact ? "px-3.5 py-2.5" : "px-4 py-3"
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="h-3.5 w-1 shrink-0 rounded-full bg-secondary" />
          <div className="flex min-w-0 items-baseline gap-1.5">
            <h2 className="truncate text-base font-semibold leading-snug tracking-[-0.015em] text-foreground">
              {windowInfo ? `Predict Over ${windowInfo.over}` : "Over Predictions"}
            </h2>
            {windowInfo && (
              <span className="shrink-0 text-xs font-medium text-foreground-subtle">
                Inn {windowInfo.innings}
              </span>
            )}
          </div>
        </div>

        <span
          className={cn(
            "shrink-0 text-[11.5px] font-semibold tabular-nums",
            effectiveStatus === "open"
              ? "text-lime"
              : effectiveStatus === "submitted"
                ? "text-live"
                : effectiveStatus === "locked"
                  ? "text-stale"
                  : "text-foreground-subtle"
          )}
        >
          {headerStatus}
        </span>
      </div>

      {/* Main body */}
      <div className={cn("space-y-3", compact ? "p-3.5" : "p-4")}>
        {viewState === "loading" && <ListSkeleton rows={2} />}
        {viewState === "error" && (
          <SectionError title="Predictions unavailable" onRetry={onRetry} />
        )}

        {(viewState === "empty" || (viewState === "ready" && !windowInfo)) && (
          <p className="py-1 text-xs leading-relaxed text-foreground-muted">
            {emptyCopy}
          </p>
        )}

        {viewState === "ready" && windowInfo && effectiveStatus && (
          <>
            {/* Bucket selector — flat hairline buttons, >=52px tap targets */}
            <div
              role="group"
              aria-label={`Select run bucket for over ${windowInfo.over}`}
              className="grid grid-cols-3 gap-2"
            >
              {BUCKETS.map((bucket) => {
                const active =
                  effectiveStatus === "submitted"
                    ? submittedBucket === bucket.value
                    : selectedBucket === bucket.value;
                return (
                  <button
                    key={bucket.value}
                    type="button"
                    aria-pressed={active}
                    disabled={!canSelectBucket}
                    onClick={() => onSelectBucket(bucket.value)}
                    className={cn(
                      "flex min-h-[54px] flex-col items-center justify-center rounded-xl border px-2 py-2 transition-colors tabular-nums",
                      "disabled:cursor-not-allowed disabled:opacity-45",
                      active
                        ? "border-lime bg-lime text-lime-foreground"
                        : "border-foreground/[0.12] bg-foreground/[0.025] text-foreground hover:border-foreground/25 hover:bg-foreground/[0.05]"
                    )}
                  >
                    <span className="font-mono text-[15px] font-bold leading-none">
                      {bucket.label}
                    </span>
                    <span
                      className={cn(
                        "mt-1 text-[10px] font-medium leading-none",
                        active
                          ? "text-lime-foreground/80"
                          : "text-foreground-subtle"
                      )}
                    >
                      {bucket.hint}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Single-line plain-English scoring legend */}
            <p className="text-center text-[11px] font-medium text-foreground-subtle tabular-nums">
              Exact: +10 pts · Next bucket: +3 pts · Miss: 0 pts
            </p>

            {/* Real inline submission error */}
            {submitError && (
              <p
                role="alert"
                className="rounded-lg border border-wicket-border bg-wicket-soft px-3 py-2 text-xs text-wicket"
              >
                {submitError}
              </p>
            )}

            {/* Action / status row */}
            {isOffline ? (
              <div className="flex items-center justify-center gap-1.5 rounded-lg bg-surface-sunken px-3 py-2 text-xs text-foreground-muted">
                <IconWifiOff size={13} className="shrink-0 text-offline" />
                <span>Paused while offline</span>
              </div>
            ) : !currentUser && effectiveStatus === "open" ? (
              <Button
                variant="primary"
                size="md"
                className="w-full rounded-xl"
                onClick={onRequestSignIn}
              >
                Sign in to play · {selectedLabel}
              </Button>
            ) : effectiveStatus === "open" ? (
              <Button
                variant="primary"
                size="md"
                className="w-full rounded-xl"
                disabled={!canSubmit}
                onClick={() => onSubmit(selectedBucket)}
              >
                {isSubmitting ? "Locking…" : `Lock ${selectedLabel}`}
              </Button>
            ) : effectiveStatus === "submitted" ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-1.5 rounded-lg bg-live-soft px-3 py-2 text-xs font-medium text-foreground tabular-nums"
              >
                <IconCheckCircle size={13} className="shrink-0 text-live" />
                <span>
                  Locked{" "}
                  <strong className="font-mono text-live">
                    {formatBucketLabel(submittedBucket ?? selectedBucket)}
                  </strong>{" "}
                  · scores after ball 6
                </span>
              </div>
            ) : effectiveStatus === "locked" ? (
              <div className="flex items-center justify-center gap-1.5 rounded-lg bg-surface-sunken px-3 py-2 text-xs text-foreground-muted">
                <IconLock size={13} className="shrink-0 text-stale" />
                <span>Over {windowInfo.over} started (locked)</span>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-1.5 rounded-lg bg-surface-sunken px-3 py-2 text-xs text-foreground-muted">
                <IconCheckCircle size={13} className="shrink-0 text-lime" />
                <span>Over {windowInfo.over} settled</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Flat hairline footer rows — live pick, last result, rank/points */}
      {hasFooterRows && (
        <div className="divide-y divide-foreground/[0.08] border-t border-foreground/[0.08] bg-foreground/[0.02] text-[11px] tabular-nums">
          {activePick && (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                "flex items-center justify-between gap-2",
                compact ? "px-3.5 py-2" : "px-4 py-2"
              )}
            >
              <span className="text-foreground-muted">
                <span className="font-semibold text-foreground">
                  Ov {activePick.over}
                </span>{" "}
                · {activePick.runsSoFar} runs ({activePick.legalBallsBowled}/6)
              </span>
              <span
                className={cn(
                  "font-mono font-bold",
                  (() => {
                    const [min, max] = getBucketRangeBounds(activePick.bucket);
                    if (
                      activePick.runsSoFar >= min &&
                      activePick.runsSoFar <= max
                    ) {
                      return "text-live";
                    }
                    if (activePick.runsSoFar > max) {
                      return "text-wicket";
                    }
                    return "text-foreground-muted";
                  })()
                )}
              >
                Pick {formatBucketLabel(activePick.bucket)}
              </span>
            </div>
          )}

          {resolvedSettlement && (
            <div
              className={cn(
                "flex items-center justify-between gap-2",
                compact ? "px-3.5 py-2" : "px-4 py-2"
              )}
            >
              <span className="truncate text-foreground-muted">
                <span className="font-semibold text-foreground">
                  Ov {resolvedSettlement.over}
                </span>{" "}
                → {resolvedSettlement.actualRuns} runs (
                {formatBucketLabel(resolvedSettlement.actualBucket)}) · pick{" "}
                {formatBucketLabel(resolvedSettlement.predictedBucket)}
              </span>
              <span
                className={cn(
                  "shrink-0 font-mono font-bold",
                  resolvedSettlement.pointsAwarded === 10
                    ? "text-live"
                    : resolvedSettlement.pointsAwarded === 3
                      ? "text-boundary"
                      : "text-foreground-subtle"
                )}
              >
                {resolvedSettlement.pointsAwarded > 0
                  ? `+${resolvedSettlement.pointsAwarded}`
                  : "0"}{" "}
                pts
              </span>
            </div>
          )}

          {currentUser && standing && (
            <div
              className={cn(
                "flex items-center justify-between gap-2",
                compact ? "px-3.5 py-2" : "px-4 py-2"
              )}
            >
              <span className="text-foreground-muted">
                {standing.ranked && standing.rank !== null ? (
                  <>
                    Rank{" "}
                    <strong className="font-mono text-foreground">
                      #{standing.rank}
                    </strong>
                  </>
                ) : (
                  "Unranked"
                )}
              </span>
              <span className="font-mono font-bold text-foreground">
                {standing.points} pts
                {standing.exactHits > 0 && (
                  <span className="ml-1.5 font-medium text-foreground-subtle">
                    · {standing.exactHits} exact
                  </span>
                )}
              </span>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
