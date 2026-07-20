import { db, schema } from "@replyra/db"
import type { Workflow, WorkflowRun, WorkflowRunStep } from "@replyra/db/schema"
import { and, asc, desc, eq } from "drizzle-orm"

export async function getWorkflow(workspaceId: string, agentId: string): Promise<Workflow | null> {
  const rows = await db
    .select()
    .from(schema.workflows)
    .where(
      and(eq(schema.workflows.workspaceId, workspaceId), eq(schema.workflows.agentId, agentId)),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function saveWorkflow(
  workspaceId: string,
  agentId: string,
  input: { nodesJson: string; edgesJson: string; name?: string; enabled?: boolean },
): Promise<Workflow> {
  const existing = await getWorkflow(workspaceId, agentId)
  if (existing) {
    const [updated] = await db
      .update(schema.workflows)
      .set({
        nodesJson: input.nodesJson,
        edgesJson: input.edgesJson,
        name: input.name,
        // Omitted → keep the stored switch (autosave must not flip it).
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        version: existing.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.workflows.id, existing.id))
      .returning()
    return updated
  }
  const [created] = await db
    .insert(schema.workflows)
    .values({
      workspaceId,
      agentId,
      name: input.name ?? "Main flow",
      nodesJson: input.nodesJson,
      edgesJson: input.edgesJson,
      enabled: input.enabled ?? false,
    })
    .returning()
  return created
}

/* ── Run log (observability) ──────────────────────────────────────
 * The runtime has been writing workflow_runs/workflow_run_steps since it
 * shipped, but nothing read them back — enabling a workflow meant flying
 * blind on live customer messages. These are the read paths for the UI. */

export async function listRuns(
  workspaceId: string,
  agentId: string,
  limit = 20,
): Promise<WorkflowRun[]> {
  const wf = await getWorkflow(workspaceId, agentId)
  if (!wf) return []
  return db
    .select()
    .from(schema.workflowRuns)
    .where(
      and(
        eq(schema.workflowRuns.workflowId, wf.id),
        eq(schema.workflowRuns.workspaceId, workspaceId),
      ),
    )
    .orderBy(desc(schema.workflowRuns.startedAt))
    .limit(Math.min(limit, 100))
}

export async function getRunWithSteps(
  workspaceId: string,
  runId: string,
): Promise<{ run: WorkflowRun; steps: WorkflowRunStep[] } | null> {
  const [run] = await db
    .select()
    .from(schema.workflowRuns)
    .where(and(eq(schema.workflowRuns.id, runId), eq(schema.workflowRuns.workspaceId, workspaceId)))
    .limit(1)
  if (!run) return null
  const steps = await db
    .select()
    .from(schema.workflowRunSteps)
    .where(eq(schema.workflowRunSteps.runId, runId))
    .orderBy(asc(schema.workflowRunSteps.seq))
  return { run, steps }
}
