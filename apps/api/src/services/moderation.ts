import type { ModerationAgent } from '../ai/agents/moderation-agent.js';
import { getErrorAttempts } from '../ai/gateway.js';
import type { AiRepository } from './ai-repository.js';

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
 * moderation contract. Kept exported for isolated Stage 4 contract tests.
 */
export class PassThroughModerationService implements ModerationService {
  readonly name = 'passthrough-stage4-seam';

  async checkMessage(): Promise<ModerationVerdict> {
    return { allowed: true };
  }
}

/**
 * Stage 5 AI-backed moderation adapter.
 * Always fails closed (unavailable: true -> HTTP 503) if the provider errors,
 * times out, or returns invalid structured output.
 */
export class AiModerationService implements ModerationService {
  readonly name = 'ai-moderation-agent';

  constructor(
    private readonly agent: Pick<ModerationAgent, 'check'>,
    private readonly aiRepo: AiRepository,
  ) {}

  async checkMessage(input: {
    matchId: string;
    userId: string;
    text: string;
  }): Promise<ModerationVerdict> {
    let jobId: string | null = null;
    try {
      jobId = await this.aiRepo.createJob({
        matchId: input.matchId,
        userId: input.userId,
        kind: 'moderation',
        payload: { textLength: input.text.length },
      });
      await this.aiRepo.markJobRunning(jobId, 1);
    } catch (err) {
      console.error('Failed to record moderation job start:', err);
    }

    try {
      const result = await this.agent.check({
        matchId: input.matchId,
        text: input.text,
      });

      if (jobId) {
        try {
          await this.aiRepo.completeJob(jobId, {
            model: result.model,
            inputTokens: result.inputTokens,
            cachedInputTokens: result.cachedInputTokens,
            outputTokens: result.outputTokens,
            estimatedCostUsd: result.estimatedCostUsd,
            attempts: result.attempts ?? 1,
            latencyMs: result.latencyMs,
            payload: {
              textLength: input.text.length,
              decision: result.data.decision,
              category: result.data.category,
            },
          });
        } catch (err) {
          console.error('Failed to record moderation job completion:', err);
        }
      }

      if (result.data.decision === 'ALLOW') {
        return { allowed: true };
      }

      return {
        allowed: false,
        reason: result.data.reason,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Moderation check failed';
      if (jobId) {
        try {
          await this.aiRepo.failJob(jobId, {
            errorMessage: message,
            attempts: getErrorAttempts(err, 1),
          });
        } catch (dbErr) {
          console.error('Failed to mark moderation job failed:', dbErr);
        }
      }
      return {
        allowed: false,
        reason: 'Chat moderation is temporarily unavailable',
        unavailable: true,
      };
    }
  }
}
