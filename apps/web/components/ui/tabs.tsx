"use client";

import * as React from "react";
import { StretchPill } from "@/components/ui/stretch-pill";
import { cn } from "@/lib/utils";

export interface TabOption<T extends string> {
  value: T;
  label: string;
  badge?: string | number;
  icon?: React.ReactNode;
}

/**
 * Keyboard-accessible pill tablist matching the Cricbuzz Pastel filter/pill language.
 * Uses a liquid StretchPill indicator that elongates along the travel axis.
 * Supports ArrowLeft/ArrowRight/Home/End.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  idPrefix,
  className,
  size = "md",
}: {
  items: TabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  idPrefix: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    let nextIndex = index;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % items.length;
    else if (e.key === "ArrowLeft")
      nextIndex = (index - 1 + items.length) % items.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = items.length - 1;
    else return;

    e.preventDefault();
    onChange(items[nextIndex].value);
    buttonRefs.current[nextIndex]?.focus();
  }

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex items-center gap-1 rounded-xl border border-foreground/[0.08] bg-foreground/[0.04] p-1",
        className
      )}
    >
      <StretchPill
        containerRef={containerRef}
        activeSelector='[aria-selected="true"]'
        activeKey={value}
        className="rounded-lg bg-surface shadow-xs"
      />
      {items.map((item, idx) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            id={`${idPrefix}-tab-${item.value}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${item.value}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "relative z-10 inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors duration-150",
              size === "sm"
                ? "h-7 px-3 text-xs"
                : "h-8 px-3.5 text-xs sm:text-sm",
              active
                ? "text-foreground"
                : "text-foreground-muted hover:text-foreground"
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums",
                    active
                      ? "bg-surface-elevated text-foreground-muted"
                      : "bg-surface/60 text-foreground-subtle"
                  )}
                >
                  {item.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
