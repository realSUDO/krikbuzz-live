import dns from 'node:dns';
import net from 'node:net';
import { APPROX_INR_PER_USD } from '@krikbuzz/shared';
import { z } from 'zod';

export { APPROX_INR_PER_USD };

let networkingConfigured = false;

/**
 * Node's Happy Eyeballs defaults to a 500ms per-family connect attempt timeout.
 * When a cold IPv4 SYN retransmit to api.aicredits.in takes ~550–970ms and IPv6
 * is unreachable, undici throws a misleading "Connect Timeout Error" in ~625ms.
 * Preferring IPv4 with a 3s per-family attempt timeout fixes cold connects while
 * preserving IPv6 fallback where available.
 */
export function ensureAiNetworkingDefaults(): void {
  if (networkingConfigured) return;
  dns.setDefaultResultOrder('ipv4first');
  net.setDefaultAutoSelectFamilyAttemptTimeout(3_000);
  networkingConfigured = true;
}

export type ReasoningEffort = 'minimal' | 'low' | 'medium';
export type ReasoningParamStyle =
  | 'reasoning_effort'
  | 'reasoning_object'
  | 'none';

export type ModelPricingPerMillion = {
  inputUsd: number;
  cachedInputUsd: number;
  outputUsd: number;
};

/**
 * Provisional per-1M-token USD estimates from AICredits catalog listings
 * (2026-12-26). Verify against actual AICredits billing before locking prod.
 */
export const PROVISIONAL_MODEL_PRICING: Record<string, ModelPricingPerMillion> =
  {
    'openai/gpt-6-luna': {
      inputUsd: 0.1,
      cachedInputUsd: 0.01,
      outputUsd: 0.5,
    },
    'meta/muse-ember-1.1': {
      inputUsd: 0.07,
      cachedInputUsd: 0.002,
      outputUsd: 0.35,
    },
  };

export function estimateCostUsd(
  model: string,
  usage: {
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
  },
  override?: ModelPricingPerMillion,
): number {
  const pricing = override ?? PROVISIONAL_MODEL_PRICING[model];
  if (!pricing) return 0;

  const uncachedInput = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  const cost =
    (uncachedInput / 1_000_000) * pricing.inputUsd +
    (usage.cachedInputTokens / 1_000_000) * pricing.cachedInputUsd +
    (usage.outputTokens / 1_000_000) * pricing.outputUsd;
  return Number(cost.toFixed(8));
}

export class AiTimeoutError extends Error {
  attempts?: number;

  constructor(message: string, attempts?: number) {
    super(message);
    this.name = 'AiTimeoutError';
    this.attempts = attempts;
  }
}

export class AiProviderError extends Error {
  readonly status?: number;
  attempts?: number;

  constructor(message: string, status?: number, attempts?: number) {
    super(message);
    this.name = 'AiProviderError';
    this.status = status;
    this.attempts = attempts;
  }
}

export class AiSchemaError extends Error {
  readonly preview?: string;
  attempts?: number;

  constructor(message: string, preview?: string, attempts?: number) {
    super(message);
    this.name = 'AiSchemaError';
    this.preview = preview;
    this.attempts = attempts;
  }
}

export function getErrorAttempts(err: unknown, fallback = 1): number {
  if (
    err instanceof AiTimeoutError ||
    err instanceof AiProviderError ||
    err instanceof AiSchemaError
  ) {
    if (typeof err.attempts === 'number' && err.attempts >= 1) {
      return Math.trunc(err.attempts);
    }
  }
  return Math.max(1, Math.trunc(fallback));
}

function attachErrorAttempts(err: unknown, attempts: number): void {
  if (
    err instanceof AiTimeoutError ||
    err instanceof AiProviderError ||
    err instanceof AiSchemaError
  ) {
    err.attempts = attempts;
  }
}

export type AiJsonRequest<T> = {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
  maxOutputTokens: number;
  temperature?: number;
  reasoningEffort?: ReasoningEffort;
  reasoningParamStyle?: ReasoningParamStyle;
  useJsonResponseFormat?: boolean;
};

export type AiCompletionResult<T> = {
  data: T;
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  finishReason: string | null;
  rawUsage: Record<string, unknown>;
  attempts?: number;
};

export interface AiGateway {
  readonly name: string;
  completeJson<T>(request: AiJsonRequest<T>): Promise<AiCompletionResult<T>>;
}

export class UnconfiguredAiGateway implements AiGateway {
  readonly name = 'unconfigured';

  async completeJson<T>(): Promise<AiCompletionResult<T>> {
    throw new AiProviderError(
      'AI gateway is not configured (missing AICREDITS_API_KEY)',
      503,
    );
  }
}

export type OpenAiCompatibleGatewayOptions = {
  apiKey: string;
  baseUrl: string;
  pricingOverrides?: Record<string, ModelPricingPerMillion>;
  defaultReasoningParamStyle?: ReasoningParamStyle;
  fallbackModel?: string | null;
  fallbackReasoningParamStyle?: ReasoningParamStyle;
  fallbackReasoningEffort?: ReasoningEffort;
  maxAttempts?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
};

function sanitizePreview(raw: string, maxLen = 200): string {
  const singleLine = raw.replace(/\s+/g, ' ').trim();
  return singleLine.length > maxLen
    ? `${singleLine.slice(0, maxLen)}…`
    : singleLine;
}

function readNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.trunc(value)
    : 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNonRetryableProviderError(err: unknown): boolean {
  return (
    err instanceof AiProviderError &&
    (err.status === 400 ||
      err.status === 401 ||
      err.status === 403 ||
      err.status === 422)
  );
}

export class OpenAiCompatibleGateway implements AiGateway {
  readonly name = 'openai-compatible-aicredits';
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly pricingOverrides: Record<string, ModelPricingPerMillion>;
  private readonly defaultReasoningParamStyle: ReasoningParamStyle;
  private readonly fallbackModel: string | null;
  private readonly fallbackReasoningParamStyle: ReasoningParamStyle;
  private readonly fallbackReasoningEffort?: ReasoningEffort;
  private readonly maxAttempts: number;
  private readonly retryDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAiCompatibleGatewayOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('AICredits API key is required');
    }
    if (!options.baseUrl.trim()) {
      throw new Error('AICredits base URL is required');
    }
    this.apiKey = options.apiKey.trim();
    const normalizedBase = options.baseUrl.trim().replace(/\/+$/, '');
    this.endpoint = normalizedBase.endsWith('/chat/completions')
      ? normalizedBase
      : `${normalizedBase}/chat/completions`;
    this.pricingOverrides = options.pricingOverrides ?? {};
    this.defaultReasoningParamStyle =
      options.defaultReasoningParamStyle ?? 'reasoning_effort';
    this.fallbackModel = options.fallbackModel?.trim() || null;
    this.fallbackReasoningParamStyle =
      options.fallbackReasoningParamStyle ?? 'none';
    this.fallbackReasoningEffort = options.fallbackReasoningEffort;
    this.maxAttempts = Math.min(5, Math.max(1, options.maxAttempts ?? 1));
    this.retryDelayMs = Math.max(0, options.retryDelayMs ?? 250);
    this.fetchImpl = options.fetchImpl ?? fetch;
    if (!options.fetchImpl) {
      ensureAiNetworkingDefaults();
    }
  }

  async completeJson<T>(
    request: AiJsonRequest<T>,
  ): Promise<AiCompletionResult<T>> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      const useFallback =
        attempt === this.maxAttempts &&
        this.maxAttempts > 1 &&
        this.fallbackModel !== null &&
        this.fallbackModel !== request.model;

      const attemptRequest: AiJsonRequest<T> = useFallback
        ? {
            ...request,
            model: this.fallbackModel!,
            reasoningParamStyle: this.fallbackReasoningParamStyle,
            reasoningEffort:
              this.fallbackReasoningParamStyle === 'none'
                ? undefined
                : this.fallbackReasoningEffort,
          }
        : request;

      try {
        const result = await this.completeJsonOnce(attemptRequest);
        return { ...result, attempts: attempt };
      } catch (err) {
        lastError = err;
        attachErrorAttempts(err, attempt);
        if (isNonRetryableProviderError(err) || attempt === this.maxAttempts) {
          throw err;
        }
        if (this.retryDelayMs > 0) {
          await sleep(this.retryDelayMs * attempt);
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new AiProviderError('AI completion failed after retries');
  }

  private async completeJsonOnce<T>(
    request: AiJsonRequest<T>,
  ): Promise<AiCompletionResult<T>> {
    const startedAt = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);

    const payload: Record<string, unknown> = {
      model: request.model,
      messages: [
        { role: 'system', content: request.systemPrompt },
        { role: 'user', content: request.userPrompt },
      ],
      max_tokens: request.maxOutputTokens,
    };

    if (request.temperature !== undefined) {
      payload.temperature = request.temperature;
    }

    if (request.useJsonResponseFormat !== false) {
      payload.response_format = { type: 'json_object' };
    }

    const style =
      request.reasoningParamStyle ?? this.defaultReasoningParamStyle;
    if (request.reasoningEffort && style !== 'none') {
      if (style === 'reasoning_object') {
        payload.reasoning = { effort: request.reasoningEffort };
      } else {
        payload.reasoning_effort = request.reasoningEffort;
      }
    }

    let response: Response;
    try {
      response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new AiTimeoutError(
          `AI request timed out after ${request.timeoutMs}ms (${request.model})`,
        );
      }
      const cause =
        err instanceof Error && 'cause' in err
          ? (err as Error & { cause?: unknown }).cause
          : undefined;
      const detail =
        err instanceof Error
          ? `${err.message}${cause instanceof Error ? ` (${cause.message})` : ''}`
          : String(err);
      throw new AiProviderError(
        `AI provider network failure (${request.model}): ${sanitizePreview(detail, 200)}`,
      );
    }

    let rawBody: string;
    try {
      rawBody = await response.text();
    } finally {
      clearTimeout(timer);
    }

    const latencyMs = Math.round(performance.now() - startedAt);

    if (!response.ok) {
      throw new AiProviderError(
        `AI provider returned HTTP ${response.status} (${request.model}): ${sanitizePreview(rawBody, 280)}`,
        response.status,
      );
    }

    let envelope: Record<string, unknown>;
    try {
      envelope = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      throw new AiSchemaError(
        `AI provider response envelope is not valid JSON (${request.model})`,
        sanitizePreview(rawBody),
      );
    }

    const choices = Array.isArray(envelope.choices) ? envelope.choices : [];
    const firstChoice =
      choices.length > 0 && typeof choices[0] === 'object' && choices[0] !== null
        ? (choices[0] as Record<string, unknown>)
        : null;
    const message =
      firstChoice &&
      typeof firstChoice.message === 'object' &&
      firstChoice.message !== null
        ? (firstChoice.message as Record<string, unknown>)
        : null;
    const content = message?.content;
    const finishReason =
      typeof firstChoice?.finish_reason === 'string'
        ? firstChoice.finish_reason
        : null;

    if (typeof content !== 'string' || !content.trim()) {
      throw new AiSchemaError(
        `AI model returned empty message content (finish_reason=${finishReason ?? 'unknown'})`,
        sanitizePreview(rawBody),
      );
    }

    const usageObj =
      typeof envelope.usage === 'object' && envelope.usage !== null
        ? (envelope.usage as Record<string, unknown>)
        : {};
    const promptDetails =
      typeof usageObj.prompt_tokens_details === 'object' &&
      usageObj.prompt_tokens_details !== null
        ? (usageObj.prompt_tokens_details as Record<string, unknown>)
        : {};
    const completionDetails =
      typeof usageObj.completion_tokens_details === 'object' &&
      usageObj.completion_tokens_details !== null
        ? (usageObj.completion_tokens_details as Record<string, unknown>)
        : {};

    const inputTokens = readNumber(usageObj.prompt_tokens);
    const cachedInputTokens = readNumber(promptDetails.cached_tokens);
    const outputTokens = readNumber(usageObj.completion_tokens);
    const reasoningTokens =
      readNumber(completionDetails.reasoning_tokens) ||
      readNumber(usageObj.reasoning_tokens);

    let parsedContent: unknown;
    try {
      parsedContent = JSON.parse(content.trim());
    } catch {
      throw new AiSchemaError(
        `AI content is not strict JSON (finish_reason=${finishReason ?? 'unknown'})`,
        sanitizePreview(content),
      );
    }

    const validated = request.schema.safeParse(parsedContent);
    if (!validated.success) {
      const issues = validated.error.issues
        .slice(0, 4)
        .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
        .join('; ');
      throw new AiSchemaError(
        `AI output failed strict Zod schema validation: ${issues}`,
        sanitizePreview(content),
      );
    }

    const resolvedModel =
      typeof envelope.model === 'string' && envelope.model.trim()
        ? envelope.model.trim()
        : request.model;

    const providerCost =
      typeof usageObj.cost === 'number' &&
      Number.isFinite(usageObj.cost) &&
      usageObj.cost >= 0
        ? Number((usageObj.cost / APPROX_INR_PER_USD).toFixed(8))
        : null;

    return {
      data: validated.data,
      model: resolvedModel,
      inputTokens,
      cachedInputTokens,
      outputTokens,
      reasoningTokens,
      estimatedCostUsd:
        providerCost ??
        estimateCostUsd(
          request.model,
          { inputTokens, cachedInputTokens, outputTokens },
          this.pricingOverrides[request.model],
        ),
      latencyMs,
      finishReason,
      rawUsage: usageObj,
    };
  }
}
