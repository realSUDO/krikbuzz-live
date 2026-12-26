"use client";

import { useRef } from "react";
import { motion } from "framer-motion";
import type { PredictionBucket, PublicUser } from "@krikbuzz/shared";
import { SPRING_POP } from "@/lib/motion";
import { StretchPill } from "@/components/ui/stretch-pill";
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

const BUCKETS: Array<{
  value: PredictionBucket;
  label: string;
  hint: string;
}> = [
  { value: "0-5", label: "0–5", hint: "Tight" },
  { value: "6-10", label: "6–10", hint: "Steady" },
  { value: "11+", label: "11+", hint: "Big" },
];

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  "0-5": 0,
  "6-10": 1,
  "11+": 2,
};

function getPotentialPoints(
  selected: PredictionBucket,
  candidate: PredictionBucket
): 0 | 3 | 10 {
  const diff = Math.abs(BUCKET_INDEX[selected] - BUCKET_INDEX[candidate]);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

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
    return "Open";
  }
  if (timing.ballsToLock === 0) {
    return "Next ball locks";
  }
  if (timing.ballsToLock === 1) {
    return "1 ball left";
  }
  if (timing.ballsToLock !== null) {
    return `${timing.ballsToLock}b left`;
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
  const activeReferenceBucket =
    effectiveStatus === "submitted" && submittedBucket
      ? submittedBucket
      : selectedBucket;
  const selectedLabel = formatBucketLabel(selectedBucket);

  const headerStatus = getHeaderStatusText({
    windowInfo,
    effectiveStatus,
    timing,
    matchStatus,
  });

  const lockProgressPct =
    timing && timing.ballsToLock !== null
      ? Math.max(8, Math.min(100, Math.round(((6 - timing.ballsToLock) / 6) * 100)))
      : 0;
  const isUrgent =
    effectiveStatus === "open" &&
    timing?.ballsToLock !== null &&
    timing?.ballsToLock !== undefined &&
    timing.ballsToLock <= 1 &&
    windowInfo !== null &&
    windowInfo.over > 1;

  const emptyCopy =
    matchStatus === "completed"
      ? "Match finished. Check final standings below."
      : matchStatus === "innings_break"
        ? "Innings break. Over 1 opens when the chase begins."
        : matchStatus === "live"
          ? "Final over in progress. No more windows left."
          : "Predictions open before the first ball of each over.";

  const hasFooterRows =
    viewState === "ready" &&
    Boolean(activePick || resolvedSettlement || (currentUser && standing));
  const bucketGridRef = useRef<HTMLDivElement | null>(null);
  const activeBucketKey =
    effectiveStatus === "submitted"
      ? (submittedBucket ?? "")
      : selectedBucket;

  const showSignedOutLock =
    !currentUser && viewState === "ready" && !isOffline;

  return (
    <Card tone="peach" className="relative overflow-hidden">
      <div
        aria-hidden={showSignedOutLock ? true : undefined}
        inert={showSignedOutLock || undefined}
        className={cn(showSignedOutLock && "pointer-events-none select-none")}
      >
      {/* Clean editorial header: pure typography + lock countdown pill */}
      <div
        className={cn(
          "flex items-center justify-between gap-3",
          compact ? "px-4 py-3" : "px-4 py-3.5"
        )}
      >
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 className="truncate font-display text-[22px] font-bold leading-none tracking-[0.005em] text-foreground">
              {windowInfo ? `Over ${windowInfo.over}` : "Predictions"}
            </h2>
            <span className="truncate text-[12px] font-medium text-foreground-muted">
              {windowInfo
                ? windowInfo.innings === 2
                  ? "Chase runs"
                  : "Runs in over"
                : "Next over"}
            </span>
          </div>
        </div>

        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums",
            effectiveStatus === "open"
              ? isUrgent
                ? "bg-stale-soft text-stale"
                : "bg-lime-soft text-lime"
              : effectiveStatus === "submitted"
                ? "bg-live-soft text-live"
                : effectiveStatus === "locked"
                  ? "bg-stale-soft text-stale"
                  : "bg-surface-elevated text-foreground-subtle"
          )}
        >
          {headerStatus}
        </span>
      </div>

      {/* Subtle lock countdown rail */}
      {effectiveStatus === "open" && timing && timing.ballsToLock !== null ? (
        <div className="h-[2px] w-full bg-surface-elevated">
          <motion.div
            animate={{ width: `${lockProgressPct}%` }}
            transition={{ type: "spring", stiffness: 220, damping: 28 }}
            className={cn(
              "h-full",
              isUrgent ? "bg-stale" : "bg-lime"
            )}
          />
        </div>
      ) : (
        <div className="h-px w-full bg-hairline" />
      )}

      {/* Main body */}
      <div className={cn("space-y-3", compact ? "p-4" : "p-4")}>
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
            {/* Interactive range selector with dynamic payout matrix right below each bucket */}
            <div className="space-y-2">
              <div
                ref={bucketGridRef}
                role="group"
                aria-label={`Select run bucket for over ${windowInfo.over}`}
                className="relative grid grid-cols-3 gap-2"
              >
                <StretchPill
                  containerRef={bucketGridRef}
                  activeSelector='[aria-pressed="true"]'
                  activeKey={activeBucketKey}
                  className="rounded-xl bg-lime shadow-sm"
                />
                {BUCKETS.map((bucket) => {
                  const active =
                    effectiveStatus === "submitted"
                      ? submittedBucket === bucket.value
                      : selectedBucket === bucket.value;
                  const payout = getPotentialPoints(
                    activeReferenceBucket,
                    bucket.value
                  );

                  return (
                    <div key={bucket.value} className="flex flex-col gap-1.5">
                      <motion.button
                        type="button"
                        whileTap={canSelectBucket ? { scale: 0.95 } : undefined}
                        transition={SPRING_POP}
                        aria-pressed={active}
                        disabled={!canSelectBucket}
                        onClick={() => onSelectBucket(bucket.value)}
                        className={cn(
                          "relative z-10 flex min-h-[68px] flex-col items-center justify-center overflow-hidden rounded-xl border px-2 py-2.5 transition-colors duration-150 tabular-nums",
                          "disabled:cursor-not-allowed disabled:opacity-50",
                          active
                            ? "border-lime bg-transparent text-lime-foreground"
                            : "border-foreground/[0.1] bg-surface/80 text-foreground hover:border-border-strong hover:bg-surface"
                        )}
                      >
                        <span className="font-display text-[24px] font-bold leading-none">
                          {bucket.label}
                        </span>
                        <span
                          className={cn(
                            "mt-1 text-[10.5px] font-medium leading-none",
                            active
                              ? "text-lime-foreground/85"
                              : "text-foreground-subtle"
                          )}
                        >
                          {bucket.hint}
                        </span>
                      </motion.button>

                      {/* Dynamic payout readout tied directly to selected pick */}
                      <span
                        className={cn(
                          "text-center font-mono text-[11px] font-semibold tabular-nums",
                          payout === 10
                            ? "text-live"
                            : payout === 3
                              ? "text-boundary"
                              : "text-foreground-subtle"
                        )}
                      >
                        {payout > 0 ? `+${payout} pts` : "0 pts"}
                      </span>
                    </div>
                  );
                })}
              </div>

              <p className="text-center text-[11px] text-foreground-subtle tabular-nums">
                Exact: +10 pts · Next bucket: +3 pts · Miss: 0 pts
              </p>
            </div>

            {/* Real inline submission error */}
            {submitError && (
              <p
                role="alert"
                className="rounded-xl border border-wicket-border bg-wicket-soft px-3 py-2 text-xs text-wicket"
              >
                {submitError}
              </p>
            )}

            {/* Action / status row */}
            {isOffline ? (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-surface-sunken px-3 py-2.5 text-xs text-foreground-muted">
                <IconWifiOff size={13} className="shrink-0 text-offline" />
                <span>Paused while offline</span>
              </div>
            ) : !currentUser && effectiveStatus === "open" ? (
              <Button
                variant="primary"
                size="lg"
                className="w-full rounded-xl font-bold"
                onClick={onRequestSignIn}
              >
                Sign in to play · {selectedLabel}
              </Button>
            ) : effectiveStatus === "open" ? (
              <Button
                variant="primary"
                size="lg"
                className="w-full rounded-xl font-bold"
                disabled={!canSubmit}
                onClick={() => onSubmit(selectedBucket)}
              >
                {isSubmitting ? "Locking…" : `Lock ${selectedLabel} runs`}
              </Button>
            ) : effectiveStatus === "submitted" ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-live-soft px-3 py-2.5 text-xs font-semibold text-foreground tabular-nums"
              >
                <IconCheckCircle size={14} className="shrink-0 text-live" />
                <span>
                  Locked{" "}
                  <strong className="font-mono text-live">
                    {formatBucketLabel(submittedBucket ?? selectedBucket)}
                  </strong>{" "}
                  · settles after ball 6
                </span>
              </div>
            ) : effectiveStatus === "locked" ? (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-surface-sunken px-3 py-2.5 text-xs text-foreground-muted">
                <IconLock size={13} className="shrink-0 text-stale" />
                <span>Over {windowInfo.over} started (locked)</span>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-surface-sunken px-3 py-2.5 text-xs text-foreground-muted">
                <IconCheckCircle size={13} className="shrink-0 text-lime" />
                <span>Over {windowInfo.over} settled</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer rows: live 6-ball pick progress, last result, standing */}
      {hasFooterRows && (
        <div className="divide-y divide-hairline border-t border-hairline bg-surface-sunken/70 text-[11.5px] tabular-nums">
          {activePick && (() => {
            const [min, max] = getBucketRangeBounds(activePick.bucket);
            const isOnTrack =
              activePick.runsSoFar >= min && activePick.runsSoFar <= max;
            const isBusted = activePick.runsSoFar > max;
            return (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-between gap-2 px-4 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-foreground">
                    Ov {activePick.over}
                  </span>
                  <span
                    aria-label={`${activePick.legalBallsBowled} of 6 balls bowled`}
                    className="flex items-center gap-1"
                  >
                    {[1, 2, 3, 4, 5, 6].map((dot) => (
                      <span
                        key={dot}
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          dot <= activePick.legalBallsBowled
                            ? isBusted
                              ? "bg-wicket"
                              : isOnTrack
                                ? "bg-live"
                                : "bg-lime"
                            : "bg-border-strong"
                        )}
                      />
                    ))}
                  </span>
                  <span className="font-mono text-foreground-muted">
                    {activePick.runsSoFar}r
                  </span>
                </div>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold",
                    isBusted
                      ? "bg-wicket-soft text-wicket"
                      : isOnTrack
                        ? "bg-live-soft text-live"
                        : "bg-surface-elevated text-foreground-muted"
                  )}
                >
                  {formatBucketLabel(activePick.bucket)}
                </span>
              </div>
            );
          })()}

          {resolvedSettlement && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5">
              <span className="truncate text-foreground-muted">
                <span className="font-semibold text-foreground">
                  Ov {resolvedSettlement.over}
                </span>{" "}
                · {resolvedSettlement.actualRuns} runs (pick{" "}
                {formatBucketLabel(resolvedSettlement.predictedBucket)})
              </span>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold",
                  resolvedSettlement.pointsAwarded === 10
                    ? "bg-live-soft text-live"
                    : resolvedSettlement.pointsAwarded === 3
                      ? "bg-boundary-soft text-boundary"
                      : "bg-surface-elevated text-foreground-subtle"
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
            <div className="flex items-center justify-between gap-2 px-4 py-2.5">
              <span className="text-foreground-muted">
                {standing.ranked && standing.rank !== null ? (
                  <>
                    Your rank{" "}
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
      </div>

      {showSignedOutLock && (
        <div
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3.5 overflow-hidden p-5 backdrop-blur-[2px]"
          style={{
            backgroundImage:
              "radial-gradient(circle at center, rgba(0,0,0,0.30) 0%, rgba(0,0,0,0.58) 65%, rgba(0,0,0,0.78) 100%)",
          }}
        >
          {/* Subtle SVG film grain noise layer */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.18] mix-blend-overlay"
          >
            <filter id="pred-lock-noise">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.82"
                numOctaves="3"
                stitchTiles="stitch"
              />
            </filter>
            <rect width="100%" height="100%" filter="url(#pred-lock-noise)" />
          </svg>

          <span
            aria-hidden="true"
            className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full bg-foreground/15 text-foreground ring-1 ring-foreground/25"
          >
            <IconLock size={22} />
          </span>
          <button
            type="button"
            onClick={onRequestSignIn}
            className="relative z-10 rounded-full bg-surface px-5 py-2.5 text-[13px] font-bold text-foreground shadow-lg transition-transform hover:bg-surface-elevated active:scale-[0.97]"
          >
            Sign in to play
          </button>
        </div>
      )}
    </Card>
  );
}
