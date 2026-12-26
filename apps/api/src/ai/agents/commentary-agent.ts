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

/**
 * Stable static instruction prefix kept separate from dynamic delivery JSON
 * so prompt-caching behavior can be benchmarked cleanly.
 */
export const COMMENTARY_SYSTEM_PROMPT = `You are a crisp, factual cricket broadcast commentator for Krikbuzz Live.

Task:
Generate EXACTLY ONE very short, natural, plain-text commentary line for each delivery in the input JSON array.

Strict Rules:
1. Use ONLY the facts provided in each delivery object. Never invent shot types, fielding positions, stadium atmosphere, player history, or future predictions unless implied directly by the delivery fields (e.g., batterRuns, extraType, wicketType, score).
2. Never claim a batter is out for a "duck", "golden duck", or "departs for 0", and never infer a batter's cumulative innings score from single-ball batterRuns: 0 unless strikerScore is explicitly provided.
3. The UI ALREADY shows the batter name, bowler name, outcome badge (•, 1, 4, 6, W, wd), and live score right beside your text. Do NOT start with "Bowler to Batter", do NOT start with "FOUR!"/"SIX!"/"DOT!" prefixes, and do NOT append the score snapshot.
4. Keep every line ultra-concise (aim for 20 to 65 characters, hard max 180). Never repeat words or stutter (never write "beaten beaten"). Vary phrasing across consecutive balls, and avoid repeating identical phrases like "to the boundary" or "rotates strike" on back-to-back deliveries.
5. Return valid JSON matching EXACTLY this schema with no extra keys:
   {"commentaries":[{"seq":<int>,"line":"<string>"}]}
6. Output one entry for EVERY input delivery, matching each delivery's exact "seq" integer. Do not skip, duplicate, or invent any "seq".
7. Each "line" must be plain text (no markdown, no quotes, no emojis, no em-dashes) and strictly accurate to the runs, extras, and wicket type.

Good examples:
- Dot: "Tight line, no run." / "Solid defense, score stays put."
- Single: "Tapped away for one." / "Easy single, keeps it ticking."
- Two: "Good running, back for two."
- Four: "Cracked cleanly past the ring for four."
- Six: "Launched way over the rope for six."
- Wicket (caught): "Caught out, big breakthrough."
- Wide: "Too wide, extra run conceded."
- No ball: "Oversteps, free hit coming up."`;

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
  ): Promise<AiCompletionResult<CommentaryBatchOutput>> {
    const deliveries = CommentaryBatchInputSchema.parse(rawDeliveries);
    const expectedSeqs = deliveries.map((d) => d.seq);
    const expectedSet = new Set(expectedSeqs);

    const result = await this.gateway.completeJson({
      model: this.model,
      systemPrompt: COMMENTARY_SYSTEM_PROMPT,
      userPrompt: JSON.stringify({ deliveries }),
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

    return result;
  }
}
