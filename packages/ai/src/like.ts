/**
 * Helpers for building safe ILIKE patterns from user input.
 * Pure functions — no DB or network dependencies (unit-testable in isolation).
 */

/**
 * Escape LIKE/ILIKE metacharacters (`%`, `_`, `\`) so user input matches
 * literally. Postgres treats backslash as the default escape character.
 */
export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

/**
 * Extract up to 5 lowercase keywords (>3 chars) from a free-text query.
 * Used by the keyword fallback in RAG retrieval.
 */
export function extractKeywords(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 5);
}
