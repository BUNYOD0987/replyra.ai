"use client"

import ChatBubble from "@/components/chat/ChatBubble"
import { TELEGRAM_URL } from "@/lib/contacts"
import { type DemoErrorKey, demoErrorKey } from "@/lib/demo-error"
import { WORD_FADE_MS, motionVars, streamWords } from "@/lib/landing-motion"
import { cn } from "@/lib/utils"
import { FileText } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useCallback, useEffect, useRef, useState } from "react"
import AskBar from "./AskBar"
import SourceFragment from "./SourceFragment"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"
// Сколько прокрутка должна стоять, чтобы демо само задало первый вопрос, мс.
const SETTLE_MS = 250

type Question = { id: string; text: string }
type Answer = { text: string; sources: string[]; snippets: { source: string; text: string }[] }

/**
 * Живое демо: настоящий агент тестового магазина Barakat.
 *
 * Только выбор из заготовленных вопросов — ровно столько умеет /demo/ask
 * (белый список и лимиты). Поле «спросите что угодно» стало бы отдельной
 * функцией со своими токенами и злоупотреблениями, а обещать её без неё — врать.
 *
 * Первый вопрос задаётся сам, когда секция подъезжает к экрану: пустая
 * карточка «выберите вопрос» ничего не доказывала. Ответ из кэша API не
 * тратит лимит посетителя (modules/demo/answer.ts). Ответ проявляется по
 * словам, под ним — строка документа, откуда он взят; по data-answered CSS
 * подсвечивает ветку «да» в схеме рядом (DemoFlow).
 *
 * `enabled` — серверный признак «демо-база засеяна». Без него вопросы не
 * показываем: иначе клик приводил бы к 503 и пустоте под вопросом.
 */
export default function DemoPicker() {
  const t = useTranslations("home.demo")
  const th = useTranslations("home")
  const locale = useLocale()
  const rootRef = useRef<HTMLDivElement>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const [loaded, setLoaded] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [state, setState] = useState<"idle" | "loading" | DemoErrorKey>("idle")
  // Демо на экране — строка вопроса внизу (AskBar) прячется, чтобы не
  // дублировать вопросы.
  const [inView, setInView] = useState(false)

  useEffect(() => {
    let alive = true
    fetch(`${API}/demo/questions?locale=${encodeURIComponent(locale)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { enabled?: boolean; questions?: Question[] } | null) => {
        if (alive && d?.enabled && d.questions?.length) setQuestions(d.questions.slice(0, 4))
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true))
    return () => {
      alive = false
    }
  }, [locale])

  const ask = useCallback(async (q: Question) => {
    setPicked(q.id)
    setAnswer(null)
    setState("loading")
    try {
      const r = await fetch(`${API}/demo/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: q.id }),
      })
      const d = (await r.json()) as Partial<Answer>
      if (!r.ok || !d.text) {
        setState(demoErrorKey(d))
        return
      }
      setAnswer({ text: d.text, sources: d.sources ?? [], snippets: d.snippets ?? [] })
      setState("idle")
    } catch {
      setState("error")
    }
  }, [])

  // Первый вопрос — сам, когда демо на экране или в 200 px под ним и
  // прокрутка остановилась. Раньше вопрос уходил, едва демо подъезжало к
  // экрану, в том числе на пролёте: меню везёт к «Тарифам», по пути демо
  // получает ответ, карточка вырастает на ~120 px посреди плавной прокрутки —
  // и раздел вставал на 120 px ниже шапки. Сверху запаса нет: демо, от
  // которого уже уехали, не раздвигает страницу над глазами.
  const first = questions[0]
  useEffect(() => {
    const el = rootRef.current
    if (!el || !first || picked || typeof IntersectionObserver === "undefined") return
    let near = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const arm = () => {
      clearTimeout(timer)
      if (near) timer = setTimeout(() => void ask(first), SETTLE_MS)
    }
    const io = new IntersectionObserver(
      ([e]) => {
        near = Boolean(e?.isIntersecting)
        arm()
      },
      { rootMargin: "0px 0px 200px 0px" },
    )
    io.observe(el)
    window.addEventListener("scroll", arm, { passive: true })
    return () => {
      clearTimeout(timer)
      io.disconnect()
      window.removeEventListener("scroll", arm)
    }
  }, [first, picked, ask])

  // До загрузки вопросов рендерится заглушка без ref, поэтому наблюдатель
  // ставится на элемент через callback-ref, а не в эффекте при монтировании.
  // Стабильная ссылка: новая функция на каждый рендер заставляла бы React 19
  // пересоздавать наблюдатель при каждом изменении состояния.
  const rootCallback = useCallback((el: HTMLDivElement | null) => {
    rootRef.current = el
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(([e]) => setInView(Boolean(e?.isIntersecting)))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Пока вопросы едут — заглушки того же размера, чтобы секция не прыгала.
  if (!loaded) {
    return (
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[52px] animate-pulse rounded-2xl bg-secondary" />
        ))}
      </div>
    )
  }

  // Демо-база не засеяна или API молчит: показываем настоящий ответ из базы
  // Barakat как пример, а не пустую половину экрана.
  if (questions.length === 0) {
    return (
      <div className="flex flex-col gap-3 rounded-[20px] border border-border bg-card p-5 lg:p-6">
        <ChatBubble from="customer">{t("fallbackQ")}</ChatBubble>
        <ChatBubble from="agent">{t("fallbackA")}</ChatBubble>
      </div>
    )
  }

  const words = answer ? streamWords(answer.text, 0) : []
  const wordsEnd = (words.at(-1)?.at ?? 0) + WORD_FADE_MS
  const answered = state === "idle" && answer !== null

  return (
    <div ref={rootCallback} className="flex flex-col gap-4">
      <div data-cursor={th("cursor.ask")} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {questions.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => ask(q)}
            disabled={state === "loading"}
            aria-pressed={picked === q.id}
            className={cn(
              "min-h-[52px] rounded-2xl px-4 py-3 text-left text-[15px] leading-snug transition-[border-color,background-color,scale] duration-200 active:scale-[0.98] disabled:opacity-60",
              picked === q.id
                ? "border-[1.5px] border-foreground bg-secondary font-semibold"
                : "border border-input bg-card hover:border-foreground/40",
            )}
          >
            {q.text}
          </button>
        ))}
      </div>
      <div
        aria-live="polite"
        data-answered={answered ? "" : undefined}
        className="min-h-[200px] rounded-[20px] border border-border bg-card p-5 lg:p-6"
      >
        <div className="mb-3 flex items-center gap-2.5">
          <span className="size-2 rounded-full bg-online" />
          <span className="text-sm font-bold">{t("answer")}</span>
        </div>
        {state === "loading" && (
          <p className="text-[17px]">
            <span className="shimmer-text font-medium">{t("thinking")}</span>
          </p>
        )}
        {state === "error" && <p className="text-[17px] text-muted-foreground">{t("error")}</p>}
        {/* Суточный лимит: «через минуту» тут не поможет — зовём в Telegram. */}
        {state === "errorLimit" && (
          <div className="flex flex-col items-start gap-1">
            <p className="text-[17px] text-muted-foreground">{t("errorLimit")}</p>
            <a
              href={TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center font-bold text-link hover:underline"
            >
              {th("final.ctaTelegram")}
            </a>
          </div>
        )}
        {state === "idle" && !answer && (
          <p className="text-[17px] text-muted-foreground">{t("pick")}</p>
        )}
        {answered && (
          // key — чтобы новый ответ проигрывался с начала, а не дописывался.
          <div key={picked} data-play="" className="live-chat flex flex-col gap-4">
            <p className="text-[17px] leading-relaxed text-pretty">
              {words.map((w) => (
                <span key={w.at} className="lc-word" style={motionVars({ at: w.at })}>
                  {w.text}
                </span>
              ))}
            </p>
            {answer.snippets.length > 0
              ? answer.snippets.map((s, i) => (
                  <SourceFragment
                    key={s.source}
                    source={s.source}
                    text={s.text}
                    label={th("chat.fragment")}
                    className="lc-rise max-w-full"
                    style={motionVars({ at: wordsEnd + 150 + i * 120 })}
                  />
                ))
              : answer.sources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="sr-only">{t("sources")}</span>
                    {answer.sources.map((s) => (
                      <span
                        key={s}
                        className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs text-muted-foreground"
                      >
                        <FileText className="size-3.5" />
                        {s}
                      </span>
                    ))}
                  </div>
                )}
          </div>
        )}
      </div>
      <AskBar questions={questions} onAsk={ask} hidden={inView} label={th("askBar.aria")} />
    </div>
  )
}
