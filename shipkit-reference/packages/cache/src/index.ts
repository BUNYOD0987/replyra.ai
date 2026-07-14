// Export Redis client utilities
export { getRedis, redis, getRedisStatus, closeRedis, disconnectRedis } from "./redis";

// Export cache service
export {
  CacheService,
  createCache,
  cache,
  type CacheOptions,
} from "./cache";

// Re-export ioredis types
export type { Redis, RedisOptions } from "ioredis";
