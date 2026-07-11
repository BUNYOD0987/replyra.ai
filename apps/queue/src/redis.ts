import IORedis from "ioredis";
import { REDIS_PASSWORD, REDIS_URL } from "./env";

/**
 * Worker connection. `maxRetriesPerRequest: null` is REQUIRED by BullMQ Worker:
 * it disables the per-command retry limit, otherwise the Worker throws on brief
 * Redis blips.
 */
export const connection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
  ...(REDIS_PASSWORD ? { password: REDIS_PASSWORD } : {}),
});
