import * as React from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant =
  | "neutral"
  | "lime"
  | "live"
  | "wicket"
  | "boundary"
  | "six"
  | "reconnecting"
  | "offline"
  | "stale"
  | "outline";

const badgeVariants: Record<BadgeVariant, string> = {
  neutral:      "bg-surface-elevated text-foreground-muted border-border",
  lime:         "bg-lime-soft text-lime border-lime-border",
  live:         "bg-live-soft text-live border-live-border",
  wicket:       "bg-wicket-soft text-wicket border-wicket-border",
  boundary:     "bg-boundary-soft text-boundary border-boundary-border",
  six:          "bg-six-soft text-six border-six-border",
  reconnecting: "bg-reconnecting-soft text-reconnecting border-reconnecting-border",
  offline:      "bg-offline-soft text-offline border-offline-border",
  stale:        "bg-stale-soft text-stale border-stale-border",
  outline:      "bg-transparent text-foreground-muted border-border-strong",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ className, variant = "neutral", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap",
        badgeVariants[variant],
        className
      )}
      {...props}
    />
  );
}
