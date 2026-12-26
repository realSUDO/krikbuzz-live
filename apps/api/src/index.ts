import 'dotenv/config';
import { AskMatchAgent } from './ai/agents/ask-match-agent.js';
import { CommentaryAgent } from './ai/agents/commentary-agent.js';
import { ModerationAgent } from './ai/agents/moderation-agent.js';
import { CommentaryWorker } from './ai/commentary-worker.js';
import { loadAiConfig, resolveReasoningForModel } from './ai/config.js';
import {
  OpenAiCompatibleGateway,
  UnconfiguredAiGateway,
  type AiGateway,
} from './ai/gateway.js';
import { createBetterAuthInstance } from './auth/index.js';
import { BetterAuthService } from './auth/service.js';
import {
  checkDatabaseConnection,
  closeDatabasePool,
  db,
} from './db/index.js';
import { createEventBus } from './realtime/pubsub.js';
import { createAppServer } from './server.js';
import { PostgresAiRepository } from './services/ai-repository.js';
import { PostgresInteractionRepository } from './services/interaction-repository.js';
import { PostgresMatchRepository } from './services/match-repository.js';
import { AiModerationService } from './services/moderation.js';

const port = Number(process.env.PORT ?? 3001);
const valkeyUrl = process.env.VALKEY_URL;

async function main(): Promise<void> {
  const aiConfig = loadAiConfig();
  const eventBus = await createEventBus(valkeyUrl);
  const repo = db ? new PostgresMatchRepository(db) : null;
  const interactionRepo = db ? new PostgresInteractionRepository(db) : null;
  const aiRepo = db ? new PostgresAiRepository(db) : null;
  const authService = db
    ? new BetterAuthService(db, createBetterAuthInstance(db))
    : null;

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

  const commentaryWorker = aiRepo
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

  const ctx = createAppServer({
    repo,
    interactionRepo,
    aiRepo,
    askMatchAgent,
    commentaryWorker,
    moderation,
    authService,
    eventBus,
    checkDatabase: checkDatabaseConnection,
    valkeyConfigured: Boolean(valkeyUrl),
  });

  ctx.server.listen(port, () => {
    console.log(
      `API server listening on port ${port} (db: ${repo ? 'configured' : 'unconfigured'}, pubsub: ${eventBus.backend}, auth: ${authService ? 'better-auth' : 'disabled'}, ai: ${aiConfig.apiKey ? aiConfig.defaultModel : 'unconfigured'})`,
    );
  });

  if (ctx.simulator) {
    void ctx.simulator.bootstrapAlwaysModeMatches();
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down API server...`);
    await ctx.close();
    await closeDatabasePool();
    process.exit(0);
  };

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
}

main().catch((err) => {
  console.error('Fatal API startup error:', err);
  process.exit(1);
});
