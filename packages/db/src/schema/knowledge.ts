import { index, integer, pgTable, text, timestamp, uniqueIndex, vector } from "drizzle-orm/pg-core"
import { workspaces } from "./workspaces"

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
    /**
     * An uploaded file's bytes, base64, until the worker has read them.
     *
     * Uploads used to be written to `process.cwd()/.data/knowledge/` by the
     * API and read back by the worker — two different containers in
     * production, so every single file upload failed with ENOENT while text
     * and URL sources worked. Nothing in the UI or the logs explained why.
     *
     * The blob lives here only between upload and ingestion; the worker clears
     * it once the text is extracted, so this column does not accumulate.
     */
    blobBase64: text("blob_base64"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("ks_workspace_idx").on(t.workspaceId)],
)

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
)

export type KnowledgeSource = typeof knowledgeSources.$inferSelect
export type KnowledgeChunk = typeof knowledgeChunks.$inferSelect

/* ── Knowledge gaps: what the agent was asked and could not answer ── */

/**
 * Every question the knowledge base had no answer for.
 *
 * This is the report the owner actually needs and no scripted bot can produce:
 * not "the bot replied 400 times" but "eleven people asked about delivery to
 * Samarkand and got nothing." It turns a silent failure into a concrete
 * to-do — add that page to the knowledge base — and it is the difference
 * between a knowledge base that rots and one that improves every week.
 *
 * Rows are aggregated by a normalised form of the question so the same thing
 * asked five ways counts as one line with a count, instead of five lines the
 * owner has to read separately.
 */
export const knowledgeGaps = pgTable(
  "knowledge_gaps",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** The question as the agent searched for it — shown to the owner. */
    query: text("query").notNull(),
    /** Lowercased, punctuation-stripped key used to merge repeats. */
    normalized: text("normalized").notNull(),
    askedCount: integer("asked_count").default(1).notNull(),
    /** Set when the owner marks it handled, so the list stays actionable. */
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    lastAskedAt: timestamp("last_asked_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("kg_workspace_idx").on(t.workspaceId, t.lastAskedAt),
    uniqueIndex("kg_workspace_normalized_unique").on(t.workspaceId, t.normalized),
  ],
)

export type KnowledgeGap = typeof knowledgeGaps.$inferSelect
