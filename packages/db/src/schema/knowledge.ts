import { index, pgTable, text, integer, timestamp, vector } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";

/* ── Knowledge (RAG) — §1.4 / §3 ──────────────────── */

export const knowledgeSources = pgTable(
  "knowledge_sources",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // file | url | text
    name: text("name").notNull(),
    status: text("status").default("pending").notNull(), // pending | processing | ready | error
    metaJson: text("meta_json"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("ks_workspace_idx").on(t.workspaceId)],
);

export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    sourceId: text("source_id")
      .notNull()
      .references(() => knowledgeSources.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: 1536 }),
    chunkIndex: integer("chunk_index").notNull(),
    tokenCount: integer("token_count"),
  },
  (t) => [
    index("kc_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
    index("kc_workspace_idx").on(t.workspaceId),
    index("kc_source_idx").on(t.sourceId),
    // Trigram index for the keyword ILIKE fallback in RAG retrieval
    // (requires the pg_trgm extension — created in migration 0005).
    index("kc_content_trgm_idx").using("gin", t.content.op("gin_trgm_ops")),
  ],
);

export type KnowledgeSource = typeof knowledgeSources.$inferSelect;
export type KnowledgeChunk = typeof knowledgeChunks.$inferSelect;
