import { cn, getInitials } from "@/lib/utils";

export function Avatar({
  name,
  className,
  highlight = false,
}: {
  name: string;
  className?: string;
  highlight?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tracking-wider select-none",
        highlight
          ? "bg-lime text-lime-foreground shadow-sm"
          : "border border-border-strong bg-surface-elevated text-foreground-muted",
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
