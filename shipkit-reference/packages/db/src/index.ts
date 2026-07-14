// Export database schema
export * from "../drizzle/schema";

// Export database connection utilities
export { getDb, drizzleDb, getPoolStats, closePool } from "./db";
export type { DrizzleDB } from "./db";

// Re-export drizzle-orm
export * from "drizzle-orm";
export * from "drizzle-orm/node-postgres";

// Re-export pg
export { Pool } from "pg";
