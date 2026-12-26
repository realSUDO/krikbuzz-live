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
    bannerBody: (time: string) => string;
    bannerClass: string;
  }
> = {
  live: {
    label: "Live",
    badgeVariant: "live",
    bannerTitle: "Connected live",
    bannerBody: (time) => `Updated at ${time}.`,
    bannerClass: "",
  },
  reconnecting: {
    label: "Reconnecting",
    badgeVariant: "reconnecting",
    bannerTitle: "Reconnecting to match feed",
    bannerBody: () =>
      "Holding your last synced ball. Any missed deliveries catch up automatically once connected.",
    bannerClass: "border-reconnecting-border bg-reconnecting-soft text-foreground",
  },
  offline: {
    label: "Offline",
    badgeVariant: "offline",
    bannerTitle: "Offline — showing cached scoreboard",
    bannerBody: (time) =>
      time
        ? `Last updated at ${time}. Predictions, chat, and Ask AI are paused until you reconnect.`
        : "Predictions, chat, and Ask AI are paused until you reconnect.",
    bannerClass: "border-offline-border bg-offline-soft text-foreground",
  },
  stale: {
    label: "Stale",
    badgeVariant: "stale",
    bannerTitle: "Live feed delayed",
    bannerBody: (time) =>
      time
        ? `No new updates since ${time}. Scoreboard may be behind live play.`
        : "Scoreboard may be behind live play.",
    bannerClass: "border-stale-border bg-stale-soft text-foreground",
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
        "uppercase tracking-widest",
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
      )}
    >
      {state === "live" && (
        <span
          aria-hidden="true"
          className="kb-live-dot h-1.5 w-1.5 rounded-full"
        />
      )}
      {state === "reconnecting" && <IconRefresh size={11} className="animate-spin" />}
      {state === "offline"      && <IconWifiOff size={11} />}
      {state === "stale"        && <IconClock   size={11} />}
      <span>{meta.label}</span>
    </Badge>
  );
}

export function ConnectionBanner({
  state,
  lastSyncedAt,
  onReconnect,
}: {
  state: ConnectionState;
  lastSeq?: number;
  lastSyncedAt: string | null;
  onReconnect?: () => void;
}) {
  if (state === "live") return null;
  const meta = STATUS_META[state];
  const time = lastSyncedAt ? formatClockTime(lastSyncedAt) : "";

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs shadow-sm",
        meta.bannerClass
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 shrink-0">
          {state === "reconnecting" && <IconRefresh size={14} className="text-reconnecting animate-spin" />}
          {state === "offline"      && <IconWifiOff size={14} className="text-offline" />}
          {state === "stale"        && <IconClock   size={14} className="text-stale"   />}
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{meta.bannerTitle}</p>
          <p className="mt-0.5 text-foreground-muted tabular-nums">
            {meta.bannerBody(time)}
          </p>
        </div>
      </div>

      {onReconnect && (
        <Button variant="outline" size="sm" onClick={onReconnect} className="shrink-0">
          <IconRefresh size={12} />
          Reconnect
        </Button>
      )}
    </div>
  );
}
