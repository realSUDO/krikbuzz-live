import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { IconTarget } from "@/components/ui/icons";
import type {
  ConnectionState,
  InningsSummary,
  MatchMeta,
} from "@/components/match-centre/types";
import { ConnectionBadge } from "@/components/match-centre/connection-status";
import {
  cn,
  formatEconomy,
  formatRunRate,
  formatStrikeRate,
} from "@/lib/utils";

function parseLegalBalls(overs: string): number {
  const [completedStr, ballsStr] = overs.split(".");
  const completed = Number.parseInt(completedStr ?? "0", 10) || 0;
  const rem       = Number.parseInt(ballsStr ?? "0", 10) || 0;
  return completed * 6 + rem;
}

export function Scoreboard({
  match,
  innings,
  connectionState,
}: {
  match: MatchMeta;
  innings: InningsSummary;
  connectionState: ConnectionState;
}) {
  const isLiveChase =
    innings.innings === 2 && match.status === "live" && match.target > 0;
  const legalBallsBowled = parseLegalBalls(innings.score.overs);
  const maxLegalBalls    = match.maxOvers * 6;
  const ballsRemaining   = Math.max(0, maxLegalBalls - legalBallsBowled);
  const runsNeeded       = Math.max(0, match.target - innings.score.runs);
  const requiredRate     = ballsRemaining > 0 ? runsNeeded / (ballsRemaining / 6) : 0;
  const chasePercent     =
    match.target > 0
      ? Math.min(100, Math.round((innings.score.runs / match.target) * 100))
      : 0;

  const striker    = innings.batters.find((b) => b.isStriker);
  const nonStriker = innings.batters.find((b) => b.isNonStriker);
  const bowler     = innings.bowlers.find((b) => b.isCurrent);

  return (
    /* Hero card — pastel-sky fill during live chase */
    <Card className={cn(
      "overflow-hidden",
      isLiveChase ? "bg-pastel-sky border-lime-border" : "bg-white"
    )}>
      <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          {/* Primary Score Column */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-widest text-foreground-muted">
                {innings.battingTeam.name}
              </span>
              {match.status === "completed" ? (
                <Badge variant="live" className="uppercase tracking-widest text-[10px]">
                  Final
                </Badge>
              ) : match.status === "innings_break" ? (
                <Badge variant="reconnecting" className="uppercase tracking-widest text-[10px]">
                  Innings Break
                </Badge>
              ) : match.status === "scheduled" ? (
                <Badge variant="neutral" className="uppercase tracking-widest text-[10px]">
                  Pre-Match
                </Badge>
              ) : innings.innings === match.currentInnings ? (
                <ConnectionBadge state={connectionState} />
              ) : (
                <Badge variant="neutral" className="uppercase tracking-widest text-[10px]">
                  Innings Completed
                </Badge>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
              <span
                aria-label={`${innings.battingTeam.name} score ${innings.score.runs} for ${innings.score.wickets}`}
                className="text-5xl font-black leading-none tracking-tight text-foreground sm:text-6xl"
              >
                {innings.score.runs}
                <span className="text-foreground-subtle text-4xl sm:text-5xl font-normal">/</span>
                {innings.score.wickets}
              </span>
              <span className="font-mono text-lg text-foreground-muted">
                ({innings.score.overs} ov)
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs tabular-nums">
              <div>
                <span className="text-foreground-subtle">CRR </span>
                <span className="font-mono font-bold text-foreground">
                  {formatRunRate(innings.score.runRate)}
                </span>
              </div>
              {isLiveChase && (
                <>
                  <div>
                    <span className="text-foreground-subtle">RRR </span>
                    <span className="font-mono font-bold text-lime">
                      {formatRunRate(requiredRate)}
                    </span>
                  </div>
                  <div>
                    <span className="text-foreground-subtle">TARGET </span>
                    <span className="font-mono font-bold text-foreground">
                      {match.target}
                    </span>
                  </div>
                  {match.currentPartnership && (
                    <div>
                      <span className="text-foreground-subtle">P&apos;SHIP </span>
                      <span className="font-mono font-bold text-foreground">
                        {match.currentPartnership.runs}({match.currentPartnership.balls})
                      </span>
                    </div>
                  )}
                </>
              )}
              {innings.innings === 1 && match.status === "live" && (
                <>
                  {match.currentPartnership && (
                    <div>
                      <span className="text-foreground-subtle">P&apos;SHIP </span>
                      <span className="font-mono font-bold text-foreground">
                        {match.currentPartnership.runs}({match.currentPartnership.balls})
                      </span>
                    </div>
                  )}
                  <div className="text-foreground-muted">
                    Projected{" "}
                    <span className="font-mono font-bold text-foreground">
                      {innings.score.overs !== "0.0"
                        ? Math.round(innings.score.runRate * match.maxOvers)
                        : "—"}
                    </span>
                  </div>
                </>
              )}
              {innings.innings === 1 && match.status === "completed" && match.target > 0 && (
                <div className="text-foreground-muted">
                  Set target of{" "}
                  <span className="font-mono font-bold text-foreground">
                    {match.target}
                  </span>
                </div>
              )}
              {innings.innings === 1 && match.status === "scheduled" && (
                <div className="text-foreground-muted">
                  Waiting for the first delivery
                </div>
              )}
            </div>
          </div>

          {/* Match Result Banner */}
          {match.status === "completed" && (
            <div className="flex flex-col gap-1.5 rounded-2xl border border-live-border bg-pastel-mint px-5 py-4 shadow-sm lg:min-w-[280px]">
              <span className="text-[11px] font-bold uppercase tracking-widest text-live">
                Match Result
              </span>
              <p className="text-base font-black text-foreground">
                {match.resultSummary ?? "Match completed"}
              </p>
              {match.target > 0 && (
                <p className="font-mono text-[11px] text-foreground-muted tabular-nums">
                  Target was {match.target}
                </p>
              )}
            </div>
          )}

          {/* Innings Break Banner */}
          {match.status === "innings_break" && (
            <div className="flex flex-col gap-1.5 rounded-2xl border border-six-border bg-pastel-butter px-5 py-4 shadow-sm lg:min-w-[280px]">
              <span className="text-[11px] font-bold uppercase tracking-widest text-six">
                Innings Break
              </span>
              <p className="text-sm font-bold text-foreground tabular-nums">
                {match.target > 0
                  ? `${match.teamB.code} need ${match.target} runs in ${match.maxOvers} overs`
                  : "Second innings begins shortly"}
              </p>
            </div>
          )}

          {/* Chase Equation pill card */}
          {isLiveChase && (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-lime-border bg-surface px-4 py-4 shadow-sm lg:min-w-[300px]">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-lime">
                  <IconTarget size={13} />
                  Chase Equation
                </span>
                <span className="font-mono text-[11px] text-foreground-muted tabular-nums">
                  {chasePercent}% done
                </span>
              </div>

              <p className="text-sm font-semibold text-foreground tabular-nums">
                {innings.battingTeam.code} need{" "}
                <span className="font-mono font-black text-lime">{runsNeeded}</span>{" "}
                runs in{" "}
                <span className="font-mono font-black text-foreground">{ballsRemaining}</span>{" "}
                balls
              </p>

              <div
                role="progressbar"
                aria-valuenow={chasePercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Chase progress toward target"
                className="h-2.5 w-full overflow-hidden rounded-full bg-lime-border/30"
              >
                <div
                  className="h-full rounded-full bg-lime transition-[width] duration-300"
                  style={{ width: `${chasePercent}%` }}
                />
              </div>

              {match.lastWicket && (
                <p className="truncate text-[11px] text-foreground-subtle">
                  Last wkt: <span className="text-foreground-muted">{match.lastWicket}</span>
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Crease Strip — batters & bowler */}
      {innings.innings === match.currentInnings && (striker || nonStriker || bowler) && (
        <div className="grid divide-y divide-border border-t border-border bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {striker && (
            <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs tabular-nums">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-label="On strike"
                  className="h-2.5 w-2.5 shrink-0 rounded-full bg-live"
                />
                <span className="truncate font-bold text-foreground">
                  {striker.name}*
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 shrink-0">
                <span className="font-mono font-black text-foreground text-sm">
                  {striker.runs}({striker.balls})
                </span>
                <span className="font-mono text-[11px] text-foreground-subtle">
                  SR {formatStrikeRate(striker.runs, striker.balls)}
                </span>
              </div>
            </div>
          )}

          {nonStriker && (
            <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs tabular-nums">
              <span className="truncate font-semibold text-foreground-muted">
                {nonStriker.name}
              </span>
              <div className="flex items-baseline gap-1.5 shrink-0">
                <span className="font-mono font-bold text-foreground">
                  {nonStriker.runs}({nonStriker.balls})
                </span>
                <span className="font-mono text-[11px] text-foreground-subtle">
                  SR {formatStrikeRate(nonStriker.runs, nonStriker.balls)}
                </span>
              </div>
            </div>
          )}

          {bowler && (
            <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs tabular-nums">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-widest text-foreground-subtle">
                  Bowl
                </span>
                <span className="truncate font-semibold text-foreground">
                  {bowler.name}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 shrink-0">
                <span className="font-mono font-bold text-foreground">
                  {bowler.wickets}-{bowler.runs}
                </span>
                <span className="font-mono text-[11px] text-foreground-subtle">
                  ({bowler.overs}) · {formatEconomy(bowler.runs, bowler.legalBalls)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

