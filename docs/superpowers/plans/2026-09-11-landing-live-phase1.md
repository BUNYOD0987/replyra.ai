# Главная «Живой Мессенджер», фаза 1 — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** первый экран и демо главной показывают агента в действии: чат печатает и раскрывает источник, за ним dither-ночь, демо открывается с ответом и схемой пути вопроса, у CTA slide-arrow, над чатом/демо контекстный курсор.

**Architecture:** анимации — чистый CSS по задержкам, которые сервер считает заранее (`lib/landing-motion.ts`); клиентские листья только перезапускают анимацию (`LiveChat`), рисуют canvas-dither (`DitherNight`), ведут курсор (`CursorLabel`) и демо (`DemoPicker`). API демо отдаёт ответ из кэша до лимита на IP и добавляет `snippets`.

**Tech Stack:** Next.js 16 (RSC), Tailwind v4, next-intl, Elysia/Bun, bun:test.

**Spec:** `docs/superpowers/specs/2026-09-11-landing-live-messenger-design.md`

## Global Constraints

- Прирост веса главной ≤ 60 КБ; framer-motion на лендинг не импортировать.
- Анимируются только `opacity`, `transform`/`translate`/`scale`, `filter` у слов; место под текст зарезервировано — без сдвига вёрстки.
- `prefers-reduced-motion: reduce` → статичное финальное состояние; курсор и перерисовка dither выключены.
- Обе темы (`.dark` на `<html>`), цвета только из токенов `--brand`, `--online`, `--foreground`, `--muted-foreground`, `--border`, `--card`.
- Новые CSS-классы — в `@layer components` (правило вне слоя перебивает утилиты, STATUS.md).
- Реплики и фрагменты — дословно из `scripts/seed-demo.ts`; тексты интерфейса — ru/uz/en (узб. ʻ = U+02BB, ʼ = U+02BC).
- Не трогать процессы чужих проектов (на :3000 — «mini web 4»).

---

### Task 1: API демо — кэш до лимита и фрагменты источников

**Files:**
- Create: `apps/api/src/modules/demo/answer.ts`
- Modify: `apps/api/src/modules/demo/index.ts` (кэш, порядок проверок, ответ)
- Test: `apps/api/tests/demo-answer.test.ts`

**Interfaces:**
- Produces: `DemoSnippet = { source: string; text: string }`, `DemoAnswer = { text: string; sources: string[]; snippets: DemoSnippet[] }`, `clipText(s, max?)`, `buildSnippets(chunks, names, query, limit?)`, `createAnswerCache(ttlMs, now?)`. Ответ `POST /demo/ask` = `DemoAnswer`.

- [ ] **Step 1: тест**

```ts
import { describe, expect, test } from "bun:test"
import { buildSnippets, clipText, createAnswerCache } from "../src/modules/demo/answer"

const PRICE = `NARXLAR (2026-yil iyul):
- Yozgi ko'ylak (paxta) — 180 000 so'mdan boshlab.

Доставка по Ташкенту: 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — доставка бесплатная.
Доставка в регионы Узбекистана: через BTS, 3–5 дней, от 35 000 сум.`
const FAQ = "Ish vaqti: dushanba–shanba 9:00 dan 18:00 gacha. Yakshanba — dam olish kuni, ishlamaymiz."
const names = new Map([
  ["p", "Narxlar — Barakat.pdf"],
  ["f", "FAQ — Barakat.md"],
])

describe("buildSnippets", () => {
  test("берёт строку чанка, ближе всего к вопросу", () => {
    const s = buildSnippets([{ sourceId: "p", content: PRICE }], names, "Сколько стоит доставка по Ташкенту и как быстро привезёте?")
    expect(s).toEqual([
      {
        source: "Narxlar — Barakat.pdf",
        text: "Доставка по Ташкенту: 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — доставка бесплатная.",
      },
    ])
  })
  test("один фрагмент на источник, неизвестные источники пропускаются, не больше limit", () => {
    const s = buildSnippets(
      [
        { sourceId: "f", content: FAQ },
        { sourceId: "f", content: PRICE },
        { sourceId: "x", content: PRICE },
        { sourceId: "p", content: PRICE },
      ],
      names,
      "Yakshanba kuni ishlaysizmi?",
      2,
    )
    expect(s.map((x) => x.source)).toEqual(["FAQ — Barakat.md", "Narxlar — Barakat.pdf"])
    expect(s[0]?.text).toBe(FAQ)
  })
})

describe("clipText", () => {
  test("режет по слову и ставит многоточие", () => {
    expect(clipText("один два три четыре пять", 13)).toBe("один два три…")
  })
  test("короткий текст не трогает, пробелы схлопывает", () => {
    expect(clipText("  а\n\nб  ")).toBe("а б")
  })
})

describe("createAnswerCache", () => {
  test("отдаёт в пределах TTL и забывает после", () => {
    let now = 1000
    const cache = createAnswerCache(500, () => now)
    const a = { text: "ok", sources: [], snippets: [] }
    cache.set("q", a)
    now = 1499
    expect(cache.get("q")).toEqual(a)
    now = 1500
    expect(cache.get("q")).toBeNull()
  })
})
```

- [ ] **Step 2:** `cd apps/api && bun test tests/demo-answer.test.ts` → FAIL (модуля нет).

- [ ] **Step 3: реализация `answer.ts`**

```ts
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

// Корни слов вопроса: первые 5 букв слов от 4 букв — грубый, но рабочий
// стемминг для русского и узбекского («доставка/доставки» → «доста»).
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
```

- [ ] **Step 4: маршрут.** В `index.ts`: импорт `buildSnippets, createAnswerCache` из `./answer`; `const cache = createAnswerCache(CACHE_TTL_MS)` вместо `Map`; в шапке комментария строка «cache hits bypass the per-IP budget — the landing auto-asks the first question». В `/ask` проверку кэша поставить ДО `limiter.allowKey`:

```ts
      // Ответ из кэша не тратит ни ИИ, ни лимит посетителя: демо само
      // спрашивает первый вопрос при загрузке главной, и без этого каждое
      // открытие страницы съедало бы одну из 10 попыток в сутки.
      const hit = cache.get(body.q)
      if (hit) return hit

      if (!limiter.allowKey(clientIp(request))) {
```

после генерации:

```ts
      const names = new Map(sourceRows.map((s) => [s.id, s.name]))
      const sources = sourceIds.flatMap((id) => names.get(id) ?? [])
      const snippets = buildSnippets(chunks, names, question.text)
      const text = await generateGroundedAnswer({ … как было … })
      const answer = { text, sources, snippets }
      cache.set(body.q, answer)
      return answer
```

- [ ] **Step 5:** `cd apps/api && bun test tests/demo-answer.test.ts tests/demo-prompt.test.ts` → PASS; `bunx turbo check-types --filter=@replyra/api` → 0 ошибок.
- [ ] **Step 6: commit** `feat(demo): ответ из кэша не тратит лимит посетителя, фрагменты источников в ответе`

---

### Task 2: раскладка анимаций (`landing-motion`)

**Files:**
- Create: `apps/web/src/lib/landing-motion.ts`
- Test: `apps/web/src/lib/landing-motion.test.ts`

**Interfaces:**
- Produces: `WORD_STEP_MS`, `WORD_FADE_MS`, `splitLead(title): [lead, punch]`, `streamWords(text, startMs, stepMs?): Word[]`, `Word = { text; at }`, `heroTimeline(turns, pace?): TurnTiming[]`, `TurnTiming = { at; thinkUntil; words; doneAt }`, `motionVars(v: Record<string, number>): CSSProperties` (`{ "--at": "250ms" }`).

- [ ] **Step 1: тест**

```ts
import { describe, expect, test } from "bun:test"
import { WORD_FADE_MS, WORD_STEP_MS, heroTimeline, motionVars, splitLead, streamWords } from "./landing-motion"

describe("splitLead", () => {
  test("делит по первому концу предложения", () => {
    expect(splitLead("Ваш магазин закрыт. Ваш агент — нет.")).toEqual(["Ваш магазин закрыт.", "Ваш агент — нет."])
    expect(splitLead("Doʻkoningiz yopiq. Agentingiz — yoʻq.")).toEqual(["Doʻkoningiz yopiq.", "Agentingiz — yoʻq."])
  })
  test("одно предложение — всё в ударную часть", () => {
    expect(splitLead("Один агент")).toEqual(["", "Один агент"])
  })
})

test("streamWords: шаг и пробел за словом", () => {
  expect(streamWords("25 000 сум", 100, 10)).toEqual([
    { text: "25 ", at: 100 },
    { text: "000 ", at: 110 },
    { text: "сум", at: 120 },
  ])
})

test("heroTimeline: реплики идут друг за другом", () => {
  const pace = { start: 100, afterCustomer: 500, think: 800, afterAgent: 600 }
  const [q, a, q2] = heroTimeline(
    [
      { from: "customer", text: "Salom!" },
      { from: "agent", text: "Ha, ishlaymiz" },
      { from: "customer", text: "Спасибо" },
    ],
    pace,
  )
  expect(q).toEqual({ at: 100, thinkUntil: 100, words: [], doneAt: 100 })
  expect(a?.at).toBe(600)
  expect(a?.thinkUntil).toBe(1400)
  expect(a?.words.map((w) => w.at)).toEqual([1400, 1400 + WORD_STEP_MS])
  expect(a?.doneAt).toBe(1400 + WORD_STEP_MS + WORD_FADE_MS)
  expect(q2?.at).toBe((a?.doneAt ?? 0) + 600)
})

test("motionVars", () => {
  expect(motionVars({ at: 250, until: 900 })).toEqual({ "--at": "250ms", "--until": "900ms" })
})
```

- [ ] **Step 2:** `cd apps/web && bun test src/lib/landing-motion.test.ts` → FAIL.
- [ ] **Step 3: реализация**

```ts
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
  return words.map((w, i) => ({ text: i < words.length - 1 ? `${w} ` : w, at: startMs + i * stepMs }))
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
  return Object.fromEntries(Object.entries(v).map(([k, n]) => [`--${k}`, `${n}ms`])) as CSSProperties
}
```

- [ ] **Step 4:** тест → PASS. **Step 5: commit** `feat(web): раскладка CSS-анимаций главной`

---

### Task 3: CSS живого чата, dither-холст, стрелка, пропсы ChatBubble

**Files:**
- Modify: `apps/web/src/app/globals.css` (в конец)
- Modify: `apps/web/src/components/chat/ChatBubble.tsx` (пропсы `style`, `bubbleClassName`)
- Create: `apps/web/src/components/ui/slide-arrow.tsx`
- Create: `apps/web/src/components/landing/messenger/DitherNight.tsx`

**Interfaces:**
- Produces: CSS-классы `.live-chat[data-play]` + `.lc-rise` (`--at`), `.lc-word` (`--at`), `.lc-think` (`--at`, `--until`), `.lc-after` (`--until`), `.lc-dot`, `.shimmer-text`; `<SlideArrow />` (родитель — `group/cta`); `<DitherNight className />`; `ChatBubble` принимает `style?: CSSProperties`, `bubbleClassName?: string`.

- [ ] **Step 1: CSS**

```css
/* ── Главная: живой чат (фаза 1, 2026-09-11) ──
   Задержки считает сервер (lib/landing-motion.ts) и кладёт в --at/--until.
   Без [data-play] и при «уменьшить движение» — финальный текст. */
@keyframes lc-rise { from { opacity: 0; translate: 0 8px; } to { opacity: 1; translate: 0 0; } }
@keyframes lc-word { from { opacity: 0; filter: blur(4px); } to { opacity: 1; filter: blur(0); } }
@keyframes lc-show { from { opacity: 0; } to { opacity: 1; } }
@keyframes lc-hide { to { opacity: 0; } }
@keyframes lc-dot { 0%, 80%, 100% { opacity: 0.3; translate: 0 0; } 40% { opacity: 1; translate: 0 -2px; } }
@keyframes shimmer-text { from { background-position: 150% 0; } to { background-position: -50% 0; } }

@layer components {
  .lc-think { opacity: 0; }
  .shimmer-text {
    background: linear-gradient(90deg, var(--muted-foreground) 35%, var(--foreground) 50%, var(--muted-foreground) 65%) 0 0 / 200% 100%;
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  @media (prefers-reduced-motion: no-preference) {
    .live-chat[data-play] .lc-rise { animation: lc-rise 420ms cubic-bezier(0.23, 1, 0.32, 1) var(--at, 0ms) both; }
    .live-chat[data-play] .lc-word { animation: lc-word 380ms cubic-bezier(0.22, 0.61, 0.25, 1) var(--at, 0ms) both; }
    .live-chat[data-play] .lc-think {
      animation: lc-show 200ms ease-out var(--at, 0ms) both, lc-hide 200ms ease-in var(--until, 0ms) forwards;
    }
    .live-chat[data-play] .lc-after { animation: lc-show 260ms ease-out var(--until, 0ms) both; }
    .lc-dot { animation: lc-dot 900ms ease-in-out infinite; }
    .shimmer-text { animation: shimmer-text 1.4s linear infinite; }
  }
}
```

- [ ] **Step 2: ChatBubble** — добавить в пропсы `style?: React.CSSProperties` (на внешний `div`) и `bubbleClassName?: string` (в `cn(...)` у `<p>`). Остальное не менять.

- [ ] **Step 3: SlideArrow**

```tsx
import { cn } from "@/lib/utils"
import { ArrowRight } from "lucide-react"

/**
 * Стрелка уезжает вправо, новая въезжает слева — slide-arrow из Amicro (MIT),
 * переписанный на CSS: тянуть на лендинг Motion ради стрелки дороже 20 строк.
 * Родитель ставит `group/cta`.
 */
export function SlideArrow({ className }: { className?: string }) {
  const arrow =
    "size-[18px] transition-transform duration-[380ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none"
  return (
    <span aria-hidden className={cn("relative inline-flex size-[18px] shrink-0 overflow-hidden", className)}>
      <ArrowRight className={cn(arrow, "group-hover/cta:translate-x-[140%] group-focus-visible/cta:translate-x-[140%]")} />
      <ArrowRight
        className={cn(arrow, "absolute inset-0 -translate-x-[140%] group-hover/cta:translate-x-0 group-focus-visible/cta:translate-x-0")}
      />
    </span>
  )
}
```

- [ ] **Step 4: DitherNight** — клиентский canvas: сетка клеток 6–7 px, поле яркости = max(«луна» справа сверху, «горизонт» слева снизу) + подсветка у курсора; яркая клетка — крупнее и плотнее, края прореживает матрица Байера 4×4; цвета из `--brand`/`--online` (перечитываются при смене темы — MutationObserver на `class` у `<html>`); размер — ResizeObserver на родителе, DPR ≤ 2. Перерисовка по `pointermove` родителя через rAF только при `(pointer: fine) and (prefers-reduced-motion: no-preference)`. Полный код — в файле (≈90 строк), без внешних зависимостей.

- [ ] **Step 5:** `bunx turbo check-types --filter=web`, `bun run lint` → чисто. **Commit** `feat(web): CSS живого чата, dither-ночь, slide-arrow`

---

### Task 4: первый экран

**Files:**
- Create: `apps/web/src/components/landing/messenger/LiveChat.tsx` (клиент, перезапуск)
- Create: `apps/web/src/components/landing/messenger/SourceFragment.tsx` (без хуков, общий для героя и демо)
- Create: `apps/web/src/components/landing/messenger/LiveHeroChat.tsx` (сервер)
- Modify: `apps/web/src/components/landing/messenger/MessengerLanding.tsx` (hero)
- Modify: `apps/web/messages/{ru,uz,en}.json` (`home.chat.searching`, `home.chat.fragment`, `home.cursor.ask`)

**Interfaces:**
- Consumes: `heroTimeline`, `motionVars`, `splitLead` (Task 2); CSS-классы, `SlideArrow`, `DitherNight`, пропсы ChatBubble (Task 3).
- Produces: `<SourceFragment source text label className? style? />`; `<LiveChat className>` (ставит `data-play`, снимает при уходе из вида).

- [ ] **Step 1: словари** (ru / uz / en):
  - `home.chat.searching`: «Ищу в {source}» / «{source} ichidan qidiryapman» / «Searching {source}»
  - `home.chat.fragment`: «ответ взят отсюда» / «javob shu yerdan olingan» / «answer comes from here»
  - `home.cursor.ask`: «Спросить агента» / «Agentdan soʻrash» / «Ask the agent»
- [ ] **Step 2: LiveChat**

```tsx
"use client"

import { cn } from "@/lib/utils"
import { useEffect, useRef } from "react"

/**
 * Обёртка живого чата. Анимация — CSS по готовым задержкам (landing-motion),
 * здесь только перезапуск: сервер отдаёт data-play, первый показ идёт без JS;
 * чат ушёл из вида — атрибут снимаем, вернулся — ставим, разговор с начала.
 */
export default function LiveChat({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(([e]) => {
      if (!e) return
      if (!e.isIntersecting) el.removeAttribute("data-play")
      else if (!el.hasAttribute("data-play")) el.setAttribute("data-play", "")
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={ref} data-play="" className={cn("live-chat", className)}>
      {children}
    </div>
  )
}
```

- [ ] **Step 3: SourceFragment** — карточка в стиле Beautiful UI `ContextCards`: шапка `[PDF] Narxlar — Barakat.pdf · ответ взят отсюда`, тело — фрагмент 13 px `text-muted-foreground`; бейдж типа файла — чёрный квадрат с расширением (`bg-foreground text-background`, 8 px, bold); `self-start max-w-[88%] rounded-2xl border bg-card`.
- [ ] **Step 4: LiveHeroChat** — реплики из `CHAT` (дословно), для агентских: пузырь с `bubbleClassName="relative"`, слова `.lc-word` с `--at`, три `.lc-dot` поверх (`.lc-think`, `--at/--until`), под пузырём стек из `«Ищу в …»` (`.lc-think > .shimmer-text`) и `«21:47 · ответ на узбекском»` (`.lc-after`, `--until = doneAt`); после последнего ответа `SourceFragment` с `.lc-rise` (`--at = doneAt + 250`). Фрагменты:
  - к ответу про воскресенье: `FAQ — Barakat.md`, «Ish vaqti: dushanba–shanba 9:00 dan 18:00 gacha. Yakshanba — dam olish kuni, ishlamaymiz.» (в `searching`)
  - к ответу про доставку: `Narxlar — Barakat.pdf`, «Доставка по Ташкенту: 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — доставка бесплатная.» (в `searching` и в карточке)
- [ ] **Step 5: hero в MessengerLanding**
  - сетка с областями: телефон `'copy' 'chat' 'trust'`, `lg` — `'copy chat' 'trust chat'`; `overflow-x-clip`; телефон `pt-7 gap-y-7`, подзаголовок `text-[16px]`.
  - `h1`: `<span className="text-muted-foreground">{lead}</span> {punch}` из `splitLead(t("hero.title"))`.
  - CTA: `Link` с `group/cta`, внутри `{t("hero.ctaStart")}<SlideArrow />`.
  - колонка чата: `relative isolate`, `<DitherNight className="absolute -inset-y-10 inset-x-0 -z-10 lg:-inset-x-12" />`, карточка `relative` с `data-cursor={t("cursor.ask")}`, в подвале карточки ссылка `#demo` растянута на карточку (`after:absolute after:inset-0 after:rounded-[22px]`).
  - список «доверия» — отдельным элементом `[grid-area:trust]`.
- [ ] **Step 6:** `node scripts/check-i18n-parity.mjs`, `bunx turbo check-types --filter=web`, `bun run lint`. **Commit** `feat(landing): живой чат первого экрана, dither-ночь, заголовок в два тона`

---

### Task 5: демо

**Files:**
- Modify: `apps/web/src/components/landing/messenger/DemoPicker.tsx`
- Create: `apps/web/src/components/landing/messenger/DemoFlow.tsx` (сервер)
- Modify: `apps/web/src/components/landing/messenger/MessengerLanding.tsx` (секция `#demo`)
- Modify: `apps/web/messages/{ru,uz,en}.json` (`home.demo.*`)

**Interfaces:**
- Consumes: `/demo/ask` → `DemoAnswer` (Task 1); `streamWords`, `motionVars` (Task 2); `SourceFragment`, `LiveChat`-классы (Task 3–4).

- [ ] **Step 1: словари** — `home.demo.typing` удалить; добавить (ru / uz / en):
  - `thinking`: «Ищу ответ в документах Barakat» / «Barakat hujjatlaridan javob qidiryapman» / «Looking through Barakat’s documents»
  - `flowQuestion`: «Вопрос покупателя» / «Xaridor savoli» / «Customer question»
  - `flowCheck`: «Есть в ваших документах?» / «Hujjatlaringizda bormi?» / «In your documents?»
  - `flowYes`: «да» / «ha» / «yes»; `flowNo`: «нет» / «yoʻq» / «no»
  - `flowYesText`: «Отвечает сам, по вашему документу» / «Hujjatingiz boʻyicha oʻzi javob beradi» / «Answers on its own, from your document»
  - `flowNoText`: «Обещает уточнить и записывает вопрос вам в кабинет» / «Aniqlashtirishni vaʼda qiladi va savolni kabinetingizga yozadi» / «Promises to check and logs the question for you»
- [ ] **Step 2: DemoPicker**
  - `IntersectionObserver` на корне (`rootMargin: "200px 0px"`): первый раз в зоне и ничего не выбрано → `ask(questions[0])`.
  - загрузка: `<span className="shimmer-text">{t("thinking")}</span>` вместо «Агент печатает…».
  - ответ: контейнер `key={picked}` с `className="live-chat" data-play=""`, слова `streamWords(answer.text, 0)` → `.lc-word` с `motionVars({ at })`; затем `answer.snippets` (до 2) как `SourceFragment` c `.lc-rise` после последнего слова; если `snippets` пусто — чипы `sources`, как раньше.
  - при ответе на карточке `data-answered` — по нему CSS подсвечивает ветку «да» в схеме (`:has`).
  - на сетке вопросов `data-cursor={cursorLabel}` (строка пропсом из сервера).
  - запасной вариант без демо-базы — те же `ChatBubble` вместо ручных `<p>`.
- [ ] **Step 3: DemoFlow** — вертикальная схема в стиле Architect: пилюля «Вопрос покупателя» → линия → пилюля «Есть в ваших документах?» → две ветки с тегами «да»/«нет» и узлами; линии — псевдоэлементы (`before` — горизонталь на `top-[22px]`, `after` — вертикаль, у последней ветки обрезана). Ветка «да» подсвечивается `.demo:has([data-answered]) .flow-yes`.
- [ ] **Step 4: секция `#demo`** — области: телефон `'head' 'picker' 'flow'`, `lg` — `'head picker' 'flow picker'`; класс `demo` на секции.
- [ ] **Step 5:** проверки как в Task 4. **Commit** `feat(landing): демо сразу с ответом, фрагменты источников и путь вопроса`

---

### Task 6: контекстный курсор

**Files:**
- Create: `apps/web/src/components/landing/messenger/CursorLabel.tsx`
- Modify: `apps/web/src/components/landing/messenger/MessengerLanding.tsx` (смонтировать один раз)

- [ ] **Step 1: CursorLabel** — фиксированная пилюля (`bg-foreground text-background`, 13 px), показывается, когда под указателем есть `[data-cursor]`, текст — значение атрибута; позиция — `transform` в rAF с догонялкой (коэф. 0.22), rAF останавливается, когда догнал; без `useState`. Работает только при `matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)")`; `pointerleave` у документа прячет. `aria-hidden`. Системная стрелка остаётся.
- [ ] **Step 2:** проверки; **Commit** `feat(landing): контекстный курсор над чатом и демо`

---

### Task 7: проверка вживую

- [ ] Замер «до» (сделать ДО Task 3): вес `/ru` (сумма ответов JS/CSS/HTML) на localhost:5005 через playwright-core.
- [ ] Засеять локальное демо: `DATABASE_URL=… AI_GATEWAY_API_KEY=… bun run scripts/seed-demo.ts <email>`, `DEMO_WORKSPACE_ID` в `apps/api/.env`, перезапуск API (только свой PID).
- [ ] Снимки 1440×900 и 390×844, светлая и тёмная, `reducedMotion: "reduce"`; прокрутить к демо — ответ появился сам, схема подсветилась; вернуться наверх — чат проиграл заново.
- [ ] Вес «после» − «до» ≤ 60 КБ; консоль без ошибок; CLS ≈ 0.
- [ ] `bun run test` (весь набор) — зелёный.
