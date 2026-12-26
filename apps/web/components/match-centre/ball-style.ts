import type { ExtraType } from "@krikbuzz/shared";

export function getBallChipClasses(ball: {
  isWicket: boolean;
  batterRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
}): string {
  if (ball.isWicket) {
    return "bg-wicket text-white border-wicket font-bold";
  }
  if (ball.batterRuns === 6) {
    return "bg-six-soft text-six border-six/45 font-bold";
  }
  if (ball.batterRuns === 4) {
    return "bg-boundary-soft text-boundary border-boundary/45 font-bold";
  }
  if (!ball.isLegal || ball.extraType !== "none") {
    return "bg-lime-soft text-lime border-lime/35 font-semibold";
  }
  if (ball.batterRuns === 0) {
    return "bg-surface-elevated text-foreground-subtle border-transparent";
  }
  return "bg-surface-sunken text-foreground border-border font-semibold";
}

export function getBallAriaDescription(ball: {
  over: number;
  ballInOver: number;
  displayLabel: string;
  isWicket: boolean;
  extraType: ExtraType;
  batterRuns: number;
  totalRuns: number;
}): string {
  const pos = `Over ${Math.max(0, ball.over - 1)}.${ball.ballInOver}`;
  if (ball.isWicket) return `${pos}: Wicket`;
  if (ball.extraType === "wide") {
    return `${pos}: Wide, ${ball.totalRuns} ${ball.totalRuns === 1 ? "run" : "runs"}`;
  }
  if (ball.extraType === "no_ball") {
    return `${pos}: No ball, ${ball.totalRuns} ${ball.totalRuns === 1 ? "run" : "runs"}`;
  }
  if (ball.extraType === "bye") {
    return `${pos}: ${ball.totalRuns} ${ball.totalRuns === 1 ? "bye" : "byes"}`;
  }
  if (ball.extraType === "leg_bye") {
    return `${pos}: ${ball.totalRuns} ${ball.totalRuns === 1 ? "leg bye" : "leg byes"}`;
  }
  if (ball.batterRuns === 0) return `${pos}: Dot ball`;
  return `${pos}: ${ball.batterRuns} ${ball.batterRuns === 1 ? "run" : "runs"}`;
}

/**
 * Crisp factual fallback displayed seamlessly while async AI commentary arrives.
 * Keeps row height stable (no "Commentary pending…" text jump).
 */
export function getBallFallbackLine(ball: {
  isWicket: boolean;
  wicketType: string | null;
  extraType: ExtraType;
  extraRuns: number;
  batterRuns: number;
  totalRuns: number;
}): string {
  if (ball.isWicket) {
    const how = ball.wicketType ? ` · ${ball.wicketType.replace("_", " ")}` : "";
    return `Wicket${how}`;
  }
  if (ball.extraType === "wide") {
    return ball.totalRuns > 1 ? `Wide · ${ball.totalRuns} runs` : "Wide";
  }
  if (ball.extraType === "no_ball") {
    return ball.batterRuns > 0
      ? `No ball · ${ball.totalRuns} runs`
      : "No ball · free hit next";
  }
  if (ball.extraType === "bye") {
    const n = ball.extraRuns || ball.totalRuns;
    return `${n} ${n === 1 ? "bye" : "byes"}`;
  }
  if (ball.extraType === "leg_bye") {
    const n = ball.extraRuns || ball.totalRuns;
    return `${n} ${n === 1 ? "leg bye" : "leg byes"}`;
  }
  if (ball.batterRuns === 6) return "SIX runs";
  if (ball.batterRuns === 4) return "FOUR runs";
  if (ball.batterRuns === 0) return "No run";
  return `${ball.batterRuns} ${ball.batterRuns === 1 ? "run" : "runs"}`;
}

export function getBallExtraTag(ball: {
  isLegal: boolean;
  extraType: ExtraType;
}): string | null {
  if (ball.extraType === "no_ball") return "No Ball";
  if (ball.extraType === "wide") return "Wide";
  if (ball.extraType === "bye") return "Bye";
  if (ball.extraType === "leg_bye") return "Leg Bye";
  if (!ball.isLegal) return "Extra";
  return null;
}
