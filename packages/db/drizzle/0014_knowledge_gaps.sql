CREATE TABLE "knowledge_gaps" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"query" text NOT NULL,
	"normalized" text NOT NULL,
	"asked_count" integer DEFAULT 1 NOT NULL,
	"resolved_at" timestamp with time zone,
	"last_asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "knowledge_gaps" ADD CONSTRAINT "knowledge_gaps_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "kg_workspace_idx" ON "knowledge_gaps" USING btree ("workspace_id","last_asked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "kg_workspace_normalized_unique" ON "knowledge_gaps" USING btree ("workspace_id","normalized");