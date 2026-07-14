import Redis, { RedisOptions } from "ioredis";

const appName = "fullstack_mono_cache";

// Singleton instance holder
let redisInstance: Redis | null = null;

/**
 * Get or create a Redis client instance
 * Uses singleton pattern to ensure only one connection exists
 */
export function getRedis(): Redis {
  if (!redisInstance) {
    console.log(`[${appName}] Creating new Redis connection...`);

    const config: RedisOptions = {
      host: process.env.REDIS_HOST || "localhost",
      port: parseInt(process.env.REDIS_PORT || "6379"),
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || "0"),

      // Connection settings
      // Reconnect on error
      retryStrategy(times) {
        const delay = Math.min(times * 50, 2000);
        console.log(`[${appName}] Retrying Redis connection (attempt ${times})...`);
        return delay;
      },

      // Maximum number of reconnection attempts
      maxRetriesPerRequest: parseInt(process.env.REDIS_MAX_RETRIES || "3"),

      // Enable offline queue
      enableOfflineQueue: true,

      // Connection timeout (10 seconds)
      connectTimeout: parseInt(process.env.REDIS_CONNECT_TIMEOUT || "10000"),

      // Keep alive settings
      keepAlive: parseInt(process.env.REDIS_KEEPALIVE || "30000"),

      // Lazy connect - don't connect until first command
      lazyConnect: false,

      // Enable auto pipelining for better performance
      enableAutoPipelining: true,
    };

    // TLS/SSL configuration if enabled
    if (process.env.REDIS_TLS === "true") {
      config.tls = {};
    }

    redisInstance = new Redis(config);

    // Event handlers
    redisInstance.on("connect", () => {
      console.log(`[${appName}] Redis connection established`);
    });

    redisInstance.on("ready", () => {
      console.log(`[${appName}] Redis is ready to accept commands`);
    });

    redisInstance.on("error", (err) => {
      console.error(`[${appName}] Redis error:`, err.message);
    });

    redisInstance.on("close", () => {
      console.log(`[${appName}] Redis connection closed`);
    });

    redisInstance.on("reconnecting", (time: number) => {
      console.log(`[${appName}] Redis reconnecting in ${time}ms...`);
    });

    redisInstance.on("end", () => {
      console.log(`[${appName}] Redis connection ended`);
    });
  }

  return redisInstance;
}

/**
 * Export a lazy-evaluated Redis instance
 */
export const redis = getRedis();

/**
 * Get Redis connection status
 */
export function getRedisStatus(): {
  status: string;
  connected: boolean;
} {
  if (!redisInstance) {
    return {
      status: "not_initialized",
      connected: false,
    };
  }

  return {
    status: redisInstance.status,
    connected: redisInstance.status === "ready" || redisInstance.status === "connect",
  };
}

/**
 * Gracefully close Redis connection
 */
export async function closeRedis(): Promise<void> {
  if (redisInstance) {
    console.log(`[${appName}] Closing Redis connection...`);
    await redisInstance.quit();
    redisInstance = null;
    console.log(`[${appName}] Redis connection closed`);
  }
}

/**
 * Disconnect Redis connection immediately
 * Use this for emergency shutdowns
 */
export function disconnectRedis(): void {
  if (redisInstance) {
    console.log(`[${appName}] Disconnecting Redis immediately...`);
    redisInstance.disconnect();
    redisInstance = null;
    console.log(`[${appName}] Redis disconnected`);
  }
}
