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
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-sunken px-6 py-10 text-center",
        className
      )}
    >
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-foreground-subtle shadow-sm">
        <IconClock size={18} />
      </span>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-foreground-muted">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button variant="outline" size="sm" className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function SectionError({
  title = "Unable to load this section",
  description = "Could not retrieve the latest match data. Last synced deliveries remain safe.",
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
        "flex flex-col items-center justify-center rounded-xl border border-wicket-border bg-wicket-soft px-6 py-9 text-center",
        className
      )}
    >
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-wicket-border bg-surface text-wicket">
        <IconAlertTriangle size={18} />
      </span>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-foreground-muted">
        {description}
      </p>
      {onRetry && (
        <Button variant="destructive" size="sm" className="mt-5" onClick={onRetry}>
          <IconRefresh size={13} />
          Retry
        </Button>
      )}
    </div>
  );
}

export function ScoreboardSkeleton() {
  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-3 w-36" />
          <Skeleton className="h-9 w-56" />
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
          className="flex items-center gap-3 rounded-xl border border-border bg-surface-sunken px-3 py-3"
        >
          <Skeleton className="h-7 w-7 shrink-0 rounded-lg" />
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
