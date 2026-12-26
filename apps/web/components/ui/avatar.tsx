import Image from "next/image";
import { resolveAvatarSrc, type AvatarRef } from "@krikbuzz/shared";
import { cn, getInitials } from "@/lib/utils";

const AVATAR_TONES = [
  "bg-boundary-soft text-boundary border-boundary/25",
  "bg-live-soft text-live border-live/25",
  "bg-six-soft text-six border-six/25",
  "bg-secondary-soft text-secondary border-secondary/25",
  "bg-lime-soft text-lime border-lime/25",
  "bg-surface-elevated text-foreground-muted border-border-strong",
];

function getToneForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length]!;
}

export function Avatar({
  name,
  src,
  className,
  highlight = false,
}: {
  name: string;
  src?: AvatarRef;
  className?: string;
  highlight?: boolean;
}) {
  const resolvedSrc = resolveAvatarSrc(src);

  if (resolvedSrc) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-7 w-7 shrink-0 overflow-hidden rounded-full border select-none",
          highlight ? "border-lime ring-1 ring-lime" : "border-border",
          className
        )}
      >
        <Image
          src={resolvedSrc}
          alt=""
          fill
          unoptimized
          sizes="64px"
          className="object-cover"
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold tracking-wider select-none",
        highlight
          ? "border-lime bg-lime text-lime-foreground shadow-sm"
          : getToneForName(name),
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
