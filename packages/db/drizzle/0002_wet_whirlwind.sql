CREATE TABLE "telegram_outbound_sends" (
	"job_id" text PRIMARY KEY NOT NULL,
	"conversation_id" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "dedupe_key" text;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_dedupe_key_unique" UNIQUE("dedupe_key");--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_dedupe_key_unique" UNIQUE("dedupe_key");