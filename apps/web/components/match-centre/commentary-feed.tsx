import { cn } from "@/lib/utils";

/**
 * Single grounded AI commentary line for an individual delivery.
 * Non-blocking and zero-CLS: displays a crisp factual fallback until AI text arrives.
 */
export function CommentaryLine({
  commentary,
  fallbackText,
  leadName,
  isWicket = false,
  isBoundary = false,
}: {
  commentary: string | null;
  fallbackText?: string;
  leadName?: string;
  isWicket?: boolean;
  isBoundary?: boolean;
}) {
  const text = commentary ?? fallbackText ?? "Update incoming";

  return (
    <p
      className={cn(
        "text-[13.5px] leading-[1.5] break-words",
        !commentary
          ? "text-foreground-subtle"
          : isWicket
            ? "font-semibold text-foreground"
            : isBoundary
              ? "font-medium text-foreground"
              : "text-foreground-muted"
      )}
    >
      {leadName && (
        <>
          <span className="font-semibold text-foreground">{leadName}</span>
          <span aria-hidden="true" className="mx-1.5 text-foreground-subtle">
            ·
          </span>
        </>
      )}
      {text}
    </p>
  );
}
