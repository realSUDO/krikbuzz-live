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
    <div>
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
      {(viewState === "empty" ||
        (viewState === "ready" && sliced.length === 0)) && (
        <div className="p-4">
          <SectionEmpty
            title="No standings yet"
            description="Be the first to predict an over. Points settle automatically after each over."
            className="py-7"
          />
        </div>
      )}

      {viewState === "ready" && sliced.length > 0 && (
        <>
          {/* Compact Top-3 Podium Strip when at least 3 fans are ranked */}
          {sliced.length >= 3 && (
            <div className="grid grid-cols-3 items-end gap-2 border-b border-hairline bg-surface-sunken/70 px-3 pt-4 pb-3">
              {[sliced[1]!, sliced[0]!, sliced[2]!].map((entry) => {
                const isFirst = entry.rank === 1;
                const isSelf = currentUser?.id === entry.userId;
                return (
                  <div
                    key={entry.userId}
                    className={cn(
                      "flex flex-col items-center rounded-xl border px-2 py-2.5 text-center",
                      isFirst
                        ? "border-six/40 bg-six-soft/60 pb-3"
                        : "border-border bg-surface"
                    )}
                  >
                    <span
                      className={cn(
                        "mb-1.5 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none",
                        isFirst
                          ? "bg-six-soft text-six"
                          : entry.rank === 2
                            ? "bg-surface-elevated text-foreground"
                            : "bg-secondary-soft text-secondary"
                      )}
                    >
                      #{entry.rank}
                    </span>
                    <Avatar
                      name={entry.name}
                      src={entry.image}
                      highlight={isSelf}
                      className={cn(isFirst ? "h-9 w-9 text-[11px]" : "h-7 w-7 text-[9px]")}
                    />
                    <p
                      className={cn(
                        "mt-1.5 max-w-full truncate text-[11.5px] font-semibold",
                        isSelf ? "text-lime" : "text-foreground"
                      )}
                    >
                      {entry.name}
                    </p>
                    <p className="font-mono text-[12px] font-bold text-foreground tabular-nums">
                      {entry.points} <span className="text-[10px] font-normal text-foreground-subtle">pts</span>
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          <div className="kb-scroll overflow-x-auto">
            <table className="w-full min-w-[280px] border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-foreground/[0.08] bg-foreground/[0.025] text-[10px] font-bold uppercase tracking-wider text-foreground-subtle">
                  <th scope="col" className="w-10 px-3 py-2 text-center">#</th>
                  <th scope="col" className="px-2 py-2">Fan</th>
                  <th scope="col" className="hidden px-2 py-2 text-right sm:table-cell">Exact</th>
                  <th scope="col" className="px-2 py-2 text-right">Picks</th>
                  <th scope="col" className="px-3.5 py-2 text-right">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-foreground/[0.07]">
                {(sliced.length >= 3 ? sliced.slice(3) : sliced).map((entry) => {
                  const isSelf = currentUser?.id === entry.userId;
                  return (
                    <tr
                      key={entry.userId}
                      className={cn(
                        "transition-colors hover:bg-surface-sunken/80",
                        isSelf && "bg-lime-soft/35"
                      )}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={cn(
                            "inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-bold",
                            entry.rank === 1
                              ? "bg-six-soft text-six"
                              : entry.rank === 2
                                ? "bg-surface-elevated text-foreground"
                                : entry.rank === 3
                                  ? "bg-secondary-soft text-secondary"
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
                            src={entry.image}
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
                            <span className="font-mono text-[9px] font-bold uppercase text-lime">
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
                      <td className="px-3.5 py-2.5 text-right font-mono text-[13px] font-bold text-foreground">
                        {entry.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {userOutsideSlice && userEntry && (
            <div className="flex items-center justify-between gap-2 border-t border-border bg-lime-soft/35 px-4 py-2 text-xs tabular-nums">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-lime">
                  #{userEntry.rank}
                </span>
                <span className="font-semibold text-foreground">
                  {userEntry.name} (You)
                </span>
              </div>
              <span className="font-mono font-bold text-lime">
                {userEntry.points} pts
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );

  if (embedded) return innerBody;

  return (
    <Card tone="butter" className="overflow-hidden">
      <CardHeader>
        <div className="flex items-center gap-2">
          <IconTrophy size={15} className="text-six" />
          <CardTitle>Standings</CardTitle>
        </div>
        <span className="font-mono text-[11px] font-medium text-foreground-subtle tabular-nums">
          {entries.length} fans
        </span>
      </CardHeader>
      {innerBody}
    </Card>
  );
}
