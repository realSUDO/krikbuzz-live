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
    "bg-surface-elevated text-foreground border border-border-strong hover:bg-[#192921]",
  primary:
    "bg-lime text-lime-foreground font-semibold border border-lime hover:bg-lime-hover",
  secondary:
    "bg-lime-soft text-lime border border-lime-border hover:bg-[rgba(183,243,77,0.2)]",
  outline:
    "bg-transparent text-foreground border border-border-strong hover:bg-surface-elevated",
  ghost:
    "bg-transparent text-foreground-muted border border-transparent hover:text-foreground hover:bg-surface-elevated",
  destructive:
    "bg-wicket-soft text-wicket border border-wicket-border hover:bg-[rgba(239,68,68,0.22)]",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-2.5 text-xs gap-1.5 rounded-md",
  md: "h-10 px-3.5 text-sm gap-2 rounded-md",
  lg: "h-11 px-4 text-sm gap-2 rounded-md",
  icon: "h-9 w-9 p-0 rounded-md",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "default",
      size = "md",
      type = "button",
      ...props
    },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap font-medium transition-colors duration-150 select-none",
        "disabled:pointer-events-none disabled:opacity-45",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    />
  )
);

Button.displayName = "Button";
