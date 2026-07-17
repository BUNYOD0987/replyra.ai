ALTER TABLE "messages" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_dedupe_key_unique" UNIQUE("dedupe_key");