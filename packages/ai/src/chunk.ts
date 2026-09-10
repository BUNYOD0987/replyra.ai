/**
 * Split text into overlapping chunks on sentence boundaries.
 * Defaults: ~500 tokens (~2000 chars), ~50 tokens (~200 chars) overlap.
 */
export function chunkText(
  text: string,
  opts: {
    maxChars?: number
    overlapChars?: number
    /**
     * Перенос строки — тоже граница. Для таблиц (прайс из Excel/CSV — строка
     * на товар) и абзацев Word: в строках прайса нет точек, весь лист шёл
     * одним «предложением» и резался каждые maxChars посреди товара — цена
     * уезжала в соседний кусок без названия. Для PDF не включать: там перенос
     * — просто конец строки на странице, посреди фразы.
     */
    lines?: boolean
  } = {},
): string[] {
  const maxChars = Math.max(1, opts.maxChars ?? 2000)
  // Clamp overlap strictly below maxChars so the hard-split loop below always
  // advances (its step is maxChars - overlapChars, which must be >= 1). A
  // negative slice index would otherwise wrap to the string end and silently
  // drop the middle of the text.
  const overlapChars = Math.min(Math.max(0, opts.overlapChars ?? 200), maxChars - 1)
  const clean = text.replace(/\s+/g, " ").trim()
  if (!clean) return []

  // Split into sentences (keep the delimiter).
  const toSentences = (t: string) => t.match(/[^.!?？。！]+[.!?？。！]*\s*/g) ?? [t]
  const sentences = opts.lines
    ? text
        .split(/\n+/)
        .map((l) => l.replace(/\s+/g, " ").trim())
        .filter(Boolean)
        .flatMap((line) => {
          const parts = toSentences(line)
          parts[parts.length - 1] = `${parts[parts.length - 1].trimEnd()} `
          return parts
        })
    : toSentences(clean)

  // Hard-split any single "sentence" longer than maxChars — PDF extraction
  // often yields long delimiter-free runs; one oversized value would blow the
  // embedding model's input limit.
  const pieces: string[] = []
  for (const s of sentences) {
    if (s.length <= maxChars) {
      pieces.push(s)
    } else {
      let rest = s
      while (rest.length > maxChars) {
        pieces.push(rest.slice(0, maxChars))
        rest = rest.slice(maxChars - overlapChars)
      }
      if (rest) pieces.push(rest)
    }
  }

  const chunks: string[] = []
  let current = ""
  for (const s of pieces) {
    if (current.length + s.length > maxChars && current) {
      chunks.push(current.trim())
      // Start next chunk with an overlap tail of the previous one — but only
      // when the previous chunk is longer than the overlap; otherwise the
      // "tail" would be the entire previous chunk, duplicating it wholesale.
      const tail = current.length > overlapChars ? current.slice(current.length - overlapChars) : ""
      current = tail + s
    } else {
      current += s
    }
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}
