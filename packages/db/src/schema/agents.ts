import { index, pgTable, text, integer, timestamp } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";

/* ── Product: agents ──────────────────────────────── */

export const agents = pgTable(
  "agents",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    language: text("language").default("uz").notNull(),
    voice: text("voice"),
    tone: text("tone").default("friendly").notNull(),
    model: text("model"),
    systemPrompt: text("system_prompt"),
    temperature: integer("temperature").default(70).notNull(),
    status: text("status").default("draft").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("agents_workspace_idx").on(t.workspaceId)],
);

export type Agent = typeof agents.$inferSelect;
