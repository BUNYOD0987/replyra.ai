-- Снапшот 0006+ уже считает, что колонка есть, но SQL её не создавал:
-- generate дал бы «no changes», а свежая база падала бы на каждом insert'е
-- usage_events с dedupe_key (биллинг AI-ответов). Найдено живым смоуком.
ALTER TABLE "usage_events" ADD COLUMN IF NOT EXISTS "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "usage_events" DROP CONSTRAINT IF EXISTS "usage_events_dedupe_key_unique";--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_dedupe_key_unique" UNIQUE("dedupe_key");
