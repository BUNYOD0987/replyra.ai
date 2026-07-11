import IORedis from "ioredis";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

// Optional explicit password — overrides any password embedded in REDIS_URL.
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;

/**
 * Producer connection (used by the API to enqueue jobs and by Bull Board).
 * Uses the default `maxRetriesPerRequest` — unlike a Worker, which requires
 * `null`.
 *
 * `lazyConnect: true` — do NOT open the socket on import. The API imports this
 * module transitively (queue/admin services), and an eager connection would
 * leave an open handle at boot, hanging `bun test`. The first command (`add`)
 * establishes the connection.
 */
export const producerConnection = new IORedis(REDIS_URL, {
  lazyConnect: true,
  ...(REDIS_PASSWORD ? { password: REDIS_PASSWORD } : {}),
});
