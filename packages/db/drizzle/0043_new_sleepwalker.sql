CREATE TABLE "video_images" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"mime" text NOT NULL,
	"blob_base64" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "video_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"provider" text DEFAULT 'kie' NOT NULL,
	"model" text NOT NULL,
	"prompt" text NOT NULL,
	"duration_sec" integer DEFAULT 5 NOT NULL,
	"image_url" text NOT NULL,
	"task_id" text,
	"video_url" text,
	"error" text,
	"credits_cost" integer,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_tools" ALTER COLUMN "enabled" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "video_images" ADD CONSTRAINT "video_images_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_jobs" ADD CONSTRAINT "video_jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_images_workspace_idx" ON "video_images" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "video_jobs_workspace_idx" ON "video_jobs" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "video_jobs_task_idx" ON "video_jobs" USING btree ("task_id");