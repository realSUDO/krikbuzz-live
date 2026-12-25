export type ModerationVerdict =
  | { allowed: true }
  | { allowed: false; reason: string; unavailable?: boolean };

export interface ModerationService {
  readonly name: string;
  checkMessage(input: {
    matchId: string;
    userId: string;
    text: string;
  }): Promise<ModerationVerdict>;
}

/**
 * Stage 4 seam: allows messages while preserving the async pre-persistence
 * moderation contract. Stage 5 replaces this with the AICredits moderator
 * (failing closed if the AI provider is unavailable).
 */
export class PassThroughModerationService implements ModerationService {
  readonly name = 'passthrough-stage4-seam';

  async checkMessage(): Promise<ModerationVerdict> {
    return { allowed: true };
  }
}
