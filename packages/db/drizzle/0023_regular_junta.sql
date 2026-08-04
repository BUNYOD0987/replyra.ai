ALTER TABLE "conversations" ADD COLUMN "contact_username" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "lead_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "telegram_bots" ADD COLUMN "notify_chat_id" text;