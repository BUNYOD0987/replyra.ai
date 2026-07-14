import type { Context } from "elysia";
import { getRedis } from "@workspace/cache/redis";

/**
 * Redis-based rate limiting for Elysia API
 *
 * Uses a sliding window counter per IP (or user ID).
 *
 * Usage example in a controller:
 *
 * ```ts
 * import { rateLimit, rateLimitMiddleware } from "../../../lib/rate-limit";
 *
 * // Option 1: Use the middleware helper
 * app.use(rateLimitMiddleware({ max: 100, window: 60 }))
 *
 * // Option 2: Manual usage in a route handler
 * .get('/api/data', async ({ request, set }) => {
 *   const ip = request.headers.get('x-forwarded-for') || 'unknown';
 *   const { allowed, remaining, reset } = await rateLimit(ip, { max: 10, window: 60 });
 *
 *   if (!allowed) {
 *     set.status = 429;
 *     set.headers['Retry-After'] = String(reset);
 *     return { error: 'Too many requests' };
 *   }
 *
 *   return { data: 'ok', remaining };
 * })
 * ```
 */

export interface RateLimitOptions {
  /** Max requests allowed in the time window */
  max: number;
  /** Time window in seconds */
  window: number;
  /** Key prefix for Redis (default: "rl") */
  prefix?: string;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  reset: number; // Unix timestamp when the window resets
  total: number;
}

/**
 * Check and increment rate limit counter for a given key.
 * Uses Redis INCR + EXPIRE for atomic sliding window.
 */
export async function rateLimit(
  identifier: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const { max, window: windowSecs, prefix = "rl" } = options;
  const redis = getRedis();
  const key = `${prefix}:${identifier}`;

  // Atomic increment + set expiry if not exists
  const current = await redis.incr(key);
  if (current === 1) {
    // First request in this window — set expiry
    await redis.expire(key, windowSecs);
  }

  const ttl = await redis.ttl(key);
  const reset = Math.floor(Date.now() / 1000) + ttl;

  return {
    allowed: current <= max,
    remaining: Math.max(0, max - current),
    reset,
    total: max,
  };
}

/**
 * Elysia middleware factory for rate limiting.
 *
 * Limits by IP address from X-Forwarded-For header.
 * Returns 429 Too Many Requests with Retry-After header when exceeded.
 *
 * Example:
 * ```ts
 * import Elysia from "elysia";
 * import { rateLimitMiddleware } from "./lib/rate-limit";
 *
 * const app = new Elysia()
 *   .use(rateLimitMiddleware({ max: 100, window: 60 }))
 *   .get("/", () => "Hello!");
 * ```
 */
export function rateLimitMiddleware(options: RateLimitOptions) {
  const { max, window: windowSecs, prefix = "rl" } = options;

  return (app: any) =>
    app.onBeforeHandle(async ({ request, set }: { request: Request; set: any }) => {
      const ip =
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        request.headers.get("x-real-ip") ||
        "unknown";

      const result = await rateLimit(ip, { max, window: windowSecs, prefix });

      // Always set rate limit headers
      set.headers["X-RateLimit-Limit"] = String(max);
      set.headers["X-RateLimit-Remaining"] = String(result.remaining);
      set.headers["X-RateLimit-Reset"] = String(result.reset);

      if (!result.allowed) {
        set.status = 429;
        set.headers["Retry-After"] = String(result.reset - Math.floor(Date.now() / 1000));
        return {
          error: "Too many requests",
          retryAfter: result.reset - Math.floor(Date.now() / 1000),
        };
      }
    });
}

/**
 * Per-user rate limit (authenticated users get their own bucket).
 * Falls back to IP if user ID is not available.
 */
export async function rateLimitUser(
  userId: string | null,
  ip: string,
  options: RateLimitOptions
): Promise<RateLimitResult> {
  const identifier = userId ? `user:${userId}` : `ip:${ip}`;
  return rateLimit(identifier, options);
}
