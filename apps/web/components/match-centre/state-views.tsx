import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { IconAlertTriangle, IconClock, IconRefresh } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export function SectionEmpty({
  title,
  description,
  actionLabel,
  onAction,
  className,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center rounded-md border border-dashed border-border-strong bg-surface-sunken/70 px-5 py-8 text-center",
        className
      )}
    >
      <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-elevated text-foreground-subtle">
        <IconClock size={16} />
      </span>
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 max-w-xs text-xs leading-relaxed text-foreground-muted">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={onAction}
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function SectionError({
  title = "Unable to load this section",
  description = "We could not retrieve the latest match data. Your last synced deliveries remain safe.",
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-md border border-wicket-border bg-wicket-soft/50 px-5 py-7 text-center",
        className
      )}
    >
      <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-full border border-wicket-border bg-wicket-soft text-wicket">
        <IconAlertTriangle size={16} />
      </span>
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-foreground-muted">
        {description}
      </p>
      {onRetry && (
        <Button
          variant="destructive"
          size="sm"
          className="mt-4"
          onClick={onRetry}
        >
          <IconRefresh size={13} />
          Retry
        </Button>
      )}
    </div>
  );
}

export function ScoreboardSkeleton() {
  return (
    <div className="space-y-4 rounded-lg border border-border bg-surface p-5">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-3 w-36" />
          <Skeleton className="h-7 w-56" />
        </div>
        <Skeleton className="h-6 w-20" />
      </div>
      <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Skeleton className="h-11 w-40" />
          <Skeleton className="h-4 w-56" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 rounded-md border border-border bg-surface-sunken px-3 py-3"
        >
          <Skeleton className="h-7 w-7 shrink-0 rounded-sm" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-12" />
        </div>
      ))}
    </div>
  );
}
