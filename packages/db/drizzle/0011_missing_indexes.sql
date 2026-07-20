-- Indexes that the schema declares but the database never had.
--
-- Two separate problems, one migration:
--
-- 1. The drizzle SNAPSHOT already claimed 13 indexes existed, so
--    `drizzle-kit generate` reported "no changes" forever while no SQL file
--    ever created them. Verified against the live database with pg_indexes:
--    13 of 14 declared indexes were absent. This is the same class of drift
--    that produced 0010 (usage_events.dedupe_key) — that fix addressed the one
--    instance, not the class.
--
-- 2. `conversations` and `messages` — the two fastest-growing tables, on the
--    path of literally every inbound message — had no index declared at all,
--    only their primary keys. The find-or-create on each message and the
--    "last N messages" history load were both sequential scans, and because
--    the tables are tenant-shared, one busy workspace slowed everyone else.
--
-- Every statement is IF NOT EXISTS so this is safe to re-run and safe on a
-- database that already got some of them by hand.

CREATE INDEX IF NOT EXISTS "conversations_ws_last_msg_idx" ON "conversations" USING btree ("workspace_id","last_message_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_lookup_idx" ON "conversations" USING btree ("workspace_id","agent_id","channel","external_chat_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "messages_conv_created_idx" ON "messages" USING btree ("conversation_id","created_at");--> statement-breakpoint

-- ── Declared in the schema since day one, never created ──────────────
CREATE INDEX IF NOT EXISTS "workspaces_owner_idx" ON "workspaces" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_members_user_idx" ON "workspace_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agents_workspace_idx" ON "agents" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_workspace_idx" ON "audit_logs" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ks_workspace_idx" ON "knowledge_sources" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "kc_source_idx" ON "knowledge_chunks" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "usage_events_workspace_created_idx" ON "usage_events" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscriptions_workspace_idx" ON "subscriptions" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_workspace_idx" ON "payments" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_provider_external_idx" ON "payments" USING btree ("provider","external_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workflows_workspace_agent_idx" ON "workflows" USING btree ("workspace_id","agent_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "telegram_bots_workspace_idx" ON "telegram_bots" USING btree ("workspace_id");--> statement-breakpoint

-- A UNIQUE that was declared but never enforced, so duplicate memberships were
-- possible. Collapse any that already exist before adding the constraint —
-- otherwise this migration fails on exactly the databases that need it most.
DELETE FROM "workspace_members" a
  USING "workspace_members" b
  WHERE a.ctid < b.ctid
    AND a."workspace_id" = b."workspace_id"
    AND a."user_id" = b."user_id";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_members_workspace_user_unique" ON "workspace_members" USING btree ("workspace_id","user_id");
