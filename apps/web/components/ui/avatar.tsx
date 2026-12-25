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
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold tracking-wider select-none",
        highlight
          ? "border-lime-border bg-lime-soft text-lime"
          : "border-border-strong bg-surface-elevated text-foreground-muted",
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
