import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

// Connection pool. `max: 1` serialized every query (a 7-way Promise.all in
// /metrics/overview became 7 sequential round-trips → 5s+ dashboard load).
// A pool lets concurrent queries run in parallel over the remote Supabase link.
const sql = postgres(connectionString, {
  max: 10,
  prepare: false,
  idle_timeout: 20,
  connect_timeout: 10,
});

export const db = drizzle(sql, { schema });
export { schema };
