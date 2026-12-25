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
    return "bg-six-soft text-six border-six-border font-bold";
  }
  if (ball.batterRuns === 4) {
    return "bg-boundary-soft text-boundary border-boundary-border font-bold";
  }
  if (!ball.isLegal || ball.extraType !== "none") {
    return "bg-lime-soft text-lime border-lime-border font-semibold";
  }
  if (ball.batterRuns === 0) {
    return "bg-surface-elevated text-foreground-subtle border-border";
  }
  return "bg-surface text-foreground border-border-strong font-semibold";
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
  const pos = `Over ${ball.over}.${ball.ballInOver}`;
  if (ball.isWicket) return `${pos}: Wicket`;
  if (ball.extraType === "wide") return `${pos}: Wide, ${ball.totalRuns} run`;
  if (ball.extraType === "no_ball") return `${pos}: No ball, ${ball.totalRuns} runs`;
  if (ball.extraType === "bye") return `${pos}: Bye, ${ball.totalRuns}`;
  if (ball.extraType === "leg_bye") return `${pos}: Leg bye, ${ball.totalRuns}`;
  if (ball.batterRuns === 0) return `${pos}: Dot ball`;
  return `${pos}: ${ball.batterRuns} ${ball.batterRuns === 1 ? "run" : "runs"}`;
}
