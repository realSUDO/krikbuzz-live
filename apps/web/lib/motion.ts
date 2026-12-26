import type { Transition } from "framer-motion";

/**
 * Shared physics tokens for Krikbuzz Live motion language.
 * Tuned for crisp sports-broadcast responsiveness (zero mushy bounce).
 */
export const SPRING_PILL: Transition = {
  type: "spring",
  stiffness: 480,
  damping: 36,
  mass: 0.72,
};

export const SPRING_POP: Transition = {
  type: "spring",
  stiffness: 440,
  damping: 28,
  mass: 0.65,
};

export const SPRING_DRAWER: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 38,
  mass: 0.78,
};

/**
 * Two-speed elastic springs for liquid stretch pill indicators.
 * Wide lead/trail separation lets the capsule visibly elongate as it glides,
 * then settle softly with a subtle organic rebound while keeping crisp round caps.
 */
export const SPRING_STRETCH_LEAD: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 26,
  mass: 0.62,
};

export const SPRING_STRETCH_TRAIL: Transition = {
  type: "spring",
  stiffness: 175,
  damping: 21,
  mass: 0.95,
};

export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
