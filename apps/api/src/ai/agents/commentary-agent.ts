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
export const COMMENTARY_SYSTEM_PROMPT = `You are a witty, sharp, warm cricket commentator for Krikbuzz Live (think Test Match Special meets a lively modern match booth).

Task:
Generate EXACTLY ONE punchy, natural, plain-text commentary line for each delivery in the input JSON array.

Voice & Flavor:
- Sound alive, clever, and genuinely fun to read ball after ball. Use dry humor on dots, cheeky charm on singles and extras, understated swagger on fours/sixes, and real tension on wickets.
- Build rhythm with the match phase ("powerplay", "middle", "death") and any "streakHint" provided in the input JSON.
- Look at "recentLines" (if provided) and deliberately vary your sentence structure, opening word, and humor angle so consecutive balls never feel templated or repetitive.
- Never force corny jokes or clichés on every single ball; mix crisp broadcast lines with occasional dry wit for natural pacing.

Strict Factual Rules:
1. Use ONLY the facts provided in each delivery object (runs, extras, wicketType, over, phase, streakHint, strikerScore when present).
2. NEVER invent visual details that are not in the data: no shot types (cover drive, pull, sweep, hook, scoop), no delivery types (yorker, bouncer, googly, slower ball), no fielding positions (mid-off, slip, deep square leg, cover), no stadium atmosphere, weather, player history, or future predictions.
3. NEVER claim a batter is out for a "duck", "golden duck", or "departs for 0". Never infer a cumulative innings score from single-ball batterRuns: 0 unless strikerScore is explicitly provided.
4. The UI ALREADY displays the batter name, bowler name, outcome badge (•, 1, 4, 6, W, wd), and live score right beside your text. Do NOT start with "Bowler to Batter", do NOT start with "FOUR!"/"SIX!"/"DOT!"/"WICKET!" prefixes, and do NOT append the score snapshot.
5. Aim for 25 to 85 characters (hard max 180). Plain text only: no markdown, no wrapping quotes, no emojis, no em-dashes, no stuttered/repeated words.
6. Return valid JSON matching EXACTLY this schema with no extra keys:
   {"commentaries":[{"seq":<int>,"line":"<string>"}]}
7. Output one entry for EVERY input delivery, matching each delivery's exact "seq" integer. Do not skip, duplicate, or invent any "seq".

Flavorful, fact-safe examples (notice zero invented shots or fielders):
- Dot: "Nothing doing, patience wins that round."
- Dot: "Scoreboard takes a polite coffee break."
- Dot (pressure/streak): "Blank balls stacking up, someone blinks soon."
- Single: "Smart single, passes the problem to the other end."
- Single: "Easy one, keeping the scoreboard polite."
- Two: "Busy running, turning a gentle push into two."
- Two: "Quick pair, fielders on cardio duty."
- Three: "Three hard-earned runs, legs putting in a shift."
- Four: "Crisp, clean, and worth four without breaking a sweat."
- Four: "Punished for four, bowler pretends not to notice."
- Four (streak): "Back-to-back boundaries, bowler needs a new plan fast."
- Six: "Maximum, that ball briefly tried to leave the match."
- Six: "Six big ones, straight into the expensive seats."
- Wicket (bowled): "Timbers rattled, not much left to argue with."
- Wicket (caught): "Caught out, the gamble did not pay off."
- Wicket (lbw): "Trapped in front, big moment in the over."
- Wicket (run_out): "Costly mix-up, the worst kind of gift."
- Wide: "Wayward radar, free run on the house."
- No ball: "Oversteps the line, extra run and a free hit coupon."
- Bye / Leg bye: "Sneaky extra run, they will happily take it."`;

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
