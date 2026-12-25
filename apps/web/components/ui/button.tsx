import * as React from "react";
import { cn } from "@/lib/utils";

type ButtonVariant =
  | "default"
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive";

type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  default:
    "bg-surface text-foreground border border-border-strong hover:bg-surface-elevated shadow-sm",
  primary:
    "bg-lime text-lime-foreground font-semibold border border-lime hover:bg-lime-hover shadow-sm",
  secondary:
    "bg-secondary-soft text-secondary border border-secondary-border hover:bg-[#FFD9C5]",
  outline:
    "bg-surface text-foreground border border-border-strong hover:bg-surface-elevated shadow-sm",
  ghost:
    "bg-transparent text-foreground-muted border border-transparent hover:text-foreground hover:bg-surface-elevated",
  destructive:
    "bg-wicket-soft text-wicket border border-wicket-border hover:bg-[#FFD0DB]",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm:   "h-8 px-3 text-xs gap-1.5 rounded-full",
  md:   "h-10 px-4 text-sm gap-2 rounded-full",
  lg:   "h-11 px-5 text-sm gap-2 rounded-full font-medium",
  icon: "h-9 w-9 p-0 rounded-full",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = "default", size = "md", type = "button", ...props },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap font-medium transition-colors duration-150 select-none",
        "disabled:pointer-events-none disabled:opacity-40",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = "Button";
