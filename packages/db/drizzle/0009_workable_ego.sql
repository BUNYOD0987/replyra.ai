CREATE TABLE "instagram_outbound_sends" (
	"job_id" text PRIMARY KEY NOT NULL,
	"conversation_id" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_outbound_sends" (
	"job_id" text PRIMARY KEY NOT NULL,
	"conversation_id" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
