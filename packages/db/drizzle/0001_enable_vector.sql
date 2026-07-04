-- Enable pgvector extension (drizzle-kit cannot CREATE EXTENSION automatically).
-- Run manually against the target database before applying the schema migration:
--   psql "$DATABASE_URL" -f packages/db/drizzle/0001_enable_vector.sql
-- On Supabase: Dashboard → Database → Extensions → "vector" → enable.
CREATE EXTENSION IF NOT EXISTS vector;
