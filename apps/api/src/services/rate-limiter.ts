export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
};

/**
 * Sliding-window in-memory rate limiter (5 messages per 10 seconds per user).
 * Keeps strict per-user bounds without blocking database writes on rejected spam.
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private opsSincePrune = 0;

  constructor(
    private readonly maxRequests = 5,
    private readonly windowMs = 10_000,
  ) {}

  private pruneExpired(cutoff: number): void {
    for (const [key, timestamps] of this.hits) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        this.hits.delete(key);
      } else if (fresh.length !== timestamps.length) {
        this.hits.set(key, fresh);
      }
    }
  }

  consume(key: string, nowMs: number = Date.now()): RateLimitResult {
    const cutoff = nowMs - this.windowMs;
    this.opsSincePrune += 1;
    if (this.hits.size > 500 && this.opsSincePrune >= 100) {
      this.opsSincePrune = 0;
      this.pruneExpired(cutoff);
    }

    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0]!;
      const retryAfterMs = Math.max(1, oldest + this.windowMs - nowMs);
      this.hits.set(key, recent);
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs,
      };
    }

    recent.push(nowMs);
    this.hits.set(key, recent);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterMs: 0,
    };
  }

  reset(key?: string): void {
    if (key) {
      this.hits.delete(key);
    } else {
      this.hits.clear();
    }
  }
}
