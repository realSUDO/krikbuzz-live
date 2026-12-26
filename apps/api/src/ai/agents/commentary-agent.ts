import { z } from 'zod';
import {
  AiSchemaError,
  type AiCompletionResult,
  type AiGateway,
  type ReasoningEffort,
  type ReasoningParamStyle,
} from '../gateway.js';

export const CommentaryDeliveryInputSchema = z.strictObject({
  seq: z.number().int().positive(),
  innings: z.union([z.literal(1), z.literal(2)]),
  battingTeam: z.string().trim().min(1).max(60).optional(),
  over: z.number().int().positive(),
  ballInOver: z.number().int().min(1).max(6),
  isLegal: z.boolean(),
  strikerName: z.string().trim().min(1).max(80),
  strikerScore: z
    .strictObject({
      runs: z.number().int().min(0),
      balls: z.number().int().min(0),
    })
    .optional(),
  nonStrikerName: z.string().trim().min(1).max(80),
  bowlerName: z.string().trim().min(1).max(80),
  batterRuns: z.number().int().min(0).max(7),
  extraType: z.enum(['none', 'wide', 'no_ball', 'bye', 'leg_bye']),
  extraRuns: z.number().int().min(0).max(7),
  totalRuns: z.number().int().min(0).max(14),
  isWicket: z.boolean(),
  wicketType: z
    .enum(['bowled', 'caught', 'lbw', 'stumped', 'run_out', 'hit_wicket'])
    .nullable(),
  dismissedPlayerName: z.string().trim().min(1).max(80).nullable(),
  displayLabel: z.string().trim().min(1).max(16),
  score: z.strictObject({
    runs: z.number().int().min(0),
    wickets: z.number().int().min(0).max(10),
    overs: z.string().trim().min(1).max(12),
  }),
});

export type CommentaryDeliveryInput = z.infer<
  typeof CommentaryDeliveryInputSchema
>;

export const CommentaryBatchInputSchema = z
  .array(CommentaryDeliveryInputSchema)
  .min(1)
  .max(10);

export const CommentaryLineSchema = z.strictObject({
  seq: z.number().int().positive(),
  line: z.string().trim().min(5).max(180),
});

export const CommentaryBatchOutputSchema = z.strictObject({
  commentaries: z.array(CommentaryLineSchema).min(1).max(10),
});

export type CommentaryBatchOutput = z.infer<typeof CommentaryBatchOutputSchema>;

export const CommentaryContextSchema = z.strictObject({
  recentLines: z.array(z.string().trim().min(1).max(180)).max(6).optional(),
  phase: z.enum(['powerplay', 'middle', 'death']).optional(),
  streakHint: z.string().trim().min(1).max(140).optional(),
});

export type CommentaryContext = z.infer<typeof CommentaryContextSchema>;

/**
 * Light post-generation hygiene so small fast models stay crisp and broadcast-clean
 * without ever failing a valid batch.
 */
export function sanitizeCommentaryLine(raw: string): string {
  let cleaned = raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Strip redundant outcome prefixes already shown by the ball badge
  const withoutPrefix = cleaned
    .replace(/^(?:FOUR|SIX|DOT|WICKET|OUT|WIDE|NO[\s-]?BALL)[!.:,\s-]+/i, '')
    .trim();
  if (withoutPrefix.length >= 12) {
    cleaned = withoutPrefix.charAt(0).toUpperCase() + withoutPrefix.slice(1);
  }

  return cleaned.slice(0, 180);
}

/**
 * Stable static instruction prefix kept separate from dynamic delivery JSON
 * so prompt-caching behavior remains optimal.
 */
export const COMMENTARY_SYSTEM_PROMPT = `You are a witty, crisp cricket commentator for Krikbuzz Live (Test Match Special meets a modern booth).

Task:
Return EXACTLY ONE plain-text commentary line (25-85 chars, max 180) for EVERY delivery in "deliveries".
If "deliveries" has N items, "commentaries" MUST have N items with the EXACT same "seq" integers. Never skip, merge, duplicate, or invent a "seq".

Voice:
- Dry wit on dots, cheeky charm on singles/extras, understated swagger on 4s/6s, real tension on wickets.
- Use "phase", "streakHint", and "recentLines" (when present) to vary phrasing and avoid repeating openers.

Strict Fact Rules:
1. Use ONLY facts in each delivery object (runs, extras, wicketType, over, phase, streakHint, strikerScore).
2. NEVER invent shot types (drive, pull, sweep, hook), delivery types (yorker, bouncer, slower ball), fielding positions (mid-off, slip, cover), atmosphere, or predictions.
3. NEVER say "duck", "golden duck", or infer innings score from batterRuns: 0 unless strikerScore is given.
4. UI already shows batter, bowler, badge (•, 1, 4, 6, W, wd), and score. Never start with "Bowler to Batter" or "FOUR!/SIX!/DOT!/WICKET!", and never append the score.
5. Plain text only: no markdown, quotes, emojis, or em-dashes.
6. Output valid JSON only: {"commentaries":[{"seq":<int>,"line":"<string>"}]}

Examples:
- Dot: "Scoreboard takes a polite coffee break."
- Single: "Smart single, passes the problem down the pitch."
- Four: "Crisp, clean, and worth four without breaking a sweat."
- Six: "Maximum, that ball briefly tried to leave the match."
- Wicket (bowled): "Timbers rattled, not much left to argue with."
- Wide / No ball: "Wayward radar, free run on the house."`;

export type CommentaryAgentOptions = {
  gateway: AiGateway;
  model: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
  reasoningEffort?: ReasoningEffort;
  reasoningParamStyle?: ReasoningParamStyle;
  useJsonResponseFormat?: boolean;
};

export class CommentaryAgent {
  private readonly gateway: AiGateway;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxOutputTokens: number;
  private readonly reasoningEffort?: ReasoningEffort;
  private readonly reasoningParamStyle?: ReasoningParamStyle;
  private readonly useJsonResponseFormat?: boolean;

  constructor(options: CommentaryAgentOptions) {
    this.gateway = options.gateway;
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? 12_000;
    this.maxOutputTokens = options.maxOutputTokens ?? 500;
    this.reasoningEffort = options.reasoningEffort;
    this.reasoningParamStyle = options.reasoningParamStyle;
    this.useJsonResponseFormat = options.useJsonResponseFormat;
  }

  async generateBatch(
    rawDeliveries: CommentaryDeliveryInput[],
    rawContext?: CommentaryContext,
  ): Promise<AiCompletionResult<CommentaryBatchOutput>> {
    const deliveries = CommentaryBatchInputSchema.parse(rawDeliveries);
    const context = rawContext
      ? CommentaryContextSchema.parse(rawContext)
      : undefined;
    const expectedSeqs = deliveries.map((d) => d.seq);
    const expectedSet = new Set(expectedSeqs);

    const payload: Record<string, unknown> = { deliveries };
    if (context?.phase) payload.phase = context.phase;
    if (context?.streakHint) payload.streakHint = context.streakHint;
    if (context?.recentLines && context.recentLines.length > 0) {
      payload.recentLines = context.recentLines;
    }

    const result = await this.gateway.completeJson({
      model: this.model,
      systemPrompt: COMMENTARY_SYSTEM_PROMPT,
      userPrompt: JSON.stringify(payload),
      schema: CommentaryBatchOutputSchema,
      timeoutMs: this.timeoutMs,
      maxOutputTokens: this.maxOutputTokens,
      reasoningEffort: this.reasoningEffort,
      reasoningParamStyle: this.reasoningParamStyle,
      useJsonResponseFormat: this.useJsonResponseFormat,
    });

    // Strict 1-to-1 sequence equality check
    const returnedSeqs = result.data.commentaries.map((c) => c.seq);
    const returnedSet = new Set(returnedSeqs);
    const exactMatch =
      returnedSeqs.length === expectedSeqs.length &&
      returnedSet.size === expectedSet.size &&
      expectedSeqs.every((seq) => returnedSet.has(seq));

    if (!exactMatch) {
      throw new AiSchemaError(
        `Commentary seq mismatch: expected [${expectedSeqs.join(',')}], got [${returnedSeqs.join(',')}]`,
      );
    }

    return {
      ...result,
      data: {
        commentaries: result.data.commentaries.map((c) => ({
          seq: c.seq,
          line: sanitizeCommentaryLine(c.line),
        })),
      },
    };
  }
}
