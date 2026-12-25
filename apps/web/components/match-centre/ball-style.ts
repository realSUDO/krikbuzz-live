import type { ExtraType } from "@krikbuzz/shared";

export function getBallChipClasses(ball: {
  isWicket: boolean;
  batterRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
}): string {
  if (ball.isWicket) {
    return "bg-wicket text-[#fff7f7] border-wicket font-semibold";
  }
  if (ball.batterRuns === 6) {
    return "bg-six-soft text-six border-six-border font-semibold";
  }
  if (ball.batterRuns === 4) {
    return "bg-boundary-soft text-boundary border-boundary-border font-semibold";
  }
  if (!ball.isLegal || ball.extraType !== "none") {
    return "bg-surface-elevated text-lime border-lime-border font-medium";
  }
  if (ball.batterRuns === 0) {
    return "bg-surface-sunken text-foreground-subtle border-border";
  }
  return "bg-surface-elevated text-foreground border-border-strong font-medium";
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
  if (ball.extraType === "no_ball")
    return `${pos}: No ball, ${ball.totalRuns} runs`;
  if (ball.extraType === "bye") return `${pos}: Bye, ${ball.totalRuns}`;
  if (ball.extraType === "leg_bye") return `${pos}: Leg bye, ${ball.totalRuns}`;
  if (ball.batterRuns === 0) return `${pos}: Dot ball`;
  return `${pos}: ${ball.batterRuns} ${ball.batterRuns === 1 ? "run" : "runs"}`;
}
