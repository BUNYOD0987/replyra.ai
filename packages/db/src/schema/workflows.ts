import { index, pgTable, text, integer, timestamp } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";
import { agents } from "./agents";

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
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("workflows_workspace_agent_idx").on(t.workspaceId, t.agentId)],
);

export type Workflow = typeof workflows.$inferSelect;
