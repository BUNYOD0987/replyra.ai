import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

// Pool size: DB_POOL_MAX, default 10. The API and queue workers are
// long-lived processes and benefit from a real pool. Set DB_POOL_MAX=1
// explicitly for serverless deploys (one connection per short-lived
// instance, e.g. Vercel/Lambda) or when fronting the DB with pgbouncer
// in transaction mode.
const poolMax = Number(process.env.DB_POOL_MAX ?? "10");
if (!Number.isInteger(poolMax) || poolMax < 1) {
  throw new Error(
    `DB_POOL_MAX must be a positive integer, got "${process.env.DB_POOL_MAX}"`,
  );
}

const sql = postgres(connectionString, { max: poolMax, prepare: false });

export const db = drizzle(sql, { schema });
export { schema };
