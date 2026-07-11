export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

/**
 * Optional explicit Redis password. If set, it overrides any password embedded
 * in REDIS_URL. ioredis also parses `redis://:pass@host:port` URLs natively,
 * so either mechanism works; this env var exists for setups that keep the
 * password out of the URL.
 */
export const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;
