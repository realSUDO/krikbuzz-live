"use client";

import type { PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import {
  IconChevronDown,
  IconMessage,
  IconRadio,
  IconSparkles,
  IconTrophy,
  IconUser,
  IconVolume,
  IconVolumeOff,
} from "@/components/ui/icons";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { TeamFlag } from "@/components/ui/team-flag";
import { ConnectionBadge } from "@/components/match-centre/connection-status";
import { PlayerStats } from "@/components/match-centre/player-stats";
import { AnimatePresence, motion } from "framer-motion";
import { ProfileMenu } from "@/components/match-centre/profile-menu";
import { StretchPill } from "@/components/ui/stretch-pill";
import { useEffect, useRef, useState } from "react";
import { SPRING_PILL } from "@/lib/motion";
import {
  isSoundMuted,
  subscribeSoundMuted,
  toggleSoundMuted,
} from "@/lib/sound";
import type {
  ConnectionState,
  DesktopNavTab,
  InningsSummary,
  MatchMeta,
  MobileNavTab,
  ViewState,
} from "@/components/match-centre/types";
import { cn, formatRunRate } from "@/lib/utils";

const DESKTOP_NAV_ITEMS: Array<{ id: DesktopNavTab; label: string }> = [
  { id: "match", label: "Live" },
  { id: "matches", label: "Matches" },
  { id: "leaderboard", label: "Leaderboard" },
];

/* ─── Brand Logo (Minimal Stumps + Flying Bail Mark) ─── */
export function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <svg
        viewBox="0 0 32 32"
        width={26}
        height={26}
        aria-hidden="true"
        className="h-[26px] w-[26px] shrink-0"
      >
        <rect x="7" y="11" width="3.2" height="16.5" rx="1.6" className="fill-lime" />
        <rect x="14.4" y="10" width="3.2" height="17.5" rx="1.6" className="fill-foreground" />
        <rect
          x="21.8"
          y="11.8"
          width="3.2"
          height="15.7"
          rx="1.6"
          transform="rotate(8 23.4 27.5)"
          className="fill-lime"
        />
        <rect
          x="6.8"
          y="7.4"
          width="8.4"
          height="2.1"
          rx="1.05"
          transform="rotate(-9 11 8.45)"
          className="fill-foreground"
        />
        <rect
          x="18.2"
          y="4.4"
          width="8.8"
          height="2.1"
          rx="1.05"
          transform="rotate(25 22.6 5.45)"
          className="fill-wicket"
        />
      </svg>
      <span className="font-display text-[21px] font-bold leading-none tracking-[0.015em] text-foreground">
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
  authToken = null,
  onUserUpdated,
  onOpenAuth,
  onSignOut,
}: {
  desktopTab: DesktopNavTab;
  onDesktopTabChange: (tab: DesktopNavTab) => void;
  connectionState: ConnectionState;
  matchStatus?: MatchMeta["status"];
  currentUser: PublicUser | null;
  authToken?: string | null;
  onUserUpdated?: (user: PublicUser) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  // Show connection status in TopNav only when degraded (avoids duplicate LIVE badge)
  const showConnectionBadge = connectionState !== "live";
  void matchStatus;

  useEffect(() => {
    queueMicrotask(() => {
      setSoundMuted(isSoundMuted());
    });
    return subscribeSoundMuted(setSoundMuted);
  }, []);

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

          <nav
            ref={desktopNavRef}
            aria-label="Primary navigation"
            className="relative hidden lg:flex"
          >
            <StretchPill
              containerRef={desktopNavRef}
              activeSelector='[aria-current="page"]'
              activeKey={desktopTab}
              mode="underline"
              className="h-[2px] rounded-full bg-lime"
            />
            {DESKTOP_NAV_ITEMS.map((item) => {
              const active = desktopTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onDesktopTabChange(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-14 items-center px-3.5 text-[13px] font-semibold transition-colors",
                    active
                      ? "text-foreground"
                      : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right — status · theme · auth */}
        <div className="flex items-center gap-2">
          {showConnectionBadge && (
            <ConnectionBadge state={connectionState} compact />
          )}

          {!currentUser && (
            <>
              <button
                type="button"
                onClick={() => setSoundMuted(toggleSoundMuted())}
                aria-label={soundMuted ? "Unmute sound effects" : "Mute sound effects"}
                aria-pressed={!soundMuted}
                title={soundMuted ? "Unmute sounds" : "Mute sounds"}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-foreground-muted transition-colors hover:border-border-strong hover:text-foreground"
              >
                {soundMuted ? <IconVolumeOff size={14} /> : <IconVolume size={14} />}
              </button>
              <ThemeToggle />
            </>
          )}

          {currentUser ? (
            <button
              type="button"
              data-profile-trigger
              onClick={() => setProfileOpen((prev) => !prev)}
              aria-expanded={profileOpen}
              aria-label="Open profile menu"
              className="flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface pl-0.5 pr-2.5 text-xs font-semibold text-foreground transition-colors hover:border-border-strong hover:bg-surface-elevated"
            >
              <Avatar
                name={currentUser.name}
                src={currentUser.image}
                highlight
                className="h-7 w-7 text-[9px]"
              />
              <span className="hidden max-w-[76px] truncate sm:block">
                {currentUser.name}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              aria-label="Sign in"
              className="flex h-8 items-center gap-1.5 rounded-full bg-lime px-3 text-xs font-semibold text-lime-foreground transition-colors hover:bg-lime-hover"
            >
              <IconUser size={13} />
              <span className="hidden sm:inline">Sign in</span>
            </button>
          )}
        </div>
      </div>

      {currentUser && (
        <ProfileMenu
          user={currentUser}
          authToken={authToken}
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          onUserUpdated={(updated) => onUserUpdated?.(updated)}
          onSignOut={onSignOut}
        />
      )}
    </header>
  );
}

/* ─── Mobile Pinned "YouTube Live" Player Card (tap to expand Scorecard) ─── */
export function MobileScoreStrip({
  match,
  innings,
  inningsList,
  selectedInnings,
  onSelectInnings,
  expanded,
  onToggleExpanded,
  viewState = "ready",
  onRetry,
}: {
  match: MatchMeta;
  innings: InningsSummary;
  inningsList: InningsSummary[];
  selectedInnings: number;
  onSelectInnings: (innings: number) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  viewState?: ViewState;
  onRetry?: () => void;
}) {
  const [c, r] = innings.score.overs.split(".");
  const balls = (parseInt(c ?? "0", 10) || 0) * 6 + (parseInt(r ?? "0", 10) || 0);
  const ballsLeft = Math.max(0, match.maxOvers * 6 - balls);
  const runsNeed = Math.max(0, match.target - innings.score.runs);
  const rrr = ballsLeft > 0 ? runsNeed / (ballsLeft / 6) : 0;
  const isLiveChase =
    match.status === "live" && innings.innings === 2 && match.target > 0;
  const chasePercent =
    match.target > 0
      ? Math.min(100, Math.round((innings.score.runs / match.target) * 100))
      : 0;

  const striker = innings.batters.find((b) => b.isStriker);
  const nonStriker = innings.batters.find((b) => b.isNonStriker);
  const bowler = innings.bowlers.find((b) => b.isCurrent);

  const selectedInnSummary =
    inningsList.find((i) => i.innings === selectedInnings) ?? innings;

  return (
    <div className="sticky top-14 z-30 border-b border-pastel-sky-border bg-pastel-sky lg:hidden">
      {/* Compact pinned player bar — tap anywhere to expand/collapse Scorecard */}
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        aria-controls="mobile-scorecard-drawer"
        aria-label={expanded ? "Collapse scorecard" : "Expand scorecard"}
        className="flex w-full flex-col gap-1.5 px-4 py-2.5 text-left tabular-nums"
      >
        {/* Row 1: Team · Score · Overs + Expand Chevron */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <TeamFlag
              code={innings.battingTeam.code}
              name={innings.battingTeam.name}
              size="sm"
            />
            <span className="text-xs font-bold uppercase tracking-wider text-lime">
              {innings.battingTeam.code}
            </span>
            <span className="score-display inline-flex items-baseline text-[32px] font-bold leading-[0.95] text-foreground">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={`${innings.score.runs}-${innings.score.wickets}`}
                  initial={{ y: 6, opacity: 0.45 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -6, opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="inline-flex items-baseline"
                >
                  {innings.score.runs}
                  <span className="mx-0.5 text-[22px] font-semibold text-foreground-subtle">/</span>
                  {innings.score.wickets}
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="text-xs font-medium text-foreground-muted tabular-nums">
              ({innings.score.overs})
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={cn(
                "text-[11px] font-semibold uppercase tracking-wide tabular-nums",
                match.status === "completed"
                  ? "text-live"
                  : match.status === "innings_break"
                    ? "text-stale"
                    : match.status === "scheduled"
                      ? "text-foreground-subtle"
                      : "text-lime"
              )}
            >
              {match.status === "completed"
                ? "Final"
                : match.status === "innings_break"
                  ? "Break"
                  : match.status === "scheduled"
                    ? "Pre-match"
                    : `CRR ${formatRunRate(innings.score.runRate)}`}
            </span>
            <IconChevronDown
              size={15}
              className={cn(
                "text-foreground-muted transition-transform duration-200",
                expanded && "rotate-180"
              )}
            />
          </div>
        </div>

        {/* Row 2: Equation / Result / Chase progress */}
        <div className="flex items-center justify-between gap-3 text-[11px]">
          {match.status === "completed" ? (
            <span className="truncate font-semibold text-live">
              {match.resultSummary ?? "Match completed"}
            </span>
          ) : match.status === "innings_break" ? (
            <span className="truncate font-semibold text-stale">
              {match.target > 0
                ? `${match.teamB.code} need ${match.target} in ${match.maxOvers} ov`
                : "Second innings begins shortly"}
            </span>
          ) : match.status === "scheduled" ? (
            <span className="truncate text-foreground-muted">
              {match.title.replace(/\s*—\s*/g, " · ")} · waiting for first ball
            </span>
          ) : isLiveChase ? (
            <span className="truncate font-semibold text-foreground">
              Need{" "}
              <strong className="font-mono text-lime">{runsNeed}</strong> off{" "}
              <strong className="font-mono">{ballsLeft}b</strong>
              <span className="ml-2 font-mono font-medium text-foreground-muted">
                RRR {formatRunRate(rrr)}
              </span>
            </span>
          ) : (
            <span className="truncate text-foreground-muted">
              {match.title.replace(/\s*—\s*/g, " · ")}
              {match.currentPartnership
                ? ` · P'ship ${match.currentPartnership.runs}(${match.currentPartnership.balls})`
                : ""}
            </span>
          )}
        </div>

        {isLiveChase && (
          <div className="h-1 w-full overflow-hidden rounded-full bg-foreground/[0.08]">
            <div
              className="h-full rounded-full bg-lime transition-[width] duration-300"
              style={{ width: `${chasePercent}%` }}
            />
          </div>
        )}

        {/* Row 3: Compact live crease line */}
        {(striker || nonStriker || bowler) && match.status === "live" && (
          <div className="flex items-center justify-between gap-2 border-t border-hairline pt-1.5 text-[11px] text-foreground-muted">
            <span className="truncate">
              {striker && (
                <span className="font-semibold text-foreground">
                  {striker.name.split(" ").pop()}* {striker.runs}({striker.balls})
                </span>
              )}
              {striker && nonStriker && <span className="mx-1.5">·</span>}
              {nonStriker && (
                <span>
                  {nonStriker.name.split(" ").pop()} {nonStriker.runs}({nonStriker.balls})
                </span>
              )}
            </span>
            {bowler && (
              <span className="shrink-0 font-mono text-[10.5px] text-foreground-muted">
                {bowler.name.split(" ").pop()} {bowler.wickets}-{bowler.runs}
              </span>
            )}
          </div>
        )}
      </button>

      {/* Expandable Scorecard drawer with smooth AnimatePresence reveal */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            id="mobile-scorecard-drawer"
            key="mobile-drawer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-hairline bg-pastel-sky shadow-md"
          >
            <div className="kb-scroll max-h-[62vh] overflow-y-auto">
              {/* Compact match meta + innings switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2">
                <p className="min-w-0 truncate text-[11px] text-foreground-muted">
                  {match.venue || match.series}
                  {match.toss ? ` · ${match.toss}` : ""}
                </p>

                {inningsList.length > 1 && (
                  <div
                    role="tablist"
                    aria-label="Select innings"
                    className="inline-flex rounded-lg border border-foreground/[0.08] bg-foreground/[0.04] p-0.5"
                  >
                    {inningsList.map((inn) => {
                      const active = inn.innings === selectedInnings;
                      return (
                        <button
                          key={inn.innings}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => onSelectInnings(inn.innings)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[10px] font-semibold transition-colors tabular-nums",
                            active
                              ? "bg-surface text-foreground shadow-xs"
                              : "text-foreground-muted"
                          )}
                        >
                          <TeamFlag code={inn.battingTeam.code} size="xs" className="h-[11px] w-[16px]" />
                          {inn.battingTeam.code} {inn.score.runs}/{inn.score.wickets}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <PlayerStats
                innings={selectedInnSummary}
                viewState={viewState}
                onRetry={onRetry}
                defaultFull
                embedded
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ─── Mobile Bottom Tab Bar — 4 labeled tabs in transform-free fixed wrapper ─── */
const MOBILE_TABS: Array<{
  value: MobileNavTab;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}> = [
  { value: "feed", label: "Live", shortLabel: "Live", icon: <IconRadio size={18} /> },
  { value: "predict", label: "Leaderboard", shortLabel: "Predict", icon: <IconTrophy size={18} /> },
  { value: "fans", label: "Fans", shortLabel: "Chat", icon: <IconMessage size={18} /> },
  { value: "ask", label: "Ask AI", shortLabel: "Ask", icon: <IconSparkles size={18} /> },
];

export function MobileTabBar({
  value,
  onChange,
}: {
  value: MobileNavTab;
  onChange: (next: MobileNavTab) => void;
}) {
  const navListRef = useRef<HTMLUListElement | null>(null);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center bg-gradient-to-t from-background via-background/60 to-transparent px-4 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
      <nav
        aria-label="Mobile navigation"
        className="pointer-events-auto w-full max-w-[332px] rounded-full border border-border-strong bg-surface-elevated/95 shadow-[0_10px_28px_rgba(0,0,0,0.22)] ring-1 ring-foreground/[0.06] backdrop-blur-md"
      >
        <ul
          ref={navListRef}
          className="relative grid grid-cols-4 items-center px-1.5 py-1"
        >
          <StretchPill
            containerRef={navListRef}
            activeSelector='[aria-current="page"]'
            activeKey={value}
            className="rounded-full bg-lime-soft ring-1 ring-lime-border"
          />
          {MOBILE_TABS.map((tab) => {
            const active = tab.value === value;
            const isLiveActive = active && tab.value === "feed";
            return (
              <li key={tab.value}>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.93 }}
                  transition={SPRING_PILL}
                  onClick={() => onChange(tab.value)}
                  aria-label={tab.label}
                  aria-current={active ? "page" : undefined}
                  title={tab.label}
                  className={cn(
                    "relative z-10 mx-auto flex h-12 w-full flex-col items-center justify-center gap-0.5 rounded-full transition-colors duration-150",
                    active
                      ? "text-lime"
                      : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  <motion.span
                    animate={active ? { scale: 1.06 } : { scale: 1 }}
                    transition={SPRING_PILL}
                    className={cn("relative z-10", isLiveActive && "text-wicket")}
                  >
                    {tab.icon}
                  </motion.span>
                  <span
                    className={cn(
                      "relative z-10 text-[10px] font-semibold leading-none tracking-tight",
                      isLiveActive && "text-wicket"
                    )}
                  >
                    {tab.shortLabel}
                  </span>
                </motion.button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
