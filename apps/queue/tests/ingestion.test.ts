import { expect, mock, test } from "bun:test"
import * as ai from "@replyra/ai"
import * as schema from "@replyra/db/schema"
import type { Job } from "bullmq"

const statusUpdates: Record<string, unknown>[] = []
const chunkInserts: unknown[] = []

mock.module("@replyra/db", () => ({
  db: {
    select: (_sel?: unknown) => ({
      from: (_t: unknown) => ({
        where: (_w: unknown) => ({
          limit: async (_n: number) => [
            { id: "src1", workspaceId: "w1", type: "text", metaJson: null, status: "pending" },
          ],
        }),
      }),
    }),
    update: (_t: unknown) => ({
      set: (v: Record<string, unknown>) => ({
        where: async (_w: unknown) => {
          statusUpdates.push(v)
        },
      }),
    }),
    delete: (_t: unknown) => ({ where: async (_w: unknown) => {} }),
    insert: (_t: unknown) => ({
      values: async (v: unknown) => {
        chunkInserts.push(v)
      },
    }),
  },
  schema,
}))

// mock.module is global across the test run, so listing only the stubs here
// would strip every other @replyra/ai export for other test files too (that is
// what used to hide generateAgentReply from the inbound worker). Spread the
// real module and override only what this test drives.
mock.module("@replyra/ai", () => ({
  ...ai,
  chunkText: (_t: string) => ["chunk-a", "chunk-b"],
  embedTexts: async (_values: string[]) => [[0.1, 0.2]], // 1 embedding for 2 chunks
}))

mock.module("../src/services/ingest", () => ({
  extractSourceText: async () => "some text",
}))

const { processIngestion } = await import("../src/workers/ingestion.worker")

test("throws embedding_count_mismatch when embeddings.length !== chunks.length", async () => {
  const job = {
    data: { sourceId: "src1", workspaceId: "w1" },
    updateProgress: async () => {},
  } as unknown as Job

  await expect(processIngestion(job)).rejects.toThrow(/embedding_count_mismatch/)
  // no partial chunk rows were written
  expect(chunkInserts).toEqual([])
  // the catch block marked the source as errored before rethrowing
  const last = statusUpdates.at(-1)
  expect(last?.status).toBe("error")
})
