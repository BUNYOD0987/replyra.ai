CREATE TABLE "telegram_business_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"bot_id" text NOT NULL,
	"workspace_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"owner_username" text,
	"owner_name" text,
	"can_reply" boolean DEFAULT false NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "telegram_business_connections" ADD CONSTRAINT "telegram_business_connections_bot_id_telegram_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."telegram_bots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_business_connections" ADD CONSTRAINT "telegram_business_connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "telegram_business_connections_bot_idx" ON "telegram_business_connections" USING btree ("bot_id");