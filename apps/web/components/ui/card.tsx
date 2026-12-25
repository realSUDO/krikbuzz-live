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
  surface: "bg-surface border border-border shadow-sm",
  sky: "bg-pastel-sky border border-transparent",
  periwinkle: "bg-pastel-periwinkle border border-transparent",
  mint: "bg-pastel-mint border border-transparent",
  peach: "bg-pastel-peach border border-transparent",
  butter: "bg-pastel-butter border border-transparent",
  rose: "bg-pastel-rose border border-transparent",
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
        "flex items-center justify-between gap-3 px-4 pt-3.5 pb-2.5",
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
        "text-[13px] font-bold tracking-tight text-foreground",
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
