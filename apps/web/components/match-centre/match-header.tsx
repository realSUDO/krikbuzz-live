"use client";

import { useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { IconRadio, IconUser } from "@/components/ui/icons";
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
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number) {
    let next = idx;
    if (e.key === "ArrowRight")  next = (idx + 1) % inningsList.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + inningsList.length) % inningsList.length;
    else if (e.key === "Home")  next = 0;
    else if (e.key === "End")   next = inningsList.length - 1;
    else return;

    e.preventDefault();
    onSelectInnings(inningsList[next].innings);
    tabRefs.current[next]?.focus();
  }

  return (
    <header className="flex flex-col gap-3">
      {/* Meta row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="bg-surface uppercase tracking-widest text-[10px]">
            {match.format}
          </Badge>
          <span className="text-xs font-semibold text-foreground-muted">{match.series}</span>
        </div>

        <div className="hidden items-center gap-3 text-xs text-foreground-subtle sm:flex">
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <IconUser size={12} />
            {match.activeViewers.toLocaleString("en-US")} watching
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
            <IconRadio size={12} className="text-live" />
            seq #{match.lastSeq}
          </span>
        </div>
      </div>

      {/* Title + Innings Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-[28px] sm:leading-tight">
            {match.title}
          </h1>
          <p className="mt-1 text-xs text-foreground-muted sm:text-[13px]">
            {match.venue}
            <span className="mx-1.5 text-border-strong">·</span>
            {match.toss}
          </p>
        </div>

        {/* Innings pill switcher */}
        <div
          role="tablist"
          aria-label="Select innings"
          className="inline-flex self-start rounded-full border border-border bg-surface-elevated p-1 shadow-sm sm:self-auto"
        >
          {inningsList.map((inn, idx) => {
            const active = inn.innings === selectedInnings;
            return (
              <button
                key={inn.innings}
                ref={(el) => { tabRefs.current[idx] = el; }}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => onSelectInnings(inn.innings)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-all tabular-nums",
                  active
                    ? "bg-lime text-lime-foreground shadow-sm"
                    : "text-foreground-muted hover:text-foreground"
                )}
              >
                <span className={cn(
                  "text-[10px]",
                  active ? "text-lime-foreground/70" : "text-foreground-subtle"
                )}>
                  {inn.innings === 1 ? "1st" : "2nd"}
                </span>
                <span className="font-bold">{inn.battingTeam.code}</span>
                <span className={cn(
                  "font-mono text-[11px]",
                  active ? "text-lime-foreground/80" : "text-foreground-muted"
                )}>
                  {inn.score.runs}/{inn.score.wickets}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
