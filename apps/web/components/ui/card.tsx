import * as React from "react";
import { cn } from "@/lib/utils";

export type CardTone =
  | "surface"
  | "sky"
  | "periwinkle"
  | "mint"
  | "peach"
  | "butter"
  | "rose";

const toneClasses: Record<CardTone, string> = {
  surface:    "bg-surface border border-border",
  sky:        "bg-pastel-sky border border-pastel-sky-border",
  periwinkle: "bg-pastel-periwinkle border border-pastel-periwinkle-border",
  mint:       "bg-pastel-mint border border-pastel-mint-border",
  peach:      "bg-pastel-peach border border-pastel-peach-border",
  butter:     "bg-pastel-butter border border-pastel-butter-border",
  rose:       "bg-pastel-rose border border-pastel-rose-border",
};

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: CardTone;
}

export function Card({ className, tone = "surface", ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-2xl text-foreground",
        toneClasses[tone],
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-b border-hairline px-4 py-3",
        className
      )}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "text-base font-semibold leading-snug tracking-[-0.015em] text-foreground",
        className
      )}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-4 pb-4", className)} {...props} />;
}
