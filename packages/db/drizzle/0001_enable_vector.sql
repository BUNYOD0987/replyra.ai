-- Enable pgvector extension (drizzle-kit cannot CREATE EXTENSION automatically).
-- Run manually against the target database before applying the knowledge_chunks migration:
--   psql "$DATABASE_URL" -f packages/db/drizzle/0001_enable_vector.sql
-- On Supabase: also enable via Dashboard → Database → Extensions → search "vector" → toggle on.
CREATE EXTENSION IF NOT EXISTS vector;
