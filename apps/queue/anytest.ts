import { db, schema } from "@replyra/db"
import { sql } from "drizzle-orm"
const ids = ["00000000-0000-0000-0000-000000000000"]
const r = await db
  .select({ n: sql<number>`count(*)::int` })
  .from(schema.conversations)
  .where(sql`${schema.conversations.workspaceId} = any(${ids})`)
console.log("any-array ok:", JSON.stringify(r))
process.exit(0)
