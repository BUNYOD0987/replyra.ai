/**
 * Split text into overlapping chunks on sentence boundaries.
 * Defaults: ~500 tokens (~2000 chars), ~50 tokens (~200 chars) overlap.
 */
export function chunkText(
  text: string,
  opts: { maxChars?: number; overlapChars?: number } = {},
): string[] {
  const maxChars = Math.max(1, opts.maxChars ?? 2000);
  // Clamp overlap strictly below maxChars so the hard-split loop below always
  // advances (its step is maxChars - overlapChars, which must be >= 1). A
  // negative slice index would otherwise wrap to the string end and silently
  // drop the middle of the text.
  const overlapChars = Math.min(
    Math.max(0, opts.overlapChars ?? 200),
    maxChars - 1,
  );
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  // Split into sentences (keep the delimiter).
  const sentences = clean.match(/[^.!?？。！]+[.!?？。！]*\s*/g) ?? [clean];

  // Hard-split any single "sentence" longer than maxChars — PDF extraction
  // often yields long delimiter-free runs; one oversized value would blow the
  // embedding model's input limit.
  const pieces: string[] = [];
  for (const s of sentences) {
    if (s.length <= maxChars) {
      pieces.push(s);
    } else {
      let rest = s;
      while (rest.length > maxChars) {
        pieces.push(rest.slice(0, maxChars));
        rest = rest.slice(maxChars - overlapChars);
      }
      if (rest) pieces.push(rest);
    }
  }

  const chunks: string[] = [];
  let current = "";
  for (const s of pieces) {
    if (current.length + s.length > maxChars && current) {
      chunks.push(current.trim());
      // Start next chunk with an overlap tail of the previous one.
      current = current.slice(Math.max(0, current.length - overlapChars)) + s;
    } else {
      current += s;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}
