CREATE TABLE "miniapp_link_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "miniapp_links" (
	"telegram_user_id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "miniapp_link_codes" ADD CONSTRAINT "miniapp_link_codes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "miniapp_links" ADD CONSTRAINT "miniapp_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "miniapp_link_codes_workspace_idx" ON "miniapp_link_codes" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "miniapp_links_workspace_idx" ON "miniapp_links" USING btree ("workspace_id");