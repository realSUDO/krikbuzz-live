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
  formatEconomy,
  formatRunRate,
  formatStrikeRate,
} from "@/lib/utils";

function parseLegalBalls(overs: string): number {
  const [completedStr, ballsStr] = overs.split(".");
  const completed = Number.parseInt(completedStr ?? "0", 10) || 0;
  const rem = Number.parseInt(ballsStr ?? "0", 10) || 0;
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
  const isLiveChase = innings.innings === 2 && match.status === "live";
  const legalBallsBowled = parseLegalBalls(innings.score.overs);
  const maxLegalBalls = match.maxOvers * 6;
  const ballsRemaining = Math.max(0, maxLegalBalls - legalBallsBowled);
  const runsNeeded = Math.max(0, match.target - innings.score.runs);
  const requiredRate =
    ballsRemaining > 0 ? runsNeeded / (ballsRemaining / 6) : 0;
  const chasePercent = Math.min(
    100,
    Math.round((innings.score.runs / match.target) * 100)
  );

  const striker = innings.batters.find((b) => b.isStriker);
  const nonStriker = innings.batters.find((b) => b.isNonStriker);
  const bowler = innings.bowlers.find((b) => b.isCurrent);

  return (
    <Card className="overflow-hidden border-border-strong/70 bg-surface">
      <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          {/* Primary Score Column */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-foreground-muted">
                {innings.battingTeam.name}
              </span>
              {innings.innings === match.currentInnings ? (
                <ConnectionBadge state={connectionState} />
              ) : (
                <Badge variant="neutral" className="uppercase tracking-[0.08em]">
                  Innings Completed
                </Badge>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
              <span
                aria-label={`${innings.battingTeam.name} score ${innings.score.runs} for ${innings.score.wickets}`}
                className="text-4xl font-semibold leading-none tracking-[-0.03em] text-foreground sm:text-5xl"
              >
                {innings.score.runs}
                <span className="text-foreground-subtle">/</span>
                {innings.score.wickets}
              </span>
              <span className="font-mono text-base text-foreground-muted sm:text-lg">
                ({innings.score.overs} ov)
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs tabular-nums">
              <div>
                <span className="text-foreground-subtle">CRR </span>
                <span className="font-mono font-semibold text-foreground">
                  {formatRunRate(innings.score.runRate)}
                </span>
              </div>
              {isLiveChase && (
                <>
                  <div>
                    <span className="text-foreground-subtle">RRR </span>
                    <span className="font-mono font-semibold text-lime">
                      {formatRunRate(requiredRate)}
                    </span>
                  </div>
                  <div>
                    <span className="text-foreground-subtle">TARGET </span>
                    <span className="font-mono font-semibold text-foreground">
                      {match.target}
                    </span>
                  </div>
                  <div>
                    <span className="text-foreground-subtle">P&apos;SHIP </span>
                    <span className="font-mono font-semibold text-foreground">
                      {match.currentPartnership.runs}({match.currentPartnership.balls})
                    </span>
                  </div>
                </>
              )}
              {innings.innings === 1 && (
                <div className="text-foreground-muted">
                  Set target of{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {innings.score.runs + 1}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Chase Equation & Progress (Innings 2) */}
          {isLiveChase && (
            <div className="flex flex-col gap-2.5 rounded-md border border-border bg-surface-sunken px-4 py-3 lg:min-w-[300px]">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-foreground-subtle">
                  <IconTarget size={13} className="text-lime" />
                  Chase Equation
                </span>
                <span className="font-mono text-[11px] text-foreground-muted tabular-nums">
                  {chasePercent}% of target
                </span>
              </div>

              <p className="text-sm font-medium text-foreground tabular-nums">
                {innings.battingTeam.code} need{" "}
                <span className="font-mono font-semibold text-lime">
                  {runsNeeded}
                </span>{" "}
                runs in{" "}
                <span className="font-mono font-semibold text-foreground">
                  {ballsRemaining}
                </span>{" "}
                balls
              </p>

              <div
                role="progressbar"
                aria-valuenow={chasePercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Chase progress toward target"
                className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated"
              >
                <div
                  className="h-full rounded-full bg-lime transition-[width] duration-300"
                  style={{ width: `${chasePercent}%` }}
                />
              </div>

              <p className="truncate text-[11px] text-foreground-subtle">
                Last wkt: <span className="text-foreground-muted">{match.lastWicket}</span>
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Broadcast Crease Strip */}
      {innings.innings === match.currentInnings && (striker || nonStriker || bowler) && (
        <div className="grid divide-y divide-border border-t border-border bg-surface-sunken sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {striker && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs tabular-nums">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  aria-label="On strike"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime"
                />
                <span className="truncate font-semibold text-foreground">
                  {striker.name}*
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 shrink-0">
                <span className="font-mono font-semibold text-foreground">
                  {striker.runs}({striker.balls})
                </span>
                <span className="font-mono text-[11px] text-foreground-subtle">
                  SR {formatStrikeRate(striker.runs, striker.balls)}
                </span>
              </div>
            </div>
          )}

          {nonStriker && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs tabular-nums">
              <span className="truncate font-medium text-foreground-muted">
                {nonStriker.name}
              </span>
              <div className="flex items-baseline gap-1.5 shrink-0">
                <span className="font-mono font-semibold text-foreground">
                  {nonStriker.runs}({nonStriker.balls})
                </span>
                <span className="font-mono text-[11px] text-foreground-subtle">
                  SR {formatStrikeRate(nonStriker.runs, nonStriker.balls)}
                </span>
              </div>
            </div>
          )}

          {bowler && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs tabular-nums">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-foreground-subtle">
                  Bowl
                </span>
                <span className="truncate font-medium text-foreground">
                  {bowler.name}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 shrink-0">
                <span className="font-mono font-semibold text-foreground">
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
