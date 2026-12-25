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
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-muted">
          <Badge variant="outline" className="uppercase tracking-[0.1em]">
            {match.format}
          </Badge>
          <span className="font-medium text-foreground-muted">
            {match.series}
          </span>
        </div>

        <div className="hidden items-center gap-3 text-xs text-foreground-subtle sm:flex">
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <IconUser size={12} />
            {match.activeViewers.toLocaleString("en-US")} watching
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-foreground-muted">
            <IconRadio size={12} className="text-lime" />
            seq #{match.lastSeq}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground sm:text-[28px] sm:leading-tight">
            {match.title}
          </h1>
          <p className="mt-1 text-xs text-foreground-muted sm:text-[13px]">
            {match.venue} <span className="mx-1.5 text-border-strong">·</span>{" "}
            {match.toss}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Select innings"
          className="inline-flex self-start rounded-md border border-border bg-surface-sunken p-0.5 sm:self-auto"
        >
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
                  "inline-flex items-center gap-2 rounded-sm px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors tabular-nums",
                  active
                    ? "bg-surface-elevated text-foreground border border-border-strong"
                    : "border border-transparent text-foreground-muted hover:text-foreground"
                )}
              >
                <span className="text-[11px] text-foreground-subtle">
                  {inn.innings === 1 ? "1st" : "2nd"}
                </span>
                <span className="font-semibold">{inn.battingTeam.code}</span>
                <span
                  className={cn(
                    "font-mono text-[11px]",
                    active ? "text-lime" : "text-foreground-muted"
                  )}
                >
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
