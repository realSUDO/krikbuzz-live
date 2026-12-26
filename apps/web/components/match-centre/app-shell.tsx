"use client";

import Link from "next/link";
import type { PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import {
  IconBarChart,
  IconList,
  IconMessage,
  IconSparkles,
  IconUser,
} from "@/components/ui/icons";
import { ConnectionBadge } from "@/components/match-centre/connection-status";
import type {
  ConnectionState,
  DesktopNavTab,
  InningsSummary,
  MatchMeta,
  MobileNavTab,
} from "@/components/match-centre/types";
import { cn, formatRunRate } from "@/lib/utils";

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
  matchStatus,
  currentUser,
  onOpenAuth,
  onSignOut,
}: {
  desktopTab: DesktopNavTab;
  onDesktopTabChange: (tab: DesktopNavTab) => void;
  connectionState: ConnectionState;
  matchStatus?: MatchMeta["status"];
  currentUser: PublicUser | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
}) {
  const showConnectionBadge =
    connectionState !== "live" || matchStatus === "live";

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

        {/* Right — status · auth */}
        <div className="relative flex items-center gap-2">
          {/* Show connection badge only when degraded or while a match is actively live */}
          {showConnectionBadge && (
            <div className={cn(connectionState === "live" ? "hidden sm:block" : "block")}>
              <ConnectionBadge state={connectionState} compact />
            </div>
          )}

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
              className="flex h-8 items-center gap-1.5 rounded-full bg-lime px-2.5 text-xs font-semibold text-lime-foreground transition-colors hover:bg-lime-hover sm:px-3.5"
            >
              <IconUser size={14} />
              <span className="hidden sm:inline">Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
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
  const isLiveChase =
    match.status === "live" && innings.innings === 2 && match.target > 0;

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

        <div className="min-w-0 text-right font-mono text-xs font-semibold">
          {match.status === "completed" ? (
            <span className="truncate text-live">
              {match.resultSummary ?? "Final"}
            </span>
          ) : match.status === "innings_break" ? (
            <span className="text-stale">
              {match.target > 0 ? `Break · Tgt ${match.target}` : "Innings break"}
            </span>
          ) : match.status === "scheduled" ? (
            <span className="text-foreground-subtle">Starts soon</span>
          ) : isLiveChase ? (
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

      {isLiveChase && (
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
