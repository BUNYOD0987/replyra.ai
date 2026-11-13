CREATE TABLE "onec_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"base_url" text NOT NULL,
	"login" text NOT NULL,
	"password_encrypted" text NOT NULL,
	"config_json" text NOT NULL,
	"price_types_json" text DEFAULT '[]' NOT NULL,
	"price_type_key" text,
	"status" text DEFAULT 'active' NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "onec_connections" ADD CONSTRAINT "onec_connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "onec_connections_workspace_unique" ON "onec_connections" USING btree ("workspace_id");