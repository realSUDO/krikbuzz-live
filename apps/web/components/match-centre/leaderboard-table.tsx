import type { LeaderboardEntry, PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTrophy } from "@/components/ui/icons";
import {
  ListSkeleton,
  SectionEmpty,
  SectionError,
} from "@/components/match-centre/state-views";
import type { ViewState } from "@/components/match-centre/types";
import { cn } from "@/lib/utils";

export function LeaderboardTable({
  entries,
  currentUser,
  viewState = "ready",
  onRetry,
  limit,
  embedded = false,
}: {
  entries: LeaderboardEntry[];
  currentUser: PublicUser | null;
  viewState?: ViewState;
  onRetry?: () => void;
  limit?: number;
  embedded?: boolean;
}) {
  const sliced = limit ? entries.slice(0, limit) : entries;
  const userEntry = currentUser
    ? entries.find((entry) => entry.userId === currentUser.id)
    : undefined;
  const userOutsideSlice =
    userEntry && !sliced.some((entry) => entry.userId === userEntry.userId);

  const innerBody = (
    <div className={cn("space-y-3", embedded ? "p-3" : "px-4 pb-4")}>
      {viewState === "loading" && (
        <div className="rounded-xl bg-surface p-3 shadow-xs">
          <ListSkeleton rows={5} />
        </div>
      )}
      {viewState === "error" && (
        <SectionError title="Leaderboard unavailable" onRetry={onRetry} />
      )}
      {viewState === "empty" && (
        <SectionEmpty
          title="No standings yet"
          description="Predictions settle after each completed over and rankings update automatically."
        />
      )}

      {viewState === "ready" && sliced.length === 0 && (
        <SectionEmpty
          title="No standings yet"
          description="Be the first to predict an over — points settle automatically after each over."
        />
      )}

      {viewState === "ready" && sliced.length > 0 && (
        <>
          <div className="kb-scroll overflow-x-auto rounded-xl bg-surface shadow-xs">
            <table className="w-full min-w-[280px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                  <th scope="col" className="w-11 px-3 py-2.5 text-center">#</th>
                  <th scope="col" className="px-2 py-2.5">Fan</th>
                  <th scope="col" className="hidden px-2 py-2.5 text-right sm:table-cell">Exact</th>
                  <th scope="col" className="px-2 py-2.5 text-right">Picks</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {sliced.map((entry) => {
                  const isSelf = currentUser?.id === entry.userId;
                  return (
                    <tr
                      key={entry.userId}
                      className={cn(
                        "transition-colors hover:bg-surface-sunken",
                        isSelf && "bg-pastel-sky/50"
                      )}
                    >
                      <td className="px-3 py-3 text-center">
                        <span
                          className={cn(
                            "inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-black",
                            entry.rank === 1
                              ? "bg-pastel-butter text-six"
                              : entry.rank === 2
                                ? "bg-surface-elevated text-foreground"
                                : entry.rank === 3
                                  ? "bg-pastel-peach text-secondary"
                                  : "text-foreground-subtle"
                          )}
                        >
                          {entry.rank}
                        </span>
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex items-center gap-2">
                          <Avatar
                            name={entry.name}
                            highlight={isSelf}
                            className="h-6 w-6 text-[9px]"
                          />
                          <span
                            className={cn(
                              "truncate font-semibold",
                              isSelf ? "text-lime" : "text-foreground"
                            )}
                          >
                            {entry.name}
                          </span>
                          {isSelf && (
                            <span className="rounded-full bg-pastel-sky px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-lime">
                              You
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="hidden px-2 py-3 text-right font-mono text-foreground-muted sm:table-cell">
                        {entry.exactHits}
                      </td>
                      <td className="px-2 py-3 text-right font-mono text-foreground-subtle">
                        {entry.predictionsCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-black text-foreground">
                        {entry.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {userOutsideSlice && userEntry && (
            <div className="flex items-center justify-between gap-2 rounded-full bg-surface px-4 py-2 text-xs shadow-xs tabular-nums">
              <div className="flex items-center gap-2">
                <span className="font-mono font-black text-lime">
                  #{userEntry.rank}
                </span>
                <span className="font-semibold text-foreground">
                  {userEntry.name} (You)
                </span>
              </div>
              <span className="font-mono font-black text-lime">
                {userEntry.points} pts
              </span>
            </div>
          )}

          <div className="rounded-full bg-surface px-4 py-1.5 text-center text-[10px] font-medium text-foreground-subtle shadow-xs">
            Public display names only · Tie-break: points, exact hits
          </div>
        </>
      )}
    </div>
  );

  if (embedded) return innerBody;

  return (
    <Card tone="butter">
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-six shadow-xs">
            <IconTrophy size={14} />
          </span>
          <CardTitle>Match Leaderboard</CardTitle>
        </div>
        <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground-muted shadow-xs tabular-nums">
          {entries.length} fans
        </span>
      </CardHeader>
      {innerBody}
    </Card>
  );
}
