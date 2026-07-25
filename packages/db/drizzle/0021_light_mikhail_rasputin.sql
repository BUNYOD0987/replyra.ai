DROP INDEX "conversations_external_unique";--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "carrier" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_external_unique" ON "conversations" USING btree ("workspace_id","agent_id","channel","external_chat_id","carrier") WHERE external_chat_id is not null;