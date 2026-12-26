import type { EventBus } from '../realtime/pubsub.js';
import type { AiRepository } from '../services/ai-repository.js';
import { AiModerationService } from '../services/moderation.js';
import { AskMatchAgent } from './agents/ask-match-agent.js';
import { CommentaryAgent } from './agents/commentary-agent.js';
import { ModerationAgent } from './agents/moderation-agent.js';
import { CommentaryWorker } from './commentary-worker.js';
import { loadAiConfig, resolveReasoningForModel } from './config.js';
import {
  OpenAiCompatibleGateway,
  UnconfiguredAiGateway,
  type AiGateway,
} from './gateway.js';

export type AiRuntime = {
  config: ReturnType<typeof loadAiConfig>;
  gateway: AiGateway;
  commentaryAgent: CommentaryAgent;
  askMatchAgent: AskMatchAgent;
  moderationAgent: ModerationAgent;
  commentaryWorker: CommentaryWorker | null;
  moderation: AiModerationService | undefined;
};

export function createAiRuntime(
  aiRepo: AiRepository | null,
  eventBus: EventBus,
  options: { enableCommentaryWorker?: boolean } = {},
): AiRuntime {
  const { enableCommentaryWorker = true } = options;
  const aiConfig = loadAiConfig();

  const pricingOverrides = aiConfig.pricingOverride
    ? Object.fromEntries(
        new Set(
          [
            aiConfig.defaultModel,
            aiConfig.commentaryModel,
            aiConfig.askModel,
            aiConfig.moderationModel,
          ].map((m) => [m, aiConfig.pricingOverride!]),
        ),
      )
    : undefined;

  const gateway: AiGateway = aiConfig.apiKey
    ? new OpenAiCompatibleGateway({
        apiKey: aiConfig.apiKey,
        baseUrl: aiConfig.baseUrl,
        defaultReasoningParamStyle: aiConfig.reasoningParamStyle,
        fallbackModel: aiConfig.fallbackModel,
        fallbackReasoningParamStyle: aiConfig.fallbackReasoningStyle,
        maxAttempts: aiConfig.maxAttempts,
        pricingOverrides,
      })
    : new UnconfiguredAiGateway();

  const commentaryReasoning = resolveReasoningForModel(
    aiConfig.commentaryModel,
    aiConfig,
  );
  const commentaryAgent = new CommentaryAgent({
    gateway,
    model: aiConfig.commentaryModel,
    timeoutMs: aiConfig.timeoutCommentaryMs,
    reasoningEffort: commentaryReasoning.reasoningEffort,
    reasoningParamStyle: commentaryReasoning.reasoningParamStyle,
  });

  const askReasoning = resolveReasoningForModel(aiConfig.askModel, aiConfig);
  const askMatchAgent = new AskMatchAgent({
    gateway,
    model: aiConfig.askModel,
    timeoutMs: aiConfig.timeoutAskMs,
    reasoningEffort: askReasoning.reasoningEffort,
    reasoningParamStyle: askReasoning.reasoningParamStyle,
  });

  const moderationReasoning = resolveReasoningForModel(
    aiConfig.moderationModel,
    aiConfig,
  );
  const moderationAgent = new ModerationAgent({
    gateway,
    model: aiConfig.moderationModel,
    timeoutMs: aiConfig.timeoutModerationMs,
    reasoningEffort: moderationReasoning.reasoningEffort,
    reasoningParamStyle: moderationReasoning.reasoningParamStyle,
  });

  const commentaryWorker =
    aiRepo && enableCommentaryWorker
      ? new CommentaryWorker({
          agent: commentaryAgent,
          aiRepo,
          eventBus,
          batchSize: aiConfig.commentaryBatchSize,
          maxWaitMs: aiConfig.commentaryMaxWaitMs,
          maxRetries: 0, // OpenAiCompatibleGateway handles bounded retries + fallback
        })
      : null;

  const moderation = aiRepo
    ? new AiModerationService(moderationAgent, aiRepo)
    : undefined;

  return {
    config: aiConfig,
    gateway,
    commentaryAgent,
    askMatchAgent,
    moderationAgent,
    commentaryWorker,
    moderation,
  };
}
