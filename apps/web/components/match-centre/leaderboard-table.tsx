import type { LeaderboardEntry, PublicUser } from "@krikbuzz/shared";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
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

  const content = (
    <>
      {viewState === "loading" && (
        <div className="p-4">
          <ListSkeleton rows={5} />
        </div>
      )}
      {viewState === "error" && (
        <div className="p-4">
          <SectionError title="Leaderboard unavailable" onRetry={onRetry} />
        </div>
      )}
      {viewState === "empty" && (
        <div className="p-4">
          <SectionEmpty
            title="No standings yet"
            description="Predictions settle after each completed over and rankings update automatically."
          />
        </div>
      )}

      {viewState === "ready" && (
        <div className="kb-scroll overflow-x-auto">
          <table className="w-full min-w-[290px] border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-border bg-surface-sunken text-[10px] font-semibold uppercase tracking-[0.1em] text-foreground-subtle">
                <th scope="col" className="w-10 px-3 py-2 text-center">
                  #
                </th>
                <th scope="col" className="px-2 py-2">
                  Fan
                </th>
                <th scope="col" className="hidden px-2 py-2 text-right sm:table-cell">
                  Exact
                </th>
                <th scope="col" className="px-2 py-2 text-right">
                  Picks
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Pts
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {sliced.map((entry) => {
                const isSelf = currentUser?.id === entry.userId;
                return (
                  <tr
                    key={entry.userId}
                    className={cn(
                      "transition-colors hover:bg-surface-elevated/50",
                      isSelf && "bg-lime-soft/35"
                    )}
                  >
                    <td className="px-3 py-2.5 text-center font-mono font-semibold">
                      <span
                        className={cn(
                          entry.rank === 1
                            ? "text-lime"
                            : entry.rank <= 3
                              ? "text-foreground"
                              : "text-foreground-subtle"
                        )}
                      >
                        {entry.rank}
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex items-center gap-2">
                        <Avatar
                          name={entry.name}
                          highlight={isSelf}
                          className="h-6 w-6 text-[9px]"
                        />
                        <span
                          className={cn(
                            "truncate font-medium",
                            isSelf ? "text-lime" : "text-foreground"
                          )}
                        >
                          {entry.name}
                        </span>
                        {isSelf && (
                          <span className="rounded-sm bg-lime-soft px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-lime">
                            You
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="hidden px-2 py-2.5 text-right font-mono text-foreground-muted sm:table-cell">
                      {entry.exactHits}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-foreground-subtle">
                      {entry.predictionsCount}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-sm font-semibold text-foreground">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {userOutsideSlice && userEntry && (
            <div className="flex items-center justify-between gap-2 border-t border-lime-border/60 bg-lime-soft/30 px-3 py-2 text-xs tabular-nums">
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold text-lime">
                  #{userEntry.rank}
                </span>
                <span className="font-medium text-foreground">
                  {userEntry.name} (You)
                </span>
              </div>
              <span className="font-mono font-semibold text-lime">
                {userEntry.points} pts
              </span>
            </div>
          )}

          <div className="border-t border-border bg-surface-sunken px-3 py-2 text-[10px] text-foreground-subtle">
            Public display names only · Tie-break: total points, exact hits
          </div>
        </div>
      )}
    </>
  );

  if (embedded) return content;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <IconTrophy size={14} className="text-lime" />
          <CardTitle>Match Leaderboard</CardTitle>
        </div>
        <Badge variant="neutral" className="font-mono tabular-nums">
          {entries.length} fans
        </Badge>
      </CardHeader>
      {content}
    </Card>
  );
}
