CREATE TABLE "instagram_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text,
	"ig_user_id" text NOT NULL,
	"ig_username" text,
	"page_id" text NOT NULL,
	"access_token_encrypted" text NOT NULL,
	"verify_token" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text,
	"waba_phone_number_id" text NOT NULL,
	"display_phone_number" text,
	"waba_id" text,
	"access_token_encrypted" text NOT NULL,
	"verify_token" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bitrix24_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"agent_id" text,
	"portal_url" text NOT NULL,
	"webhook_url_encrypted" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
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
ALTER TABLE "messages" DROP CONSTRAINT "messages_dedupe_key_unique";--> statement-breakpoint
DROP INDEX "conversations_workspace_idx";--> statement-breakpoint
DROP INDEX "conversations_agent_channel_chat_idx";--> statement-breakpoint
DROP INDEX "messages_conversation_created_idx";--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "crm_lead_id" text;--> statement-breakpoint
ALTER TABLE "instagram_accounts" ADD CONSTRAINT "instagram_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_accounts" ADD CONSTRAINT "instagram_accounts_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_accounts" ADD CONSTRAINT "whatsapp_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_accounts" ADD CONSTRAINT "whatsapp_accounts_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bitrix24_connections" ADD CONSTRAINT "bitrix24_connections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bitrix24_connections" ADD CONSTRAINT "bitrix24_connections_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_agents" ADD CONSTRAINT "voice_agents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_agents" ADD CONSTRAINT "voice_agents_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "instagram_accounts_ws_ig_unique" ON "instagram_accounts" USING btree ("workspace_id","ig_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_accounts_ws_phone_unique" ON "whatsapp_accounts" USING btree ("workspace_id","waba_phone_number_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bitrix24_connections_ws_unique" ON "bitrix24_connections" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "voice_agents_workspace_idx" ON "voice_agents" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "voice_agents_agent_idx" ON "voice_agents" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "voice_calls_workspace_idx" ON "voice_calls" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "voice_calls_agent_idx" ON "voice_calls" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "voice_calls_vapi_idx" ON "voice_calls" USING btree ("vapi_call_id");--> statement-breakpoint
ALTER TABLE "messages" DROP COLUMN "dedupe_key";