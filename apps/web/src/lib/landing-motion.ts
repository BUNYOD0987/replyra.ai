import type { CSSProperties } from "react"

/**
 * Раскладка анимаций главной, которые проигрывает чистый CSS: сервер заранее
 * делит текст на слова и считает, когда что появляется, браузер только
 * проигрывает по готовым задержкам. Без JS и при «уменьшить движение»
 * остаётся финальный текст — его видят и поисковик, и читалка экрана.
 */

/** Шаг между словами и длительность проявления слова (keyframes lc-word), мс. */
export const WORD_STEP_MS = 42
export const WORD_FADE_MS = 380

/**
 * «Ваш магазин закрыт. Ваш агент — нет.» → ["Ваш магазин закрыт.", "Ваш агент — нет."].
 * Заголовок в словаре один (его же рисует OG-картинка), поэтому делим здесь.
 */
export function splitLead(title: string): [lead: string, punch: string] {
  const m = /[.!?…](\s+)/u.exec(title)
  if (!m) return ["", title]
  const end = m.index + 1
  return [title.slice(0, end), title.slice(end + (m[1]?.length ?? 0))]
}

export type Word = { text: string; at: number }

/** Слова с моментом появления; пробел остаётся за словом, чтобы текст копировался целым. */
export function streamWords(text: string, startMs: number, stepMs = WORD_STEP_MS): Word[] {
  const words = text.split(/\s+/).filter(Boolean)
  return words.map((w, i) => ({
    text: i < words.length - 1 ? `${w} ` : w,
    at: startMs + i * stepMs,
  }))
}

export type TurnTiming = {
  /** Появление пузыря. */
  at: number
  /** До какого момента видны «печатает» и «ищу в …» (у клиента = at). */
  thinkUntil: number
  /** Слова ответа агента; реплика клиента появляется целиком. */
  words: Word[]
  /** Когда проявилось последнее слово. */
  doneAt: number
}

export const HERO_PACE = { start: 250, afterCustomer: 600, think: 900, afterAgent: 650 }

export function heroTimeline(
  turns: ReadonlyArray<{ from: "customer" | "agent"; text: string }>,
  pace = HERO_PACE,
): TurnTiming[] {
  let t = pace.start
  return turns.map((turn) => {
    const at = t
    if (turn.from === "customer") {
      t = at + pace.afterCustomer
      return { at, thinkUntil: at, words: [], doneAt: at }
    }
    const thinkUntil = at + pace.think
    const words = streamWords(turn.text, thinkUntil)
    const doneAt = (words.at(-1)?.at ?? thinkUntil) + WORD_FADE_MS
    t = doneAt + pace.afterAgent
    return { at, thinkUntil, words, doneAt }
  })
}

/** `{ at: 250 }` → `{ "--at": "250ms" }` — задержки для CSS-анимаций. */
export function motionVars(v: Record<string, number>): CSSProperties {
  return Object.fromEntries(
    Object.entries(v).map(([k, n]) => [`--${k}`, `${n}ms`]),
  ) as CSSProperties
}

/** Цикл точек «печатает» (keyframes lc-dot) — самый короткий из анимаций фазы «думает», мс. */
export const THINK_LOOP_MS = 900

/**
 * Фаза «думает» с `at` до `until`: задержки плюс число циклов (--loops) для
 * точек и блика «ищу в …» — столько, чтобы они шли, пока фаза на экране, и
 * останавливались вместе с ней, а не крутились невидимыми весь простой.
 */
export function thinkVars(at: number, until: number): CSSProperties {
  const loops = Math.max(1, Math.ceil((until - at) / THINK_LOOP_MS))
  return { ...motionVars({ at, until }), "--loops": String(loops) } as CSSProperties
}
