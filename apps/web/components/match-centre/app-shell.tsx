"use client";

import { useEffect, useState } from "react";
import type { PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  IconBarChart,
  IconList,
  IconMessage,
  IconRadio,
  IconSliders,
  IconSparkles,
  IconUser,
  IconX,
} from "@/components/ui/icons";
import { ConnectionBadge } from "@/components/match-centre/connection-status";
import type {
  ConnectionState,
  DesktopNavTab,
  InningsSummary,
  MatchMeta,
  MobileNavTab,
  PredictionStatus,
  ViewState,
} from "@/components/match-centre/types";
import { cn, formatRunRate } from "@/lib/utils";

const CONNECTION_OPTIONS: ConnectionState[] = [
  "live",
  "reconnecting",
  "offline",
  "stale",
];

const VIEW_OPTIONS: ViewState[] = ["ready", "loading", "empty", "error"];

const PREDICTION_OVERRIDES: Array<{ value: PredictionStatus | "auto"; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "open", label: "Open" },
  { value: "locked", label: "Locked" },
  { value: "settled", label: "Settled" },
];

export function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <span
        aria-hidden="true"
        className="flex h-7 w-7 items-center justify-center rounded-sm border border-lime-border bg-lime-soft font-mono text-xs font-bold text-lime"
      >
        K
      </span>
      <span className="text-sm font-semibold tracking-[-0.02em] text-foreground">
        Krikbuzz<span className="ml-1 font-normal text-lime">Live</span>
      </span>
    </span>
  );
}

export function TopNav({
  desktopTab,
  onDesktopTabChange,
  connectionState,
  onConnectionStateChange,
  viewState,
  onViewStateChange,
  predictionOverride,
  onPredictionOverrideChange,
  canAdvanceBall,
  onAdvanceBall,
  onResetMock,
  currentUser,
  onOpenAuth,
  onSignOut,
}: {
  desktopTab: DesktopNavTab;
  onDesktopTabChange: (tab: DesktopNavTab) => void;
  connectionState: ConnectionState;
  onConnectionStateChange: (next: ConnectionState) => void;
  viewState: ViewState;
  onViewStateChange: (next: ViewState) => void;
  predictionOverride: PredictionStatus | null;
  onPredictionOverrideChange: (next: PredictionStatus | null) => void;
  canAdvanceBall: boolean;
  onAdvanceBall: () => void;
  onResetMock: () => void;
  currentUser: PublicUser | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!previewOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPreviewOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/92 backdrop-blur-md">
      <div className="mx-auto flex h-12 max-w-[1360px] items-center justify-between gap-3 px-3.5 sm:px-6 lg:h-14">
        {/* Left: Logo + Desktop Primary Nav */}
        <div className="flex min-w-0 items-center gap-6">
          <button
            type="button"
            onClick={() => onDesktopTabChange("match")}
            className="shrink-0 rounded-sm"
            aria-label="Krikbuzz Live home"
          >
            <BrandLogo />
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 lg:flex"
          >
            {(
              [
                { id: "match", label: "Match" },
                { id: "leaderboard", label: "Leaderboard" },
              ] as const
            ).map((item) => {
              const active = desktopTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onDesktopTabChange(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative h-14 px-3 text-sm font-medium transition-colors",
                    active
                      ? "text-foreground"
                      : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 bottom-0 h-[2px] bg-lime"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Status + Preview Controls + Auth */}
        <div className="relative flex shrink-0 items-center gap-2">
          <ConnectionBadge state={connectionState} compact />

          <Button
            variant={previewOpen ? "secondary" : "outline"}
            size="sm"
            onClick={() => setPreviewOpen((prev) => !prev)}
            aria-expanded={previewOpen}
            aria-controls="stage2-preview-drawer"
            className="h-8 gap-1.5 px-2 text-xs sm:px-2.5"
          >
            <IconSliders size={13} />
            <span className="hidden sm:inline">States</span>
          </Button>

          {currentUser ? (
            <button
              type="button"
              onClick={onSignOut}
              title="Click to sign out (mock)"
              className="inline-flex h-8 items-center gap-2 rounded-md border border-border-strong bg-surface px-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-elevated"
            >
              <Avatar
                name={currentUser.name}
                highlight
                className="h-5 w-5 text-[9px]"
              />
              <span className="hidden max-w-[92px] truncate sm:inline">
                {currentUser.name}
              </span>
            </button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={onOpenAuth}
              className="h-8 px-2.5 sm:px-3"
            >
              <IconUser size={13} className="sm:hidden" />
              <span className="hidden sm:inline">Sign in</span>
            </Button>
          )}

          {/* Discreet Stage 2 Preview Controls Popover */}
          {previewOpen && (
            <div
              id="stage2-preview-drawer"
              role="dialog"
              aria-label="Stage 2 UI state preview controls"
              className="fixed inset-x-3 top-14 z-50 rounded-lg border border-border-strong bg-surface p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-[300px]"
            >
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    UI State Preview
                  </p>
                  <p className="text-[10px] text-foreground-subtle">
                    Mock controls · zero backend calls
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="Close preview controls"
                  className="rounded-sm p-1 text-foreground-muted hover:bg-surface-elevated hover:text-foreground"
                >
                  <IconX size={14} />
                </button>
              </div>

              <div className="mt-3 space-y-3">
                <div>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-subtle">
                    Connection Status
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CONNECTION_OPTIONS.map((state) => (
                      <button
                        key={state}
                        type="button"
                        aria-pressed={connectionState === state}
                        onClick={() => onConnectionStateChange(state)}
                        className={cn(
                          "rounded-sm border px-2 py-1.5 text-xs font-medium capitalize transition-colors",
                          connectionState === state
                            ? "border-lime-border bg-lime-soft text-lime"
                            : "border-border bg-surface-sunken text-foreground-muted hover:text-foreground"
                        )}
                      >
                        {state}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-subtle">
                    Data View State
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {VIEW_OPTIONS.map((state) => (
                      <button
                        key={state}
                        type="button"
                        aria-pressed={viewState === state}
                        onClick={() => onViewStateChange(state)}
                        className={cn(
                          "rounded-sm border px-2 py-1.5 text-xs font-medium capitalize transition-colors",
                          viewState === state
                            ? "border-lime-border bg-lime-soft text-lime"
                            : "border-border bg-surface-sunken text-foreground-muted hover:text-foreground"
                        )}
                      >
                        {state}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-subtle">
                    Prediction Lock State
                  </p>
                  <div className="grid grid-cols-4 gap-1">
                    {PREDICTION_OVERRIDES.map((opt) => {
                      const active =
                        (opt.value === "auto" && predictionOverride === null) ||
                        predictionOverride === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onPredictionOverrideChange(
                              opt.value === "auto" ? null : opt.value
                            )
                          }
                          className={cn(
                            "rounded-sm border px-1.5 py-1 text-[11px] font-medium transition-colors",
                            active
                              ? "border-lime-border bg-lime-soft text-lime"
                              : "border-border bg-surface-sunken text-foreground-muted hover:text-foreground"
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t border-border pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    disabled={!canAdvanceBall}
                    onClick={onAdvanceBall}
                  >
                    <IconRadio size={12} />
                    {canAdvanceBall ? "Advance ball" : "Over ended"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={onResetMock}>
                    Reset
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/**
 * Sticky mobile mini-score strip keeping the live score glanceable while scrolling tabs.
 */
export function MobileScoreStrip({
  match,
  innings,
}: {
  match: MatchMeta;
  innings: InningsSummary;
}) {
  const [completedStr, remStr] = innings.score.overs.split(".");
  const legalBalls =
    (Number.parseInt(completedStr ?? "0", 10) || 0) * 6 +
    (Number.parseInt(remStr ?? "0", 10) || 0);
  const ballsLeft = Math.max(0, match.maxOvers * 6 - legalBalls);
  const runsNeed = Math.max(0, match.target - innings.score.runs);
  const rrr = ballsLeft > 0 ? runsNeed / (ballsLeft / 6) : 0;

  return (
    <div className="sticky top-12 z-30 border-b border-border bg-surface/95 px-3.5 py-2 backdrop-blur-md lg:hidden">
      <div className="flex items-center justify-between gap-3 text-xs tabular-nums">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="font-semibold text-foreground">
            {innings.battingTeam.code}
          </span>
          <span className="font-mono text-base font-semibold text-foreground">
            {innings.score.runs}/{innings.score.wickets}
          </span>
          <span className="font-mono text-[11px] text-foreground-muted">
            ({innings.score.overs})
          </span>
        </div>

        <div className="shrink-0 text-right font-mono text-[11px]">
          {innings.innings === 2 ? (
            <span className="text-lime">
              Need {runsNeed} in {ballsLeft}b
            </span>
          ) : (
            <span className="text-foreground-muted">
              CRR {formatRunRate(innings.score.runRate)}
            </span>
          )}
        </div>
      </div>

      {innings.innings === 2 && (
        <div className="mt-0.5 flex items-center justify-between text-[10px] text-foreground-subtle tabular-nums">
          <span>
            Target {match.target} · CRR {formatRunRate(innings.score.runRate)}
          </span>
          <span>RRR {formatRunRate(rrr)}</span>
        </div>
      )}
    </div>
  );
}

const MOBILE_TABS: Array<{
  value: MobileNavTab;
  label: string;
  icon: React.ReactNode;
}> = [
  { value: "feed", label: "Feed", icon: <IconList size={17} /> },
  { value: "scorecard", label: "Scorecard", icon: <IconBarChart size={17} /> },
  { value: "fans", label: "Fans", icon: <IconMessage size={17} /> },
  { value: "ask", label: "Ask", icon: <IconSparkles size={17} /> },
];

export function MobileTabBar({
  value,
  onChange,
}: {
  value: MobileNavTab;
  onChange: (next: MobileNavTab) => void;
}) {
  return (
    <nav
      aria-label="Mobile match centre sections"
      className="safe-pb fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-md lg:hidden"
    >
      <div className="grid grid-cols-4 px-1 pt-1">
        {MOBILE_TABS.map((tab) => {
          const active = tab.value === value;
          return (
            <button
              key={tab.value}
              type="button"
              onClick={() => onChange(tab.value)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-md px-1 py-1 text-[11px] font-medium transition-colors",
                active
                  ? "text-lime"
                  : "text-foreground-muted hover:text-foreground"
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-[2px] w-8 rounded-full bg-lime"
                />
              )}
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
