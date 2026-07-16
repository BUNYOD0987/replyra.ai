CREATE TABLE "checkout_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"plan_id" text NOT NULL,
	"provider" text NOT NULL,
	"amount" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_outbound_sends" (
	"job_id" text PRIMARY KEY NOT NULL,
	"conversation_id" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voice_agents" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"vapi_assistant_id" text,
	"stt_provider" text DEFAULT 'deepgram' NOT NULL,
	"tts_provider" text DEFAULT 'elevenlabs' NOT NULL,
	"voice_model" text,
	"enabled" boolean DEFAULT false NOT NULL,
	"vapi_phone_number_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voice_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text,
	"vapi_call_id" text,
	"direction" text DEFAULT 'web' NOT NULL,
	"caller_number" text,
	"status" text DEFAULT 'ringing' NOT NULL,
	"transcript" text,
	"recording_url" text,
	"duration_sec" integer,
	"summary" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "checkout_sessions" ADD CONSTRAINT "checkout_sessions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_agents" ADD CONSTRAINT "voice_agents_workspace_id_workspaces_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_agents" ADD CONSTRAINT "voice_agents_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checkout_sessions_lookup_idx" ON "checkout_sessions" USING btree ("workspace_id","plan_id","provider","status");--> statement-breakpoint
CREATE INDEX "voice_agents_workspace_idx" ON "voice_agents" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "voice_agents_agent_idx" ON "voice_agents" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "voice_calls_workspace_idx" ON "voice_calls" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "voice_calls_agent_idx" ON "voice_calls" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "voice_calls_vapi_idx" ON "voice_calls" USING btree ("vapi_call_id");
