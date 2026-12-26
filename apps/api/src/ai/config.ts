import type {
  ModelPricingPerMillion,
  ReasoningEffort,
  ReasoningParamStyle,
} from './gateway.js';

export type AiRuntimeConfig = {
  apiKey: string | null;
  baseUrl: string;
  defaultModel: string;
  commentaryModel: string;
  askModel: string;
  moderationModel: string;
  fallbackModel: string | null;
  fallbackReasoningStyle: ReasoningParamStyle;
  maxAttempts: number;
  commentaryBatchSize: number;
  commentaryMaxWaitMs: number;
  timeoutCommentaryMs: number;
  timeoutAskMs: number;
  timeoutModerationMs: number;
  reasoningEffort: ReasoningEffort;
  reasoningParamStyle: ReasoningParamStyle;
  pricingOverride: ModelPricingPerMillion | null;
};

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  min = 1,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (!raw?.trim()) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseNonNegativeFloat(raw: string | undefined): number | null {
  if (!raw?.trim()) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function parseReasoningEffort(raw: string | undefined): ReasoningEffort {
  if (raw === 'low' || raw === 'medium' || raw === 'minimal') return raw;
  return 'minimal';
}

function parseReasoningStyle(
  raw: string | undefined,
  fallback: ReasoningParamStyle,
): ReasoningParamStyle {
  if (
    raw === 'reasoning_object' ||
    raw === 'reasoning_effort' ||
    raw === 'none'
  ) {
    return raw;
  }
  return fallback;
}

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiRuntimeConfig {
  const apiKey = env.AICREDITS_API_KEY?.trim() || null;
  const baseUrl =
    env.AICREDITS_BASE_URL?.trim() || 'https://api.aicredits.in/v1';
  const defaultModel =
    env.AI_DEFAULT_MODEL?.trim() || 'meta/muse-ember-1.1';
  const fallbackRaw =
    env.AI_FALLBACK_MODEL === undefined
      ? 'openai/gpt-6-luna'
      : env.AI_FALLBACK_MODEL.trim();

  const inputUsd = parseNonNegativeFloat(env.AI_INPUT_COST_PER_1M_USD);
  const cachedInputUsd = parseNonNegativeFloat(
    env.AI_CACHED_INPUT_COST_PER_1M_USD,
  );
  const outputUsd = parseNonNegativeFloat(env.AI_OUTPUT_COST_PER_1M_USD);
  const pricingOverride =
    inputUsd !== null && cachedInputUsd !== null && outputUsd !== null
      ? { inputUsd, cachedInputUsd, outputUsd }
      : null;

  return {
    apiKey,
    baseUrl,
    defaultModel,
    commentaryModel: env.AI_COMMENTARY_MODEL?.trim() || defaultModel,
    askModel: env.AI_ASK_MODEL?.trim() || defaultModel,
    moderationModel: env.AI_MODERATION_MODEL?.trim() || defaultModel,
    fallbackModel: fallbackRaw || null,
    fallbackReasoningStyle: parseReasoningStyle(
      env.AI_FALLBACK_REASONING_STYLE?.trim(),
      'none',
    ),
    maxAttempts: parsePositiveInt(env.AI_MAX_ATTEMPTS, 3, 1, 5),
    commentaryBatchSize: parsePositiveInt(
      env.AI_COMMENTARY_BATCH_SIZE,
      3,
      1,
      10,
    ),
    commentaryMaxWaitMs: parsePositiveInt(
      env.AI_COMMENTARY_MAX_WAIT_MS,
      5_000,
      250,
      60_000,
    ),
    timeoutCommentaryMs: parsePositiveInt(
      env.AI_TIMEOUT_COMMENTARY_MS,
      12_000,
      1_000,
      60_000,
    ),
    timeoutAskMs: parsePositiveInt(env.AI_TIMEOUT_ASK_MS, 10_000, 1_000, 60_000),
    timeoutModerationMs: parsePositiveInt(
      env.AI_TIMEOUT_MODERATION_MS,
      6_000,
      1_000,
      30_000,
    ),
    reasoningEffort: parseReasoningEffort(env.AI_REASONING_EFFORT?.trim()),
    reasoningParamStyle: parseReasoningStyle(
      env.AI_REASONING_PARAM_STYLE?.trim(),
      'reasoning_object',
    ),
    pricingOverride,
  };
}

/**
 * Prevents forwarding reasoning parameters to models known not to use them
 * when a single agent model override differs from AI_DEFAULT_MODEL.
 */
export function resolveReasoningForModel(
  model: string,
  config: Pick<
    AiRuntimeConfig,
    'fallbackModel' | 'fallbackReasoningStyle' | 'reasoningEffort' | 'reasoningParamStyle'
  >,
): { reasoningEffort?: ReasoningEffort; reasoningParamStyle: ReasoningParamStyle } {
  if (config.fallbackModel && model === config.fallbackModel) {
    return {
      reasoningParamStyle: config.fallbackReasoningStyle,
      reasoningEffort:
        config.fallbackReasoningStyle === 'none'
          ? undefined
          : config.reasoningEffort,
    };
  }
  return {
    reasoningParamStyle: config.reasoningParamStyle,
    reasoningEffort:
      config.reasoningParamStyle === 'none' ? undefined : config.reasoningEffort,
  };
}
