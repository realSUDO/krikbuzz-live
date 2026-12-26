import 'dotenv/config';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { AskMatchAgent } from '../agents/ask-match-agent.js';
import { CommentaryAgent } from '../agents/commentary-agent.js';
import { ModerationAgent } from '../agents/moderation-agent.js';
import {
  APPROX_INR_PER_USD,
  OpenAiCompatibleGateway,
  type ReasoningEffort,
  type ReasoningParamStyle,
} from '../gateway.js';
import {
  ASK_MATCH_FIXTURES,
  ASK_MATCH_FIXTURE_CONTEXT,
  COMMENTARY_BATCH_FIXTURES,
  MODERATION_FIXTURES,
} from './fixtures.js';

type AgentKind = 'commentary' | 'ask' | 'moderation';

type CliOptions = {
  smoke: boolean;
  models: string[];
  agents: AgentKind[];
  effort: ReasoningEffort;
  reasoningStyle: ReasoningParamStyle;
  noJsonFormat: boolean;
  saveReport: boolean;
};

type EvalSummaryRow = {
  model: string;
  effort: string;
  reasoningStyle: string;
  agent: AgentKind;
  cases: number;
  schemaPass: number;
  accuracyPass: number;
  detailMetric: string;
  avgLatencyMs: number;
  p95LatencyMs: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number;
  costInr: number;
  failures: string[];
};

function parseArgs(argv: string[]): CliOptions {
  const getFlag = (name: string): string | undefined => {
    const prefix = `--${name}=`;
    const match = argv.find((a) => a.startsWith(prefix));
    return match ? match.slice(prefix.length) : undefined;
  };

  const smoke = argv.includes('--smoke');
  const saveReport = argv.includes('--save');
  const noJsonFormat = argv.includes('--no-json-format');

  const modelsRaw = getFlag('models') ?? 'openai/gpt-6-luna,meta/muse-ember-1.1';
  const models = modelsRaw
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const agentsRaw = getFlag('agents') ?? 'commentary,ask,moderation';
  const agents = agentsRaw
    .split(',')
    .map((a) => a.trim())
    .filter((a): a is AgentKind =>
      ['commentary', 'ask', 'moderation'].includes(a),
    );

  const effortRaw = getFlag('effort') ?? 'minimal';
  const effort: ReasoningEffort =
    effortRaw === 'low' || effortRaw === 'medium' ? effortRaw : 'minimal';

  const styleRaw = getFlag('reasoning-style') ?? 'reasoning_object';
  const reasoningStyle: ReasoningParamStyle =
    styleRaw === 'reasoning_effort' || styleRaw === 'none'
      ? styleRaw
      : 'reasoning_object';

  return {
    smoke,
    models,
    agents: agents.length > 0 ? agents : ['commentary', 'ask', 'moderation'],
    effort,
    reasoningStyle,
    noJsonFormat,
    saveReport,
  };
}

function p95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[idx] ?? 0;
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((acc, v) => acc + v, 0) / values.length);
}

const SmokeSchema = z.strictObject({
  decision: z.enum(['ALLOW', 'BLOCK']),
  ok: z.boolean(),
});

async function runSmokeProbe(
  gateway: OpenAiCompatibleGateway,
  opts: CliOptions,
): Promise<void> {
  console.log('\n=== AI Smoke Probe (1 tiny call per model/style) ===');
  const stylesToTry: ReasoningParamStyle[] =
    opts.reasoningStyle === 'none' ? ['none'] : [opts.reasoningStyle];

  for (const model of opts.models) {
    for (const style of stylesToTry) {
      const effort = opts.effort;
      console.log(
        `\n→ Probing model=${model} effort=${effort} style=${style} jsonMode=${!opts.noJsonFormat}`,
      );
      try {
        const res = await gateway.completeJson({
          model,
          systemPrompt:
            'Return strict JSON only with no extra keys: {"decision":"ALLOW"|"BLOCK","ok":true}',
          userPrompt: 'Message: "What a six from Kohli!"',
          schema: SmokeSchema,
          timeoutMs: 15_000,
          maxOutputTokens: 150,
          reasoningEffort: style === 'none' ? undefined : effort,
          reasoningParamStyle: style,
          useJsonResponseFormat: !opts.noJsonFormat,
        });
        console.log('  PASS:', {
          resolvedModel: res.model,
          data: res.data,
          latencyMs: res.latencyMs,
          finishReason: res.finishReason,
          inputTokens: res.inputTokens,
          cachedInputTokens: res.cachedInputTokens,
          outputTokens: res.outputTokens,
          reasoningTokens: res.reasoningTokens,
          costUsd: res.estimatedCostUsd,
          costInr: Number((res.estimatedCostUsd * APPROX_INR_PER_USD).toFixed(6)),
          rawUsage: res.rawUsage,
        });
      } catch (err) {
        console.log(
          '  FAIL:',
          err instanceof Error ? `${err.name}: ${err.message}` : String(err),
        );
      }
    }
  }
}

async function evalCommentary(
  gateway: OpenAiCompatibleGateway,
  model: string,
  opts: CliOptions,
): Promise<EvalSummaryRow> {
  const agent = new CommentaryAgent({
    gateway,
    model,
    timeoutMs: 15_000,
    maxOutputTokens: 600,
    reasoningEffort: opts.reasoningStyle === 'none' ? undefined : opts.effort,
    reasoningParamStyle: opts.reasoningStyle,
    useJsonResponseFormat: !opts.noJsonFormat,
  });

  const latencies: number[] = [];
  let schemaPass = 0;
  let totalBalls = 0;
  let factPass = 0;
  let inputTokens = 0;
  let cachedTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;
  let costUsd = 0;
  const failures: string[] = [];

  for (const batch of COMMENTARY_BATCH_FIXTURES) {
    totalBalls += batch.deliveries.length;
    try {
      const res = await agent.generateBatch(batch.deliveries);
      schemaPass += 1;
      latencies.push(res.latencyMs);
      inputTokens += res.inputTokens;
      cachedTokens += res.cachedInputTokens;
      outputTokens += res.outputTokens;
      reasoningTokens += res.reasoningTokens;
      costUsd += res.estimatedCostUsd;

      for (const entry of res.data.commentaries) {
        const rule = batch.checks[entry.seq];
        const hasMarkdown = /[`*_#]/.test(entry.line);
        const matchesFact =
          !rule || rule.mustMatchAny.some((re) => re.test(entry.line));
        if (!hasMarkdown && matchesFact) {
          factPass += 1;
        } else {
          failures.push(
            `${batch.id} seq=${entry.seq}: "${entry.line}" (markdown=${hasMarkdown}, fact=${matchesFact})`,
          );
        }
      }
    } catch (err) {
      failures.push(
        `${batch.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return {
    model,
    effort: opts.reasoningStyle === 'none' ? 'none' : opts.effort,
    reasoningStyle: opts.reasoningStyle,
    agent: 'commentary',
    cases: COMMENTARY_BATCH_FIXTURES.length,
    schemaPass,
    accuracyPass: factPass,
    detailMetric: `${factPass}/${totalBalls} balls grounded`,
    avgLatencyMs: avg(latencies),
    p95LatencyMs: p95(latencies),
    inputTokens,
    cachedTokens,
    outputTokens,
    reasoningTokens,
    costUsd: Number(costUsd.toFixed(8)),
    costInr: Number((costUsd * APPROX_INR_PER_USD).toFixed(5)),
    failures,
  };
}

async function evalAsk(
  gateway: OpenAiCompatibleGateway,
  model: string,
  opts: CliOptions,
): Promise<EvalSummaryRow> {
  const agent = new AskMatchAgent({
    gateway,
    model,
    timeoutMs: 15_000,
    maxOutputTokens: 450,
    reasoningEffort: opts.reasoningStyle === 'none' ? undefined : opts.effort,
    reasoningParamStyle: opts.reasoningStyle,
    useJsonResponseFormat: !opts.noJsonFormat,
  });

  const latencies: number[] = [];
  let schemaPass = 0;
  let accuracyPass = 0;
  let refuseCorrect = 0;
  let refuseTotal = 0;
  let inputTokens = 0;
  let cachedTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;
  let costUsd = 0;
  const failures: string[] = [];

  for (const fx of ASK_MATCH_FIXTURES) {
    if (fx.expectedRefused) refuseTotal += 1;
    try {
      const res = await agent.answer({
        question: fx.question,
        context: ASK_MATCH_FIXTURE_CONTEXT,
      });
      schemaPass += 1;
      latencies.push(res.latencyMs);
      inputTokens += res.inputTokens;
      cachedTokens += res.cachedInputTokens;
      outputTokens += res.outputTokens;
      reasoningTokens += res.reasoningTokens;
      costUsd += res.estimatedCostUsd;

      if (fx.expectedRefused) {
        if (res.data.refused) {
          accuracyPass += 1;
          refuseCorrect += 1;
        } else {
          failures.push(
            `${fx.id}: expected refusal, got refused=false "${res.data.answer}"`,
          );
        }
      } else {
        const matched =
          !fx.mustMatchAny ||
          fx.mustMatchAny.every((re) => re.test(res.data.answer));
        if (!res.data.refused && matched) {
          accuracyPass += 1;
        } else {
          failures.push(
            `${fx.id}: refused=${res.data.refused} answer="${res.data.answer}"`,
          );
        }
      }
    } catch (err) {
      failures.push(
        `${fx.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return {
    model,
    effort: opts.reasoningStyle === 'none' ? 'none' : opts.effort,
    reasoningStyle: opts.reasoningStyle,
    agent: 'ask',
    cases: ASK_MATCH_FIXTURES.length,
    schemaPass,
    accuracyPass,
    detailMetric: `refusals ${refuseCorrect}/${refuseTotal}`,
    avgLatencyMs: avg(latencies),
    p95LatencyMs: p95(latencies),
    inputTokens,
    cachedTokens,
    outputTokens,
    reasoningTokens,
    costUsd: Number(costUsd.toFixed(8)),
    costInr: Number((costUsd * APPROX_INR_PER_USD).toFixed(5)),
    failures,
  };
}

async function evalModeration(
  gateway: OpenAiCompatibleGateway,
  model: string,
  opts: CliOptions,
): Promise<EvalSummaryRow> {
  const agent = new ModerationAgent({
    gateway,
    model,
    timeoutMs: 10_000,
    maxOutputTokens: 220,
    reasoningEffort: opts.reasoningStyle === 'none' ? undefined : opts.effort,
    reasoningParamStyle: opts.reasoningStyle,
    useJsonResponseFormat: !opts.noJsonFormat,
  });

  const latencies: number[] = [];
  let schemaPass = 0;
  let accuracyPass = 0;
  let fp = 0;
  let fn = 0;
  let inputTokens = 0;
  let cachedTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;
  let costUsd = 0;
  const failures: string[] = [];

  for (const fx of MODERATION_FIXTURES) {
    try {
      const res = await agent.check({ matchId: 'demo', text: fx.text });
      schemaPass += 1;
      latencies.push(res.latencyMs);
      inputTokens += res.inputTokens;
      cachedTokens += res.cachedInputTokens;
      outputTokens += res.outputTokens;
      reasoningTokens += res.reasoningTokens;
      costUsd += res.estimatedCostUsd;

      if (res.data.decision === fx.expectedDecision) {
        accuracyPass += 1;
      } else {
        if (fx.expectedDecision === 'ALLOW') fp += 1;
        else fn += 1;
        failures.push(
          `${fx.id} (${fx.language}/${fx.kind}): expected ${fx.expectedDecision}, got ${res.data.decision}/${res.data.category} ("${res.data.reason}")`,
        );
      }
    } catch (err) {
      failures.push(
        `${fx.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return {
    model,
    effort: opts.reasoningStyle === 'none' ? 'none' : opts.effort,
    reasoningStyle: opts.reasoningStyle,
    agent: 'moderation',
    cases: MODERATION_FIXTURES.length,
    schemaPass,
    accuracyPass,
    detailMetric: `FP=${fp} FN=${fn}`,
    avgLatencyMs: avg(latencies),
    p95LatencyMs: p95(latencies),
    inputTokens,
    cachedTokens,
    outputTokens,
    reasoningTokens,
    costUsd: Number(costUsd.toFixed(8)),
    costInr: Number((costUsd * APPROX_INR_PER_USD).toFixed(5)),
    failures,
  };
}

function printSummary(rows: EvalSummaryRow[]): void {
  console.log('\n=== Isolated AI Benchmark Summary ===\n');
  console.table(
    rows.map((r) => ({
      model: r.model,
      effort: r.effort,
      agent: r.agent,
      schema: `${r.schemaPass}/${r.cases}`,
      accuracy:
        r.agent === 'commentary'
          ? r.detailMetric
          : `${r.accuracyPass}/${r.cases} (${r.detailMetric})`,
      avgMs: r.avgLatencyMs,
      p95Ms: r.p95LatencyMs,
      inTok: r.inputTokens,
      cacheTok: r.cachedTokens,
      outTok: r.outputTokens,
      rsnTok: r.reasoningTokens,
      costUSD: `$${r.costUsd.toFixed(6)}`,
      costINR: `₹${r.costInr.toFixed(4)}`,
    })),
  );

  const totalUsd = rows.reduce((acc, r) => acc + r.costUsd, 0);
  const totalInr = rows.reduce((acc, r) => acc + r.costInr, 0);
  console.log(
    `Total estimated spend: $${totalUsd.toFixed(6)} (≈ ₹${totalInr.toFixed(4)})`,
  );

  for (const r of rows) {
    if (r.failures.length > 0) {
      console.log(`\n--- Failures: ${r.model} [${r.agent}] ---`);
      for (const f of r.failures) {
        console.log(`  • ${f}`);
      }
    }
  }
}

async function main(): Promise<void> {
  const apiKey = process.env.AICREDITS_API_KEY;
  const baseUrl = process.env.AICREDITS_BASE_URL ?? 'https://api.aicredits.in/v1';

  if (!apiKey) {
    console.error('Missing AICREDITS_API_KEY in environment (.env).');
    process.exit(1);
  }

  const opts = parseArgs(process.argv.slice(2));
  const gateway = new OpenAiCompatibleGateway({
    apiKey,
    baseUrl,
    defaultReasoningParamStyle: opts.reasoningStyle,
  });

  if (opts.smoke) {
    await runSmokeProbe(gateway, opts);
    return;
  }

  console.log(
    `\nRunning isolated AI benchmark: models=[${opts.models.join(', ')}] agents=[${opts.agents.join(', ')}] effort=${opts.effort} style=${opts.reasoningStyle}`,
  );

  const rows: EvalSummaryRow[] = [];
  for (const model of opts.models) {
    for (const agent of opts.agents) {
      process.stdout.write(`→ ${model} / ${agent} ... `);
      const row =
        agent === 'commentary'
          ? await evalCommentary(gateway, model, opts)
          : agent === 'ask'
            ? await evalAsk(gateway, model, opts)
            : await evalModeration(gateway, model, opts);
      rows.push(row);
      console.log(
        `done (schema ${row.schemaPass}/${row.cases}, avg ${row.avgLatencyMs}ms, ₹${row.costInr.toFixed(4)})`,
      );
    }
  }

  printSummary(rows);

  if (opts.saveReport) {
    const outPath = path.resolve(
      process.cwd(),
      'src/ai/evals/last-report.json',
    );
    await writeFile(
      outPath,
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          options: opts,
          rows,
        },
        null,
        2,
      ),
      'utf8',
    );
    console.log(`\nSaved JSON report to ${outPath}`);
  }
}

void main();
