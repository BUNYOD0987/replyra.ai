DROP TABLE IF EXISTS "video_jobs";
DROP TABLE IF EXISTS "video_images";
CREATE TABLE "studio_images" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"mime" text NOT NULL,
	"blob_base64" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"kind" text DEFAULT 'video' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"provider" text DEFAULT 'kie' NOT NULL,
	"model" text NOT NULL,
	"prompt" text NOT NULL,
	"negative_prompt" text,
	"aspect_ratio" text,
	"duration_sec" integer,
	"image_url" text,
	"task_id" text,
	"result_url" text,
	"error" text,
	"credits_cost" integer,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_tools" ALTER COLUMN "enabled" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "studio_images" ADD CONSTRAINT "studio_images_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_jobs" ADD CONSTRAINT "studio_jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "studio_images_workspace_idx" ON "studio_images" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "studio_jobs_workspace_idx" ON "studio_jobs" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "studio_jobs_task_idx" ON "studio_jobs" USING btree ("task_id");