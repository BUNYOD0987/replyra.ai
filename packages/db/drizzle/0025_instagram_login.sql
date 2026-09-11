ALTER TABLE "instagram_accounts" ALTER COLUMN "page_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "instagram_accounts" ADD COLUMN "token_expires_at" timestamp with time zone;