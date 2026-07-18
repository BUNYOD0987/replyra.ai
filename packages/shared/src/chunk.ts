/**
 * Split a message to fit a channel's per-message character limit.
 *
 * Every messaging provider rejects an over-long message outright (Telegram
 * 4096, Meta ~1000), and an LLM reply routinely exceeds that. Without
 * splitting, the send throws, the job burns its retries, and the customer gets
 * nothing — so this runs on the outbound path for every channel.
 *
 * Splits at the latest paragraph break, then line break, then space before the
 * limit, so chunks land on natural boundaries instead of mid-word. A run of
 * non-whitespace longer than the limit (a URL, a long token) has no boundary to
 * use and is hard-cut.
 */
export function chunkText(text: string, limit: number): string[] {
  if (limit <= 0) throw new Error("chunkText: limit must be positive")
  // Empty (or already-short) input: return it as one chunk — but never emit an
  // empty chunk, which providers reject (Telegram 400 "message text is empty",
  // and a deterministic empty send burns every retry). Same invariant the
  // multi-chunk path enforces via the filter below.
  if (text.length <= limit) return text.length > 0 ? [text] : []

  const chunks: string[] = []
  let rest = text

  while (rest.length > limit) {
    const window = rest.slice(0, limit)
    // Prefer the most readable boundary available inside the window.
    let cut = -1
    for (const sep of ["\n\n", "\n", " "]) {
      cut = window.lastIndexOf(sep)
      if (cut > 0) {
        // Drop the separator itself — it becomes the join between chunks.
        chunks.push(rest.slice(0, cut).trimEnd())
        rest = rest.slice(cut + sep.length)
        break
      }
    }
    if (cut <= 0) {
      // No whitespace to break on: hard-cut at the limit. trimStart drops a
      // separator sitting exactly on the boundary (which the window couldn't
      // see), so the next chunk doesn't open with stray whitespace.
      chunks.push(window)
      rest = rest.slice(limit).trimStart()
    }
  }

  if (rest.length > 0) chunks.push(rest)
  // An input of only whitespace can trim down to nothing; never emit empties,
  // since providers reject an empty message body.
  return chunks.filter((c) => c.length > 0)
}

/** Telegram Bot API sendMessage hard limit. */
export const TELEGRAM_TEXT_LIMIT = 4096

/** Meta Send API (Instagram DM / WhatsApp) practical text limit. */
export const META_TEXT_LIMIT = 1000
