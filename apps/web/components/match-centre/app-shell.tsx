"use client";

import Link from "next/link";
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

const CONNECTION_OPTIONS: ConnectionState[] = ["live", "reconnecting", "offline", "stale"];
const VIEW_OPTIONS: ViewState[] = ["ready", "loading", "empty", "error"];
const PREDICTION_OVERRIDES: Array<{ value: PredictionStatus | "auto"; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "open", label: "Open" },
  { value: "locked", label: "Locked" },
  { value: "settled", label: "Settled" },
];

const DESKTOP_NAV_ITEMS: Array<{ id: DesktopNavTab; label: string }> = [
  { id: "matches", label: "Feed" },
  { id: "match", label: "Live Match" },
  { id: "leaderboard", label: "Leaderboard" },
];

/* ─── Brand Logo ─────────────────────────────────────────────────── */
export function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lime text-sm font-black text-lime-foreground shadow-sm"
      >
        K
      </span>
      <span className="text-[15px] font-bold tracking-tight text-foreground">
        Krik<span className="text-lime">buzz</span>
      </span>
    </span>
  );
}

/* ─── Top Navigation ─────────────────────────────────────────────── */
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between px-4 sm:px-6">
        {/* Left — logo + desktop nav links */}
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onDesktopTabChange("match")}
            aria-label="Krikbuzz Live home"
          >
            <BrandLogo />
          </button>

          <nav aria-label="Primary navigation" className="hidden lg:flex">
            {DESKTOP_NAV_ITEMS.map((item) => {
              const active = desktopTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onDesktopTabChange(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-14 items-center px-4 text-sm font-semibold transition-colors",
                    active
                      ? "text-lime"
                      : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-4 bottom-0 h-[2px] rounded-full bg-lime"
                    />
                  )}
                </button>
              );
            })}
            {currentUser?.role === "admin" && (
              <Link
                href="/admin"
                className="relative flex h-14 items-center px-4 text-sm font-semibold text-foreground-muted transition-colors hover:text-lime"
              >
                Admin
              </Link>
            )}
          </nav>
        </div>

        {/* Right — status · states · auth */}
        <div className="relative flex items-center gap-2">
          {/* Show badge on mobile when degraded; always show on sm+ */}
          <div className={cn(connectionState === "live" ? "hidden sm:block" : "block")}>
            <ConnectionBadge state={connectionState} compact />
          </div>

          {/* Dev state controls toggle */}
          <button
            type="button"
            onClick={() => setPreviewOpen((p) => !p)}
            aria-expanded={previewOpen}
            aria-controls="preview-drawer"
            aria-label="Dev state controls"
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full border transition-colors",
              previewOpen
                ? "border-lime bg-lime text-lime-foreground"
                : "border-border-strong bg-surface-elevated text-foreground-muted hover:text-foreground"
            )}
          >
            <IconSliders size={14} />
          </button>

          {/* Auth */}
          {currentUser ? (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-elevated pl-0.5 pr-2.5 text-xs font-semibold text-foreground transition-colors hover:border-lime-border hover:bg-lime-soft hover:text-lime"
            >
              <Avatar name={currentUser.name} highlight className="h-7 w-7 text-[9px]" />
              <span className="hidden max-w-[72px] truncate sm:block">
                {currentUser.name}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              aria-label="Sign in"
              className="flex h-8 items-center gap-1.5 rounded-full bg-lime px-2 text-xs font-semibold text-lime-foreground transition-colors hover:bg-lime-hover sm:px-3.5"
            >
              <IconUser size={14} />
              <span className="hidden sm:inline">Sign in</span>
            </button>
          )}

          {/* Dev Preview Drawer */}
          {previewOpen && (
            <div
              id="preview-drawer"
              role="dialog"
              aria-label="Dev preview controls"
              className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-border bg-surface p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-72"
            >
              <div className="mb-3 flex items-start justify-between border-b border-border pb-3">
                <div>
                  <p className="text-xs font-bold text-foreground">Dev Preview</p>
                  <p className="mt-0.5 text-[10px] text-foreground-subtle">
                    Mock only · no backend
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="Close preview controls"
                  className="flex h-6 w-6 items-center justify-center rounded-full text-foreground-subtle hover:bg-surface-elevated"
                >
                  <IconX size={13} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <PickerRow
                  label="Connection"
                  options={CONNECTION_OPTIONS}
                  active={connectionState}
                  onPick={(v) => onConnectionStateChange(v as ConnectionState)}
                />
                <PickerRow
                  label="View State"
                  options={VIEW_OPTIONS}
                  active={viewState}
                  onPick={(v) => onViewStateChange(v as ViewState)}
                />
                <PickerRow
                  label="Prediction"
                  options={PREDICTION_OVERRIDES.map((o) => o.value)}
                  active={predictionOverride ?? "auto"}
                  onPick={(v) =>
                    onPredictionOverrideChange(
                      v === "auto" ? null : (v as PredictionStatus)
                    )
                  }
                />

                <div className="flex gap-2 border-t border-border pt-3">
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1 rounded-xl"
                    disabled={!canAdvanceBall}
                    onClick={onAdvanceBall}
                  >
                    <IconRadio size={12} />
                    {canAdvanceBall ? "Next ball" : "Done"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl"
                    onClick={onResetMock}
                  >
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

function PickerRow({
  label,
  options,
  active,
  onPick,
}: {
  label: string;
  options: (string | null)[];
  active: string | null;
  onPick: (v: string) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-foreground-subtle">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const val = opt ?? "auto";
          const isActive = (active ?? "auto") === val;
          return (
            <button
              key={val}
              type="button"
              aria-pressed={isActive}
              onClick={() => onPick(val)}
              className={cn(
                "rounded-full border px-3 py-1 capitalize transition-colors",
                isActive
                  ? "border-lime-border bg-lime-soft font-semibold text-lime"
                  : "border-border text-foreground-muted hover:text-foreground"
              )}
            >
              {val}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ─── Mobile Score Strip ─────────────────────────────────────────── */
export function MobileScoreStrip({
  match,
  innings,
}: {
  match: MatchMeta;
  innings: InningsSummary;
}) {
  const [c, r] = innings.score.overs.split(".");
  const balls = (parseInt(c ?? "0", 10) || 0) * 6 + (parseInt(r ?? "0", 10) || 0);
  const ballsLeft = Math.max(0, match.maxOvers * 6 - balls);
  const runsNeed = Math.max(0, match.target - innings.score.runs);
  const rrr = ballsLeft > 0 ? runsNeed / (ballsLeft / 6) : 0;
  const isChase = innings.innings === 2;

  return (
    <div className="sticky top-14 z-30 border-b border-border bg-surface/95 backdrop-blur-sm lg:hidden">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-2.5 tabular-nums">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-bold text-lime">{innings.battingTeam.code}</span>
          <span className="font-mono text-[22px] font-black leading-none text-foreground">
            {innings.score.runs}
            <span className="text-lg font-normal text-foreground-subtle">/</span>
            {innings.score.wickets}
          </span>
          <span className="font-mono text-xs text-foreground-subtle">
            ({innings.score.overs})
          </span>
        </div>

        <div className="text-right font-mono text-xs font-semibold">
          {isChase ? (
            <span className="text-lime">
              Need {runsNeed} off {ballsLeft}b
            </span>
          ) : (
            <span className="text-foreground-muted">
              CRR {formatRunRate(innings.score.runRate)}
            </span>
          )}
        </div>
      </div>

      {isChase && (
        <div className="flex items-center justify-between px-4 pb-1.5 font-mono text-[10px] text-foreground-subtle tabular-nums">
          <span>
            Target {match.target} · CRR {formatRunRate(innings.score.runRate)}
          </span>
          <span>RRR {formatRunRate(rrr)}</span>
        </div>
      )}
    </div>
  );
}

/* ─── Mobile Bottom Tab Bar — floating pill ──────────────────────── */
const MOBILE_TABS: Array<{ value: MobileNavTab; label: string; icon: React.ReactNode }> = [
  { value: "feed", label: "Feed", icon: <IconList size={20} /> },
  { value: "scorecard", label: "Scorecard", icon: <IconBarChart size={20} /> },
  { value: "fans", label: "Fans", icon: <IconMessage size={20} /> },
  { value: "ask", label: "Ask AI", icon: <IconSparkles size={20} /> },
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
      aria-label="Mobile navigation"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-40 w-[calc(100%-32px)] max-w-sm -translate-x-1/2 rounded-full border border-border/70 bg-surface/95 shadow-lg backdrop-blur-md lg:hidden"
    >
      <ul className="grid grid-cols-4 items-center px-3 py-1.5">
        {MOBILE_TABS.map((tab) => {
          const active = tab.value === value;
          return (
            <li key={tab.value}>
              <button
                type="button"
                onClick={() => onChange(tab.value)}
                aria-current={active ? "page" : undefined}
                className="flex min-h-[46px] w-full flex-col items-center justify-center gap-0.5 py-1"
              >
                <span
                  className={cn(
                    "flex items-center justify-center rounded-full px-4 py-1 transition-colors duration-100",
                    active ? "bg-pastel-sky text-lime" : "text-foreground-subtle"
                  )}
                >
                  {tab.icon}
                </span>
                <span
                  className={cn(
                    "text-[10px] font-semibold leading-none",
                    active ? "text-lime" : "text-foreground-subtle"
                  )}
                >
                  {tab.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
