import type { PredictionBucket } from '@krikbuzz/shared';

const BUCKET_ORDER: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function isValidPredictionBucket(value: unknown): value is PredictionBucket {
  return value === '0-5' || value === '6-10' || value === '11+';
}

export function getPredictionBucketForRuns(overRuns: number): PredictionBucket {
  if (overRuns <= 5) return '0-5';
  if (overRuns <= 10) return '6-10';
  return '11+';
}

export function scorePredictionBucket(
  predicted: PredictionBucket,
  actual: PredictionBucket,
): { points: 0 | 3 | 10; outcome: 'exact' | 'adjacent' | 'miss' } {
  const diff = Math.abs(
    BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actual),
  );
  if (diff === 0) return { points: 10, outcome: 'exact' };
  if (diff === 1) return { points: 3, outcome: 'adjacent' };
  return { points: 0, outcome: 'miss' };
}

export function getOpenPredictionOver(params: {
  legalBalls: number;
  hasAnyInningsDelivery: boolean;
  maxOvers: number;
}): number | null {
  const nextOver = !params.hasAnyInningsDelivery
    ? 1
    : Math.floor(params.legalBalls / 6) + 2;
  return nextOver <= params.maxOvers ? nextOver : null;
}
