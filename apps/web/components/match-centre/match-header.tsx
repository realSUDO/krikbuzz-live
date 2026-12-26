"use client";

import { useRef } from "react";
import { IconUser } from "@/components/ui/icons";
import { StretchPill } from "@/components/ui/stretch-pill";
import { TeamFlag } from "@/components/ui/team-flag";
import type { InningsSummary, MatchMeta } from "@/components/match-centre/types";
import { cn } from "@/lib/utils";

export function MatchHeader({
  match,
  inningsList,
  selectedInnings,
  onSelectInnings,
}: {
  match: MatchMeta;
  inningsList: InningsSummary[];
  selectedInnings: number;
  onSelectInnings: (innings: number) => void;
}) {
  const tabListRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number) {
    let next = idx;
    if (e.key === "ArrowRight") next = (idx + 1) % inningsList.length;
    else if (e.key === "ArrowLeft")
      next = (idx - 1 + inningsList.length) % inningsList.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = inningsList.length - 1;
    else return;

    e.preventDefault();
    onSelectInnings(inningsList[next].innings);
    tabRefs.current[next]?.focus();
  }

  return (
    <header className="flex flex-col gap-2">
      {/* Title + format badge + Innings Switcher */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="flex flex-wrap items-center gap-2 font-display text-[22px] font-bold leading-none tracking-[0.005em] text-foreground sm:gap-2.5 sm:text-[34px]">
              <TeamFlag code={match.teamA.code} name={match.teamA.name} size="sm" className="sm:h-[24px] sm:w-[36px]" />
              <span>
                {match.teamA.code}{" "}
                <span className="font-sans text-[13px] font-medium text-foreground-subtle sm:text-[16px]">
                  vs
                </span>{" "}
                {match.teamB.code}
              </span>
              <TeamFlag code={match.teamB.code} name={match.teamB.name} size="sm" className="sm:h-[24px] sm:w-[36px]" />
              <span className="rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
                {match.format}
              </span>
            </h1>

            {match.activeViewers > 0 && (
              <span className="hidden items-center gap-1.5 text-[11px] text-foreground-subtle tabular-nums sm:inline-flex">
                <IconUser size={12} />
                {match.activeViewers.toLocaleString("en-US")} watching
              </span>
            )}
          </div>
          {(match.venue || match.toss) && (
            <p className="mt-1 truncate text-[11px] text-foreground-muted sm:text-xs">
              {match.venue}
              {match.venue && match.toss && (
                <span className="mx-1.5 text-border-strong">·</span>
              )}
              {match.toss}
            </p>
          )}
        </div>

        {inningsList.length > 0 && (
          <div
            ref={tabListRef}
            role="tablist"
            aria-label="Select innings"
            className="relative inline-flex self-start rounded-xl border border-border bg-surface-elevated p-0.5 sm:self-auto"
          >
            <StretchPill
              containerRef={tabListRef}
              activeSelector='[aria-selected="true"]'
              activeKey={String(selectedInnings)}
              className="rounded-lg bg-surface shadow-xs"
            />
            {inningsList.map((inn, idx) => {
              const active = inn.innings === selectedInnings;
              return (
                <button
                  key={inn.innings}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => onSelectInnings(inn.innings)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={cn(
                    "relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors tabular-nums",
                    active
                      ? "text-foreground"
                      : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-foreground-subtle">
                      {inn.innings === 1 ? "1st" : "2nd"}
                    </span>
                    <span className="font-bold">{inn.battingTeam.code}</span>
                    <span className="font-mono text-[11px] text-foreground-muted">
                      {inn.score.runs}/{inn.score.wickets}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </header>
  );
}
