import { AppHttpError } from "../../course/helpers";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();
let operationCount = 0;
const MAX_BUCKETS = 50_000;

const pruneBuckets = (now: number) => {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  if (buckets.size > MAX_BUCKETS) {
    /// Bound memory under abusive traffic by evicting the oldest windows.
    const entries = [...buckets.entries()].sort(
      (a, b) => a[1].resetAt - b[1].resetAt
    );
    const excess = buckets.size - MAX_BUCKETS + 1_000;
    for (let i = 0; i < excess && i < entries.length; i++) {
      buckets.delete(entries[i][0]);
    }
  }
};

/**
 * Lightweight fixed-window, per-process rate limiter. It is dependency-free so
 * a Redis outage never disables abuse protection for live classroom actions.
 */
export const enforceRateLimit = (
  scope: string,
  identifier: string,
  limit: number,
  windowMs: number
): { remaining: number; retryAfterSec: number } => {
  const now = Date.now();
  if (++operationCount % 1_000 === 0) pruneBuckets(now);

  const key = `${scope}:${identifier}`;
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;

  if (bucket.count > limit) {
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    throw new AppHttpError(
      429,
      `Too many requests. Try again in ${retryAfterSec} seconds`
    );
  }

  return {
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
};

/// Only intended for automated tests.
export const resetRateLimitBucketsForTests = () => {
  buckets.clear();
  operationCount = 0;
};
