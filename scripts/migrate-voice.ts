// One-off migration script: create voice tables on the production DB
// pointed to by DATABASE_URL. Run with: bun run scripts/migrate-voice.ts
import { db } from "../packages/db/src/index";
import { sql } from "drizzle-orm";

const DDL = sql.raw(`
CREATE TABLE IF NOT EXISTS "voice_calls" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "agent_id" text REFERENCES "agents"("id") ON DELETE SET NULL,
  "vapi_call_id" text,
  "direction" text NOT NULL DEFAULT 'web',
  "caller_number" text,
  "status" text NOT NULL DEFAULT 'ringing',
  "transcript" text,
  "recording_url" text,
  "duration_sec" integer,
  "summary" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "ended_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "voice_calls_workspace_idx" ON "voice_calls" ("workspace_id");
CREATE INDEX IF NOT EXISTS "voice_calls_agent_idx" ON "voice_calls" ("agent_id");
CREATE UNIQUE INDEX IF NOT EXISTS "voice_calls_vapi_idx" ON "voice_calls" ("vapi_call_id");

CREATE TABLE IF NOT EXISTS "voice_agents" (
  "id" text PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "agent_id" text NOT NULL REFERENCES "agents"("id") ON DELETE CASCADE,
  "vapi_assistant_id" text,
  "stt_provider" text NOT NULL DEFAULT 'deepgram',
  "tts_provider" text NOT NULL DEFAULT 'elevenlabs',
  "voice_model" text,
  "enabled" boolean NOT NULL DEFAULT false,
  "vapi_phone_number_id" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "voice_agents_workspace_idx" ON "voice_agents" ("workspace_id");
CREATE INDEX IF NOT EXISTS "voice_agents_agent_idx" ON "voice_agents" ("agent_id");
`);

async function main() {
  const target = process.env.DATABASE_URL;
  console.log("Migrating voice tables on:", target?.replace(/:[^:@]+@/, ":***@"));

  await db.execute(DDL);

  const r = await db.execute(
    sql.raw(`SELECT tablename FROM pg_tables WHERE tablename LIKE 'voice%' ORDER BY tablename`),
  );
  console.log(
    "✅ Voice tables present:",
    (r.rows as { tablename: string }[]).map((x) => x.tablename),
  );

  process.exit(0);
}

main().catch((e) => {
  console.error("❌ Migration failed:", e.message);
  process.exit(1);
});
