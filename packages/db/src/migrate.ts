import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { drizzle } from "drizzle-orm/postgres-js"
import { migrate } from "drizzle-orm/postgres-js/migrator"
import postgres from "postgres"

/**
 * Migration entrypoint: `bun run db:migrate`.
 *
 * Exists because the generated migrations assume extensions that drizzle-kit
 * never creates: 0000 already declares `vector(1536)` columns and hnsw indexes,
 * so on a fresh database (Neon, a new local dev DB) plain `drizzle-kit migrate`
 * fails at the very first file. The extensions must exist before any migration
 * runs, and CREATE EXTENSION is idempotent, so they are applied here every time.
 */
const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  throw new Error("DATABASE_URL is not set")
}

// max: 1 — migrations must run serially on a single connection.
// onnotice: silence "extension already exists, skipping" on re-runs.
const sql = postgres(connectionString, { max: 1, prepare: false, onnotice: () => {} })

try {
  await sql`CREATE EXTENSION IF NOT EXISTS vector`
  await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`
  await migrate(drizzle(sql), {
    migrationsFolder: join(dirname(fileURLToPath(import.meta.url)), "../drizzle"),
  })
  console.log("✅ migrations applied (extensions: vector, pg_trgm)")
} finally {
  await sql.end()
}
