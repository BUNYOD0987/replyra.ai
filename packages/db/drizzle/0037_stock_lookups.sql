CREATE TABLE "stock_lookups" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"provider" text NOT NULL,
	"query" text NOT NULL,
	"outcome" text NOT NULL,
	"error_code" text,
	"found_count" integer DEFAULT 0 NOT NULL,
	"top_name" text,
	"top_stock" double precision,
	"top_price" double precision,
	"top_currency" text,
	"availability" text,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"sandbox" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stock_lookups" ADD CONSTRAINT "stock_lookups_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_lookups_workspace_created_idx" ON "stock_lookups" USING btree ("workspace_id","created_at");