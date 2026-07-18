import { db, schema } from "@replyra/db"
import { and, eq } from "drizzle-orm"

/**
 * The enabled workflow for an agent, if any. Inbound channel workers call this
 * to decide the path: enabled workflow → hand the message to the workflow
 * engine; none → direct AI reply (the default that predates workflows).
 */
export async function getEnabledWorkflow(workspaceId: string, agentId: string) {
  const [row] = await db
    .select({ id: schema.workflows.id })
    .from(schema.workflows)
    .where(
      and(
        eq(schema.workflows.workspaceId, workspaceId),
        eq(schema.workflows.agentId, agentId),
        eq(schema.workflows.enabled, true),
      ),
    )
    .limit(1)
  return row ?? null
}
