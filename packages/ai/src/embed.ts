import { embed, embedMany } from "ai";
import { EMBEDDING_MODEL } from "./models";

/** Embed many texts, batched ≤64 to respect provider limits. Order preserved. */
export async function embedTexts(values: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < values.length; i += 64) {
    const batch = values.slice(i, i + 64);
    const { embeddings } = await embedMany({
      model: EMBEDDING_MODEL,
      values: batch,
    });
    out.push(...embeddings);
  }
  return out;
}

/** Embed a single query string. */
export async function embedQuery(query: string): Promise<number[]> {
  const { embedding } = await embed({ model: EMBEDDING_MODEL, value: query });
  return embedding;
}
