/**
 * Чистая логика ответа демо: кэш и фрагменты источников. Вынесено из
 * маршрута, чтобы проверяться без базы и ИИ.
 */

export type DemoSnippet = { source: string; text: string }
export type DemoAnswer = { text: string; sources: string[]; snippets: DemoSnippet[] }

const SNIPPET_MAX = 220

/** Обрезка по границе слова с многоточием; пробелы и переносы схлопываются. */
export function clipText(s: string, max = SNIPPET_MAX): string {
  const flat = s.replace(/\s+/g, " ").trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max)
  const space = cut.lastIndexOf(" ")
  const head = space > max * 0.6 ? cut.slice(0, space) : cut
  return `${head.replace(/[\s,;:.—–-]+$/u, "")}…`
}

// Корни слов: первые 5 букв слов от 4 букв — грубый, но рабочий стемминг
// для русского и узбекского («доставка/доставки» → «доста»).
function stems(s: string): Set<string> {
  const words = s.toLowerCase().match(/\p{L}{4,}/gu) ?? []
  return new Set(words.map((w) => w.slice(0, 5)))
}

/** Строка чанка, где больше всего корней вопроса; при ничьей — первая. */
function bestLine(content: string, query: string): string {
  const q = stems(query)
  let best = ""
  let bestScore = -1
  for (const line of content.split(/\n+/)) {
    const text = line.replace(/^[-•\s]+/, "").trim()
    if (!text) continue
    let score = 0
    for (const s of stems(text)) if (q.has(s)) score++
    if (score > bestScore) {
      best = text
      bestScore = score
    }
  }
  return best
}

/**
 * По одному фрагменту на источник, в порядке релевантности чанков. Чанки без
 * имени источника пропускаются: фрагмент без подписи «откуда» хуже, чем ничего.
 */
export function buildSnippets(
  chunks: ReadonlyArray<{ sourceId: string; content: string }>,
  names: ReadonlyMap<string, string>,
  query: string,
  limit = 2,
): DemoSnippet[] {
  const out: DemoSnippet[] = []
  const seen = new Set<string>()
  for (const c of chunks) {
    const source = names.get(c.sourceId)
    if (!source || seen.has(c.sourceId)) continue
    seen.add(c.sourceId)
    out.push({ source, text: clipText(bestLine(c.content, query)) })
    if (out.length >= limit) break
  }
  return out
}

export function createAnswerCache(ttlMs: number, now: () => number = Date.now) {
  const map = new Map<string, { value: DemoAnswer; at: number }>()
  return {
    get(key: string): DemoAnswer | null {
      const hit = map.get(key)
      if (!hit) return null
      if (now() - hit.at >= ttlMs) {
        map.delete(key)
        return null
      }
      return hit.value
    },
    set(key: string, value: DemoAnswer) {
      map.set(key, { value, at: now() })
    },
  }
}
