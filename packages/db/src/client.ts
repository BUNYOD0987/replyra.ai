import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

// max: 1 — serverless-friendly; bumped to a pool in Phase 2 when Elysia lands.
const sql = postgres(connectionString, { max: 1, prepare: false });

export const db = drizzle(sql, { schema });
export { schema };
