import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core"
import { agents } from "./agents"
import { conversations } from "./chat"
import { workspaces } from "./workspaces"

/* ── Product: workflows ───────────────────────────── */

export const workflows = pgTable(
  "workflows",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    name: text("name").default("Main flow").notNull(),
    nodesJson: text("nodes_json").default("[]").notNull(),
    edgesJson: text("edges_json").default("[]").notNull(),
    version: integer("version").default(1).notNull(),
    /**
     * Runtime switch: only an enabled workflow intercepts inbound messages
     * (otherwise the channel workers keep the direct AI path). Defaults false
     * so the graphs every agent auto-saves in the builder don't silently
     * change production behaviour the moment the runtime ships.
     */
    enabled: boolean("enabled").default(false).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("workflows_workspace_agent_idx").on(t.workspaceId, t.agentId)],
)

/* ── Runtime: execution log ───────────────────────── */

/** One row per workflow execution (a triggering inbound message). A run that
 *  hits a delay node parks as `waiting`; the delayed continuation job resumes
 *  it. Kept append-only for observability — the runtime's resume state itself
 *  travels inside the BullMQ job payload, not here. */
export const workflowRuns = pgTable(
  "workflow_runs",
  {
    // Deterministic id (`wfrun:<jobId>`) — a retried job reuses its row
    // instead of logging a phantom second run.
    id: text("id").primaryKey(),
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    channel: text("channel").notNull(), // telegram | instagram | whatsapp
    status: text("status").default("running").notNull(), // running | waiting | completed | failed
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("workflow_runs_workspace_idx").on(t.workspaceId, t.startedAt)],
)

/** Per-node step log. Unique (runId, seq) + ON CONFLICT DO NOTHING makes step
 *  logging idempotent under BullMQ retries of the same job segment. */
export const workflowRunSteps = pgTable(
  "workflow_run_steps",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    runId: text("run_id")
      .notNull()
      .references(() => workflowRuns.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    nodeId: text("node_id").notNull(),
    nodeType: text("node_type").notNull(),
    status: text("status").default("ok").notNull(), // ok | error | skipped
    /** Human-readable outcome: branch taken, truncated output, error message. */
    detail: text("detail"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("workflow_run_steps_run_seq_idx").on(t.runId, t.seq)],
)

export type Workflow = typeof workflows.$inferSelect
export type WorkflowRun = typeof workflowRuns.$inferSelect
export type WorkflowRunStep = typeof workflowRunSteps.$inferSelect
