CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
DROP INDEX "voice_calls_vapi_idx";--> statement-breakpoint
CREATE INDEX "kc_content_trgm_idx" ON "knowledge_chunks" USING gin ("content" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "voice_calls_vapi_idx" ON "voice_calls" USING btree ("vapi_call_id");