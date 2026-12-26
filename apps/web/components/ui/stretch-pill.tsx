"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useReducedMotion } from "framer-motion";
import {
  EASE_OUT_EXPO,
  SPRING_STRETCH_LEAD,
  SPRING_STRETCH_TRAIL,
} from "@/lib/motion";
import { cn } from "@/lib/utils";

type PillBounds = {
  left: number;
  right: number;
  top: number;
  height: number;
  direction: "left" | "right" | "none";
};

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Liquid horizontal stretch pill indicator.
 * Animates independent `left` and `right` edges relative to `containerRef`:
 * the leading edge races ahead while the trailing edge follows softly,
 * creating a crisp elastic stretch without distorting rounded pill caps.
 */
export function StretchPill({
  containerRef,
  activeSelector,
  activeKey,
  className,
  mode = "fill",
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  activeSelector: string;
  activeKey: string;
  className?: string;
  /** "fill" matches button height/top; "underline" sticks strictly to bottom edge. */
  mode?: "fill" | "underline";
}) {
  const [bounds, setBounds] = useState<PillBounds | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const prevLeftRef = useRef<number | null>(null);
  const hasMountedRef = useRef(false);
  const reducedMotion = useReducedMotion();

  const measure = useCallback(
    (animateDirection: boolean) => {
      const container = containerRef.current;
      if (!container) return;
      const target = container.querySelector<HTMLElement>(activeSelector);
      if (!target) return;

      const cRect = container.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      // Ignore hidden / collapsed containers (e.g. responsive lg:hidden)
      if (cRect.width === 0 || tRect.width === 0) return;

      const left = tRect.left - cRect.left;
      const right = cRect.right - tRect.right;
      const top = tRect.top - cRect.top;
      const height = tRect.height;

      let direction: PillBounds["direction"] = "none";
      const prevLeft = prevLeftRef.current;
      if (animateDirection && prevLeft !== null) {
        if (left > prevLeft + 1) direction = "right";
        else if (left < prevLeft - 1) direction = "left";
      }

      // Subtle liquid volume-conserving vertical squash while stretching across tabs
      if (
        mode === "fill" &&
        direction !== "none" &&
        !reducedMotion &&
        pillRef.current &&
        prevLeft !== null
      ) {
        const distance = Math.abs(left - prevLeft);
        const squash = Math.max(0.89, 1 - Math.min(0.11, distance / 2400));
        animate(
          pillRef.current,
          { scaleY: [1, squash, 1.03, 1] },
          { duration: 0.42, times: [0, 0.28, 0.72, 1], ease: EASE_OUT_EXPO }
        );
      }

      prevLeftRef.current = left;
      setBounds({ left, right, top, height, direction });
    },
    [containerRef, activeSelector, mode, reducedMotion]
  );

  useIsoLayoutEffect(() => {
    measure(hasMountedRef.current);
    hasMountedRef.current = true;
  }, [activeKey, measure]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      measure(false);
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [containerRef, measure]);

  if (!bounds) return null;

  const transition =
    bounds.direction === "right"
      ? {
          left: SPRING_STRETCH_TRAIL,
          right: SPRING_STRETCH_LEAD,
          top: SPRING_STRETCH_LEAD,
          height: SPRING_STRETCH_LEAD,
        }
      : bounds.direction === "left"
        ? {
            left: SPRING_STRETCH_LEAD,
            right: SPRING_STRETCH_TRAIL,
            top: SPRING_STRETCH_LEAD,
            height: SPRING_STRETCH_LEAD,
          }
        : { duration: 0 };

  return (
    <motion.span
      ref={pillRef}
      aria-hidden="true"
      initial={false}
      animate={
        mode === "underline"
          ? { left: bounds.left, right: bounds.right }
          : {
              left: bounds.left,
              right: bounds.right,
              top: bounds.top,
              height: bounds.height,
            }
      }
      transition={transition}
      style={{ willChange: "left, right, transform" }}
      className={cn(
        "pointer-events-none absolute",
        mode === "underline" ? "bottom-0" : "",
        className
      )}
    />
  );
}
