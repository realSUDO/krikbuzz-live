import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  IconClock,
  IconRefresh,
  IconWifiOff,
} from "@/components/ui/icons";
import type { ConnectionState } from "@/components/match-centre/types";
import { cn, formatClockTime } from "@/lib/utils";

const STATUS_META: Record<
  ConnectionState,
  {
    label: string;
    badgeVariant: BadgeVariant;
    bannerTitle: string;
    bannerBody: (seq: number, time: string) => string;
    bannerClass: string;
  }
> = {
  live: {
    label: "Live",
    badgeVariant: "lime",
    bannerTitle: "Connected live",
    bannerBody: (seq, time) => `Synced through seq #${seq} at ${time} UTC.`,
    bannerClass: "",
  },
  reconnecting: {
    label: "Reconnecting",
    badgeVariant: "reconnecting",
    bannerTitle: "Reconnecting to match feed",
    bannerBody: (seq) =>
      `Holding last synced ball (seq #${seq}). Any missed deliveries will replay in exact order once connected.`,
    bannerClass:
      "border-[rgba(234,179,8,0.35)] bg-reconnecting-soft text-foreground",
  },
  offline: {
    label: "Offline",
    badgeVariant: "offline",
    bannerTitle: "Offline — showing cached scoreboard",
    bannerBody: (seq, time) =>
      `Last synced at seq #${seq} (${time} UTC). Predictions, chat, and Ask the Match are paused until connectivity returns.`,
    bannerClass:
      "border-[rgba(148,163,155,0.35)] bg-offline-soft text-foreground",
  },
  stale: {
    label: "Stale",
    badgeVariant: "stale",
    bannerTitle: "Match feed is stale",
    bannerBody: (seq, time) =>
      `No new frame received since seq #${seq} (${time} UTC). Scoreboard may be behind live play.`,
    bannerClass:
      "border-[rgba(249,115,22,0.35)] bg-stale-soft text-foreground",
  },
};

export function ConnectionBadge({
  state,
  compact = false,
}: {
  state: ConnectionState;
  compact?: boolean;
}) {
  const meta = STATUS_META[state];

  return (
    <Badge
      variant={meta.badgeVariant}
      aria-live="polite"
      className={cn(
        "uppercase tracking-[0.08em]",
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
      )}
    >
      {state === "live" && (
        <span
          aria-hidden="true"
          className="kb-live-dot h-1.5 w-1.5 rounded-full bg-lime"
        />
      )}
      {state === "reconnecting" && (
        <IconRefresh size={11} className="animate-spin" />
      )}
      {state === "offline" && <IconWifiOff size={11} />}
      {state === "stale" && <IconClock size={11} />}
      <span>{meta.label}</span>
    </Badge>
  );
}

export function ConnectionBanner({
  state,
  lastSeq,
  lastSyncedAt,
  onReconnect,
}: {
  state: ConnectionState;
  lastSeq: number;
  lastSyncedAt: string;
  onReconnect?: () => void;
}) {
  if (state === "live") return null;
  const meta = STATUS_META[state];
  const time = formatClockTime(lastSyncedAt);

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-xs",
        meta.bannerClass
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 shrink-0">
          {state === "reconnecting" && (
            <IconRefresh size={14} className="text-reconnecting animate-spin" />
          )}
          {state === "offline" && (
            <IconWifiOff size={14} className="text-offline" />
          )}
          {state === "stale" && <IconClock size={14} className="text-stale" />}
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{meta.bannerTitle}</p>
          <p className="mt-0.5 text-foreground-muted tabular-nums">
            {meta.bannerBody(lastSeq, time)}
          </p>
        </div>
      </div>

      {onReconnect && (
        <Button
          variant="outline"
          size="sm"
          onClick={onReconnect}
          className="shrink-0"
        >
          <IconRefresh size={12} />
          Reconnect
        </Button>
      )}
    </div>
  );
}
