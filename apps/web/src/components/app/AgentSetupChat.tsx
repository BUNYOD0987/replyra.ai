"use client"

import FormField from "@/components/app/FormField"
import ChatBubble from "@/components/chat/ChatBubble"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import {
  PROMPT_TEMPLATES,
  composeSetupPrompt,
  linesOf,
  templateForBusinessType,
} from "@/lib/prompt-template"
import {
  SETUP_MAX_ANSWERS,
  SETUP_MAX_ANSWER_CHARS,
  type SetupReview,
  type SetupTurn,
  clearSetupChat,
  loadSetupChat,
  saveSetupChat,
} from "@/lib/setup-chat"
import { toDbTemperature } from "@/lib/temperature"
import { AlertCircle, ArrowRight, Loader2, RotateCcw, Send } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"

const SELECT_CLASS =
  "w-full h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"

type Request = { turns: SetupTurn[]; finish: boolean }

/**
 * «Настроить в чате с ИИ»: владелец отвечает на вопросы, из ответов собирается
 * агент. Два экрана в одном компоненте — беседа и проверка черновика.
 *
 * Агент создаётся только после проверки: то, что написала модель, владелец
 * видит и правит раньше, чем это увидят его клиенты. Создание идёт обычными
 * маршрутами (POST /agents, затем источник «О компании» в базе знаний) — со
 * всеми их проверками и лимитом тарифа.
 */
export default function AgentSetupChat({
  firstRun = false,
  onManual,
}: {
  /** Мастер запуска: после создания — сразу к прайсу. */
  firstRun?: boolean
  /** «Настроить вручную» — вернуться к обычной форме. */
  onManual: () => void
}) {
  const locale = useLocale()
  const lang = (["uz", "ru", "en"].includes(locale) ? locale : "uz") as "uz" | "ru" | "en"
  const t = useTranslations("agents")
  const router = useRouter()

  const [turns, setTurns] = useState<SetupTurn[]>(() => [
    { role: "assistant", text: t("setupChat.first") },
  ])
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [input, setInput] = useState("")
  const [pending, setPending] = useState<"ask" | "finish" | null>(null)
  const [error, setError] = useState<"step" | "limit" | null>(null)
  const [review, setReview] = useState<SetupReview | null>(null)
  const lastRequest = useRef<Request | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const restored = useRef(false)

  // Создание агента из черновика.
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState("")
  /** Агент уже создан, а «О компании» не сохранилось — повторяем только это. */
  const [aboutFailed, setAboutFailed] = useState(false)

  const answers = turns.filter((x) => x.role === "user").length
  const awaitingAnswer = turns[turns.length - 1]?.role === "assistant"

  // Продолжить с того же места после перезагрузки (см. lib/setup-chat.ts).
  // Эффект, а не начальное состояние: на сервере sessionStorage нет, и
  // разметка первого рендера обязана совпасть с серверной.
  useEffect(() => {
    if (restored.current) return
    restored.current = true
    const saved = loadSetupChat()
    if (!saved) return
    setTurns(saved.turns)
    setReview(saved.review)
    setSuggestions(saved.suggestions)
    // Оборвалось на ответе владельца — запрос не дошёл или не вернулся:
    // показываем «повторить», а не молча висящую переписку.
    if (!saved.review && saved.turns[saved.turns.length - 1]?.role === "user") {
      lastRequest.current = { turns: saved.turns, finish: false }
      setError("step")
    }
  }, [])

  useEffect(() => {
    if (!restored.current || turns.length < 2) return
    saveSetupChat({ turns, review, suggestions })
  }, [turns, review, suggestions])

  // biome-ignore lint/correctness/useExhaustiveDependencies: прокрутка по событиям беседы, сам ref стабилен
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [turns, pending, error])

  async function request(req: Request) {
    lastRequest.current = req
    setPending(req.finish ? "finish" : "ask")
    setError(null)
    setSuggestions([])
    try {
      const { data, error: reqError } = await api.agents["setup-chat"].post({
        locale: lang,
        turns: req.turns,
        ...(req.finish ? { finish: true } : {}),
      })
      if (reqError || !data || "error" in data) {
        setError(Number(reqError?.status) === 429 ? "limit" : "step")
        return
      }
      if (data.done) {
        setReview({
          name: data.draft.name,
          businessType: data.draft.businessType,
          about: data.draft.about.join("\n"),
          rules: data.draft.rules.join("\n"),
        })
        return
      }
      setTurns([...req.turns, { role: "assistant", text: data.question }])
      setSuggestions(data.suggestions)
      // После вопроса курсор сразу в поле: отвечают подряд, без лишнего клика.
      requestAnimationFrame(() => inputRef.current?.focus())
    } catch {
      setError("step")
    } finally {
      setPending(null)
    }
  }

  function send(raw: string) {
    const text = raw.trim().slice(0, SETUP_MAX_ANSWER_CHARS)
    if (!text || pending || error || !awaitingAnswer) return
    const next: SetupTurn[] = [...turns, { role: "user", text }]
    setTurns(next)
    setInput("")
    // Последний ответ: вопросов больше не будет, сервер соберёт черновик.
    void request({ turns: next, finish: answers + 1 >= SETUP_MAX_ANSWERS })
  }

  /** «Хватит вопросов»: собрать агента из уже сказанного, не отвечая на текущий. */
  function finishNow() {
    if (pending) return
    const base = awaitingAnswer ? turns.slice(0, -1) : turns
    void request({ turns: base, finish: true })
  }

  function restart() {
    clearSetupChat()
    lastRequest.current = null
    setTurns([{ role: "assistant", text: t("setupChat.first") }])
    setSuggestions([])
    setReview(null)
    setError(null)
    setCreateError("")
    setInput("")
  }

  function patchReview(patch: Partial<SetupReview>) {
    setReview((cur) => (cur ? { ...cur, ...patch } : cur))
  }

  function promptOf(r: SetupReview): string {
    const key = templateForBusinessType(r.businessType)
    return composeSetupPrompt({
      template: key ? t(`templates.${key}.text`) : t("setupChat.generic"),
      business: r.name.trim(),
      rules: linesOf(r.rules),
      rulesTitle: t("setupChat.rulesTitle"),
    })
  }

  function finished() {
    clearSetupChat()
    if (firstRun) {
      router.push("/app/knowledge?from=onboarding")
    } else {
      router.push("/app/agents")
      router.refresh()
    }
  }

  /** Факты из интервью — отдельным источником базы знаний: по ним агент отвечает. */
  async function saveAbout(r: SetupReview) {
    const facts = linesOf(r.about)
    if (facts.length === 0) return finished()
    setCreating(true)
    try {
      const { error: reqError } = await api.knowledge.sources.text.post({
        name: t("setupChat.aboutSource", { name: r.name.trim() }),
        text: facts.join("\n"),
        // Метка для мастера запуска: сведения о компании — ещё не прайс.
        kind: "about",
      })
      if (reqError) {
        setAboutFailed(true)
        setCreating(false)
        return
      }
      finished()
    } catch {
      setAboutFailed(true)
      setCreating(false)
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!review || !review.name.trim() || creating) return
    setCreating(true)
    setCreateError("")
    try {
      const { error: reqError } = await api.agents.post({
        name: review.name.trim(),
        language: lang,
        tone: "friendly",
        systemPrompt: promptOf(review),
        // Ближе к фактам, как у первого агента из формы: ответ обязан
        // цитировать прайс, а не импровизировать.
        temperature: toDbTemperature(0.3),
      })
      if (reqError) {
        const val = (reqError as { value?: { error?: string; limit?: number } } | undefined)?.value
        setCreateError(
          val?.error === "agent_limit_reached"
            ? t("errors.agentLimit", { limit: val.limit ?? 1 })
            : t("errors.generic"),
        )
        setCreating(false)
        return
      }
    } catch {
      setCreateError(t("errors.generic"))
      setCreating(false)
      return
    }
    await saveAbout(review)
  }

  /* ── Проверка черновика ─────────────────────────────────────── */
  if (review) {
    const prompt = promptOf(review)
    return (
      <form
        onSubmit={create}
        className="flex flex-col gap-5 rounded-[20px] border bg-card p-5 sm:p-6"
      >
        <div className="flex flex-col gap-1.5">
          <h2 className="text-xl font-extrabold tracking-[-0.02em]">
            {t("setupChat.reviewTitle")}
          </h2>
          <p className="text-[15px] leading-normal text-foreground/75">
            {t("setupChat.reviewSubtitle")}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <FormField
            name="setup-name"
            label={t("setupChat.reviewName")}
            placeholder={t("firstRunNamePh")}
            value={review.name}
            onChange={(e) => patchReview({ name: e.target.value })}
            maxLength={100}
            disabled={creating || aboutFailed}
            required
          />
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="setup-type"
              className="block text-[13px] font-semibold text-foreground/80"
            >
              {t("setupChat.reviewType")}
            </label>
            <select
              id="setup-type"
              value={templateForBusinessType(review.businessType) ?? "other"}
              onChange={(e) => patchReview({ businessType: e.target.value })}
              disabled={creating || aboutFailed}
              className={SELECT_CLASS}
            >
              {PROMPT_TEMPLATES.map((key) => (
                <option key={key} value={key}>
                  {t(`templates.${key}.label`)}
                </option>
              ))}
              <option value="other">{t("setupChat.typeOther")}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="setup-about"
            className="block text-[13px] font-semibold text-foreground/80"
          >
            {t("setupChat.reviewAbout")}
          </label>
          <p className="text-xs leading-snug text-muted-foreground">
            {t("setupChat.reviewAboutHint")}
          </p>
          <Textarea
            id="setup-about"
            value={review.about}
            onChange={(e) => patchReview({ about: e.target.value })}
            maxLength={4000}
            disabled={creating || aboutFailed}
            className="min-h-32"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="setup-rules"
            className="block text-[13px] font-semibold text-foreground/80"
          >
            {t("setupChat.reviewRules")}
          </label>
          <p className="text-xs leading-snug text-muted-foreground">
            {t("setupChat.reviewRulesHint")}
          </p>
          <Textarea
            id="setup-rules"
            value={review.rules}
            onChange={(e) => patchReview({ rules: e.target.value })}
            maxLength={2500}
            disabled={creating || aboutFailed}
            className="min-h-20"
          />
        </div>

        <details className="rounded-2xl bg-background px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-foreground/80">
            {t("setupChat.showPrompt")}
          </summary>
          <p className="pt-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground/80">
            {prompt}
          </p>
        </details>

        {createError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-sm text-destructive"
          >
            {createError}
          </div>
        )}

        {/* У двух наборов кнопок разные key: без них React превращал «Создать
            агента» в «Продолжить без них» на том же узле, и фокус клавиатуры
            переезжал с одного действия на другое — второй Enter пропускал бы
            сохранение сведений. */}
        {aboutFailed ? (
          <div
            key="about-failed"
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-accent/60 px-4 py-3"
          >
            <p className="min-w-0 flex-1 text-[15px] leading-normal">
              {t("setupChat.aboutFailed")}
            </p>
            <Button type="button" variant="outline" onClick={finished} disabled={creating}>
              {t("setupChat.aboutSkip")}
            </Button>
            <Button
              type="button"
              disabled={creating}
              aria-busy={creating}
              onClick={() => {
                setAboutFailed(false)
                void saveAbout(review)
              }}
            >
              {creating ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                t("setupChat.aboutRetry")
              )}
            </Button>
          </div>
        ) : (
          <div key="actions" className="flex flex-wrap justify-end gap-3 pt-1">
            <Button type="button" variant="outline" onClick={restart} disabled={creating}>
              <RotateCcw aria-hidden />
              {t("setupChat.restart")}
            </Button>
            <Button
              type="submit"
              disabled={creating || !review.name.trim()}
              aria-busy={creating}
              className="group"
            >
              {creating ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <>
                  {firstRun ? t("setupChat.createNext") : t("setupChat.create")}
                  <ArrowRight
                    className="transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </>
              )}
            </Button>
          </div>
        )}
      </form>
    )
  }

  /* ── Беседа ─────────────────────────────────────────────────── */
  const inputLocked = Boolean(pending) || Boolean(error) || !awaitingAnswer
  return (
    <div className="flex flex-col gap-4 rounded-[20px] border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
          {t("setupChat.progress", {
            n: Math.min(answers + 1, SETUP_MAX_ANSWERS),
            max: SETUP_MAX_ANSWERS,
          })}
        </span>
        <button
          type="button"
          onClick={onManual}
          className="text-sm font-semibold text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          {t("setupChat.manual")}
        </button>
      </div>

      <div
        ref={scrollRef}
        aria-live="polite"
        className="flex max-h-[min(26rem,55dvh)] min-h-48 flex-col gap-3 overflow-y-auto rounded-2xl bg-background p-4"
      >
        {turns.map((turn, i) => (
          <ChatBubble
            // biome-ignore lint/suspicious/noArrayIndexKey: реплики только добавляются в конец
            key={i}
            from={turn.role === "user" ? "customer" : "agent"}
            size="sm"
          >
            <span className="whitespace-pre-wrap">{turn.text}</span>
          </ChatBubble>
        ))}
        {pending && (
          <div className="flex items-center gap-2 self-start rounded-[18px_18px_18px_6px] border bg-card px-4 py-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {pending === "finish" ? t("setupChat.building") : t("setupChat.thinking")}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-accent/60 px-4 py-3"
        >
          <p className="flex min-w-0 flex-1 items-start gap-2 text-[15px] leading-normal">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
            {error === "limit" ? t("setupChat.errorLimit") : t("setupChat.errorStep")}
          </p>
          {error === "limit" ? (
            <Button type="button" onClick={onManual}>
              {t("setupChat.manual")}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => lastRequest.current && void request(lastRequest.current)}
            >
              {t("setupChat.retry")}
            </Button>
          )}
        </div>
      )}

      {suggestions.length > 0 && !inputLocked && (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => send(s)}
              className="min-h-10 rounded-full border border-border bg-card px-4 text-sm font-semibold text-foreground transition-colors hover:border-foreground/35"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
        className="flex items-end gap-2.5"
      >
        <Textarea
          ref={inputRef}
          id="setup-chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            // Enter отправляет, Shift+Enter — новая строка. Во время набора
            // через IME (isComposing) Enter подтверждает слово, а не ответ.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send(input)
            }
          }}
          rows={1}
          maxLength={SETUP_MAX_ANSWER_CHARS}
          disabled={inputLocked}
          placeholder={t("setupChat.inputPlaceholder")}
          aria-label={t("setupChat.inputPlaceholder")}
          className="max-h-40 min-h-12 flex-1 resize-none rounded-[24px] border-[1.5px] py-2.5"
        />
        <Button
          type="submit"
          className="h-12"
          disabled={inputLocked || !input.trim()}
          aria-label={t("setupChat.send")}
        >
          <Send className="size-4" aria-hidden />
          <span className="hidden sm:inline">{t("setupChat.send")}</span>
        </Button>
      </form>

      {/* Раньше двух ответов собирать не из чего: название и адрес — минимум. */}
      {answers >= 2 && awaitingAnswer && !pending && !error && (
        <button
          type="button"
          onClick={finishNow}
          className="self-start text-sm font-bold text-link underline-offset-4 hover:underline"
        >
          {t("setupChat.finishNow")}
        </button>
      )}
    </div>
  )
}
