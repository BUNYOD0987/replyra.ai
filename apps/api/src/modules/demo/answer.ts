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

// Нарезчик (chunkText) схлопывает переносы в пробелы, поэтому делим по
// концам предложений и пунктам списка « - », а не только по строкам.
// «ул. Бунёдкор» — не конец предложения: частые сокращения пропускаем.
const SENTENCE_BREAK =
  /\n+|(?<=[.!?…])(?<!(?:^|\s)(?:ул|пр|д|г|т|им|см|тел|кв|стр)\.)\s+(?=[\p{Lu}«"“(\d])|\s+[-•]\s+/u

function sentences(content: string): string[] {
  return content
    .split(SENTENCE_BREAK)
    .map((s) => s.replace(/^[-•\s]+/, "").trim())
    .filter(Boolean)
}

/**
 * Предложение чанка, где больше всего корней вопроса (при ничьей — первое),
 * плюс идущие следом предложения на ту же тему, пока влезают в лимит:
 * «Доставка по Ташкенту: 25 000 сум…» тянет за собой «При заказе от 500 000…».
 * `score` — сколько корней вопроса нашлось в лучшем предложении.
 */
function bestPassage(
  content: string,
  query: string,
  max = SNIPPET_MAX,
): { text: string; score: number } {
  const q = stems(query)
  const parts = sentences(content)
  const scores = parts.map((p) => {
    let n = 0
    for (const s of stems(p)) if (q.has(s)) n++
    return n
  })
  let best = 0
  scores.forEach((s, i) => {
    if (s > (scores[best] ?? 0)) best = i
  })
  let out = parts[best] ?? ""
  for (let i = best + 1; i < parts.length && (scores[i] ?? 0) > 0; i++) {
    const next = `${out} ${parts[i]}`
    if (next.length > max) break
    out = next
  }
  return { text: out, score: scores[best] ?? 0 }
}

/**
 * По одному фрагменту на источник, в порядке релевантности чанков.
 *
 * Показываем только то, что правда относится к вопросу: фрагмент без единого
 * совпадения не берём, а второй источник — лишь если он совпадает не хуже
 * первого. Поиск возвращает до четырёх чанков, и без этого к ответу про
 * доставку прилипала строка с адресом магазина. Чанки без имени источника
 * пропускаются: фрагмент без подписи «откуда» хуже, чем ничего.
 */
export function buildSnippets(
  chunks: ReadonlyArray<{ sourceId: string; content: string }>,
  names: ReadonlyMap<string, string>,
  query: string,
  limit = 2,
): DemoSnippet[] {
  const out: DemoSnippet[] = []
  const seen = new Set<string>()
  let firstScore = 0
  for (const c of chunks) {
    const source = names.get(c.sourceId)
    if (!source || seen.has(c.sourceId)) continue
    seen.add(c.sourceId)
    const { text, score } = bestPassage(c.content, query)
    if (score === 0 || score < firstScore) continue
    if (out.length === 0) firstScore = score
    out.push({ source, text: clipText(text) })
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
