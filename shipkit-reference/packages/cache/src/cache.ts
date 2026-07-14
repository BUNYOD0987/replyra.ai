import { getRedis } from "./redis";
import type { Redis } from "ioredis";

export interface CacheOptions {
  /**
   * Time to live in seconds
   */
  ttl?: number;
  /**
   * Namespace/prefix for cache keys
   */
  prefix?: string;
}

export class CacheService {
  private redis: Redis;
  private defaultTTL: number;
  private prefix: string;

  constructor(options: CacheOptions = {}) {
    this.redis = getRedis();
    this.defaultTTL = options.ttl || 3600; // 1 hour default
    this.prefix = options.prefix || "cache";
  }

  /**
   * Generate cache key with prefix
   */
  private key(key: string): string {
    return `${this.prefix}:${key}`;
  }

  /**
   * Set a value in cache
   */
  async set<T = any>(key: string, value: T, ttl?: number): Promise<void> {
    const cacheKey = this.key(key);
    const serialized = JSON.stringify(value);
    const expiresIn = ttl || this.defaultTTL;

    if (expiresIn > 0) {
      await this.redis.setex(cacheKey, expiresIn, serialized);
    } else {
      await this.redis.set(cacheKey, serialized);
    }
  }

  /**
   * Get a value from cache
   */
  async get<T = any>(key: string): Promise<T | null> {
    const cacheKey = this.key(key);
    const value = await this.redis.get(cacheKey);

    if (!value) {
      return null;
    }

    try {
      return JSON.parse(value) as T;
    } catch {
      return value as T;
    }
  }

  /**
   * Delete a value from cache
   */
  async del(key: string | string[]): Promise<number> {
    const keys = Array.isArray(key) ? key : [key];
    const cacheKeys = keys.map((k) => this.key(k));
    return await this.redis.del(...cacheKeys);
  }

  /**
   * Check if key exists
   */
  async has(key: string): Promise<boolean> {
    const cacheKey = this.key(key);
    const exists = await this.redis.exists(cacheKey);
    return exists === 1;
  }

  /**
   * Get remaining TTL for a key
   */
  async ttl(key: string): Promise<number> {
    const cacheKey = this.key(key);
    return await this.redis.ttl(cacheKey);
  }

  /**
   * Set expiration on a key
   */
  async expire(key: string, seconds: number): Promise<boolean> {
    const cacheKey = this.key(key);
    const result = await this.redis.expire(cacheKey, seconds);
    return result === 1;
  }

  /**
   * Increment a numeric value
   */
  async incr(key: string, amount: number = 1): Promise<number> {
    const cacheKey = this.key(key);
    return await this.redis.incrby(cacheKey, amount);
  }

  /**
   * Decrement a numeric value
   */
  async decr(key: string, amount: number = 1): Promise<number> {
    const cacheKey = this.key(key);
    return await this.redis.decrby(cacheKey, amount);
  }

  /**
   * Get all keys matching a pattern
   */
  async keys(pattern: string = "*"): Promise<string[]> {
    const searchPattern = this.key(pattern);
    const keys = await this.redis.keys(searchPattern);
    // Remove prefix from returned keys
    return keys.map((k) => k.replace(`${this.prefix}:`, ""));
  }

  /**
   * Delete all keys matching a pattern
   */
  async delPattern(pattern: string): Promise<number> {
    const searchPattern = this.key(pattern);
    const keys = await this.redis.keys(searchPattern);

    if (keys.length === 0) {
      return 0;
    }

    return await this.redis.del(...keys);
  }

  /**
   * Clear all cache keys with current prefix
   */
  async clear(): Promise<number> {
    return await this.delPattern("*");
  }

  /**
   * Get or set pattern - get from cache or execute function and cache result
   */
  async getOrSet<T = any>(
    key: string,
    fetcher: () => Promise<T>,
    ttl?: number
  ): Promise<T> {
    const cached = await this.get<T>(key);

    if (cached !== null) {
      return cached;
    }

    const value = await fetcher();
    await this.set(key, value, ttl);
    return value;
  }

  /**
   * Set multiple values at once
   */
  async mset(entries: Record<string, any>, ttl?: number): Promise<void> {
    const pipeline = this.redis.pipeline();

    for (const [key, value] of Object.entries(entries)) {
      const cacheKey = this.key(key);
      const serialized = JSON.stringify(value);
      const expiresIn = ttl || this.defaultTTL;

      if (expiresIn > 0) {
        pipeline.setex(cacheKey, expiresIn, serialized);
      } else {
        pipeline.set(cacheKey, serialized);
      }
    }

    await pipeline.exec();
  }

  /**
   * Get multiple values at once
   */
  async mget<T = any>(keys: string[]): Promise<(T | null)[]> {
    const cacheKeys = keys.map((k) => this.key(k));
    const values = await this.redis.mget(...cacheKeys);

    return values.map((value) => {
      if (!value) {
        return null;
      }

      try {
        return JSON.parse(value) as T;
      } catch {
        return value as T;
      }
    });
  }

  /**
   * Add value to a set
   */
  async sadd(key: string, ...members: string[]): Promise<number> {
    const cacheKey = this.key(key);
    return await this.redis.sadd(cacheKey, ...members);
  }

  /**
   * Get all members of a set
   */
  async smembers(key: string): Promise<string[]> {
    const cacheKey = this.key(key);
    return await this.redis.smembers(cacheKey);
  }

  /**
   * Remove member from a set
   */
  async srem(key: string, ...members: string[]): Promise<number> {
    const cacheKey = this.key(key);
    return await this.redis.srem(cacheKey, ...members);
  }

  /**
   * Check if member exists in set
   */
  async sismember(key: string, member: string): Promise<boolean> {
    const cacheKey = this.key(key);
    const result = await this.redis.sismember(cacheKey, member);
    return result === 1;
  }

  /**
   * Push value to a list (right)
   */
  async rpush(key: string, ...values: string[]): Promise<number> {
    const cacheKey = this.key(key);
    return await this.redis.rpush(cacheKey, ...values);
  }

  /**
   * Push value to a list (left)
   */
  async lpush(key: string, ...values: string[]): Promise<number> {
    const cacheKey = this.key(key);
    return await this.redis.lpush(cacheKey, ...values);
  }

  /**
   * Get range from list
   */
  async lrange(key: string, start: number = 0, stop: number = -1): Promise<string[]> {
    const cacheKey = this.key(key);
    return await this.redis.lrange(cacheKey, start, stop);
  }

  /**
   * Set hash field
   */
  async hset(key: string, field: string, value: any): Promise<number> {
    const cacheKey = this.key(key);
    const serialized = typeof value === "string" ? value : JSON.stringify(value);
    return await this.redis.hset(cacheKey, field, serialized);
  }

  /**
   * Get hash field
   */
  async hget<T = any>(key: string, field: string): Promise<T | null> {
    const cacheKey = this.key(key);
    const value = await this.redis.hget(cacheKey, field);

    if (!value) {
      return null;
    }

    try {
      return JSON.parse(value) as T;
    } catch {
      return value as T;
    }
  }

  /**
   * Get all hash fields and values
   */
  async hgetall<T = any>(key: string): Promise<Record<string, T>> {
    const cacheKey = this.key(key);
    const hash = await this.redis.hgetall(cacheKey);

    const result: Record<string, T> = {};
    for (const [field, value] of Object.entries(hash)) {
      try {
        result[field] = JSON.parse(value) as T;
      } catch {
        result[field] = value as T;
      }
    }

    return result;
  }

  /**
   * Delete hash field
   */
  async hdel(key: string, ...fields: string[]): Promise<number> {
    const cacheKey = this.key(key);
    return await this.redis.hdel(cacheKey, ...fields);
  }
}

/**
 * Create a new cache service instance
 */
export function createCache(options?: CacheOptions): CacheService {
  return new CacheService(options);
}

/**
 * Default cache instance
 */
export const cache = createCache();
