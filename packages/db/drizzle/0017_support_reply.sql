ALTER TABLE "support_messages" ADD COLUMN "reply" text;--> statement-breakpoint
ALTER TABLE "support_messages" ADD COLUMN "replied_at" timestamp with time zone;