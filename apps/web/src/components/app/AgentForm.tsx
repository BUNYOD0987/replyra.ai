"use client"

import FormField from "@/components/app/FormField"
import { Button } from "@/components/ui/button"
import { useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import { fillTemplate, hasTemplatePlaceholder } from "@/lib/prompt-template"
import { toDbTemperature, toSliderTemperature } from "@/lib/temperature"
import { cn } from "@/lib/utils"
import type { Agent } from "@replyra/db/schema"
import { ArrowRight, Loader2 } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useState } from "react"

type Props = {
  agent?: Agent // present when editing
  /** Called after a successful create/update instead of navigating to /app/agents. */
  onSuccess?: () => void
  /** Called by the Cancel button instead of navigating to /app/agents. */
  onCancel?: () => void
  /** Drop the card chrome for embedding in a Sheet. */
  frameless?: boolean
  /**
   * Первый агент из чек-листа: название и полка. Тон, температура и текст
   * инструкции здесь только мешают дойти до прайса — они подставляются сами,
   * поправить их можно потом в карточке агента.
   */
  firstRun?: boolean
}

/** Потолок имени агента — тот же, что в agentInputSchema API (maxLength 100).
 *  Без него длинное имя уходило на сервер, получало 422, а форма говорила
 *  «попробуйте ещё раз» — повтор не помогал, причина не называлась. */
const NAME_MAX = 100

const PROMPT_TEMPLATES = ["shop", "food", "services"] as const

export default function AgentForm({
  agent,
  onSuccess,
  onCancel,
  frameless,
  firstRun = false,
}: Props) {
  const locale = useLocale()
  const t = useTranslations("agents")
  const tCommon = useTranslations("common")
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [prompt, setPrompt] = useState(agent?.systemPrompt ?? "")
  const [businessName, setBusinessName] = useState("")
  const [shelf, setShelf] = useState<(typeof PROMPT_TEMPLATES)[number] | "">("")

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError("")
    if (firstRun && (!businessName.trim() || !shelf)) return
    setLoading(true)

    const fd = new FormData(e.currentTarget)
    const localeLang = ["uz", "ru", "en"].includes(locale) ? locale : "uz"
    const payload = firstRun
      ? {
          name: businessName.trim(),
          language: localeLang,
          tone: "friendly",
          systemPrompt: fillTemplate(t(`templates.${shelf}.text`), businessName.trim()),
          // Ближе к фактам: первый ответ должен цитировать прайс, а не импровизировать.
          temperature: toDbTemperature(0.3),
        }
      : {
          name: fd.get("name") as string,
          language: fd.get("language") as string,
          tone: fd.get("tone") as string,
          systemPrompt: fd.get("systemPrompt") as string,
          temperature: toDbTemperature(Number(fd.get("temperature"))), // 0-1 → 0-100 int
          replyDelaySec: Number(fd.get("replyDelaySec")),
        }

    try {
      const { error: reqError } = agent
        ? await api.agents({ id: agent.id }).put(payload)
        : await api.agents.post(payload)
      if (reqError) {
        const val = (reqError as { value?: { error?: string; limit?: number } } | undefined)?.value
        setError(
          val?.error === "agent_limit_reached"
            ? t("errors.agentLimit", { limit: val.limit ?? 1 })
            : t("errors.generic"),
        )
        setLoading(false)
        return
      }
      setLoading(false)
      if (onSuccess) {
        onSuccess()
      } else if (firstRun) {
        // Сразу к прайсу, не обратно на панель: следующий шаг — единственный.
        router.push("/app/knowledge?from=onboarding")
      } else if (
        !agent &&
        new URLSearchParams(window.location.search).get("from") === "onboarding"
      ) {
        router.push("/app/dashboard")
      } else {
        router.push("/app/agents")
        router.refresh()
      }
    } catch {
      setError(t("errors.generic"))
      setLoading(false)
    }
  }

  const temp = agent ? toSliderTemperature(agent.temperature) : 0.7

  return (
    <form
      onSubmit={onSubmit}
      className={frameless ? "space-y-5" : "rounded-2xl border bg-card shadow-xs p-6 space-y-5"}
    >
      {firstRun ? (
        <>
          <FormField
            name="businessName"
            label={t("firstRunName")}
            placeholder={t("firstRunNamePh")}
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            maxLength={NAME_MAX}
            required
          />
          <fieldset className="space-y-1.5">
            <legend className="block text-[13px] font-semibold text-foreground/80">
              {t("firstRunShelf")}
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {PROMPT_TEMPLATES.map((key) => (
                <label
                  key={key}
                  className={cn(
                    "flex h-12 cursor-pointer items-center justify-center rounded-full border px-4 text-[15px] font-bold transition-colors",
                    shelf === key
                      ? "border-foreground bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:border-foreground/35",
                  )}
                >
                  <input
                    type="radio"
                    name="shelf"
                    value={key}
                    checked={shelf === key}
                    onChange={() => setShelf(key)}
                    className="sr-only"
                  />
                  {t(`templates.${key}.label`)}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      ) : (
        <FormField
          name="name"
          label={t("fields.name")}
          placeholder={t("fields.namePlaceholder")}
          defaultValue={agent?.name}
          maxLength={NAME_MAX}
          required
        />
      )}

      {!firstRun && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label
                htmlFor="agent-language"
                className="block text-[13px] font-semibold text-foreground/80"
              >
                {t("fields.language")}
              </label>
              <select
                id="agent-language"
                name="language"
                // Для НОВОГО агента — язык интерфейса владельца, а не жёсткий
                // «uz»: зарегистрировавшийся на русском видел в форме
                // «O'zbek (lotin)» и, не заметив, создавал агента с чужим
                // запасным языком. При редактировании остаётся выбор агента.
                defaultValue={
                  agent?.language ?? (["uz", "ru", "en"].includes(locale) ? locale : "uz")
                }
                className="w-full h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
              >
                <option value="uz">Oʻzbek (lotin)</option>
                <option value="ru">Русский</option>
                <option value="en">English</option>
              </select>
              {/* Подпись «Язык» без пояснения читалась как «агент говорит только
              так» — владелец боялся, что выбрав русский, потеряет узбекских
              покупателей. На деле поле работает ровно наоборот: агент ВСЕГДА
              зеркалит язык клиента (язык считает код, не модель), а этот выбор
              достаётся только сообщениям, где язык не определить — например
              одному эмодзи. Проверено: агент с языком «uz» отвечает по-русски
              на русский вопрос и по-английски на английский. */}
              <p className="text-xs leading-snug text-muted-foreground">
                {t("fields.languageHint")}
              </p>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="agent-tone"
                className="block text-[13px] font-semibold text-foreground/80"
              >
                {t("fields.tone")}
              </label>
              <select
                id="agent-tone"
                name="tone"
                defaultValue={agent?.tone ?? "friendly"}
                className="w-full h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
              >
                <option value="friendly">{t("fields.toneFriendly")}</option>
                <option value="formal">{t("fields.toneFormal")}</option>
                <option value="neutral">{t("fields.toneNeutral")}</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="agent-prompt"
              className="block text-[13px] font-semibold text-foreground/80"
            >
              {t("fields.prompt")}
            </label>
            <p className="text-xs text-muted-foreground">{t("fields.promptHint")}</p>
            <div className="flex flex-wrap gap-2 pb-1">
              {PROMPT_TEMPLATES.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPrompt(t(`templates.${key}.text`))}
                  className="rounded-full border border-border bg-accent/40 px-3 py-1.5 text-xs text-foreground transition-colors hover:border-foreground/30 hover:bg-accent"
                >
                  {t(`templates.${key}.label`)}
                </button>
              ))}
            </div>
            <textarea
              id="agent-prompt"
              name="systemPrompt"
              rows={7}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t("fields.promptPlaceholder")}
              className="w-full resize-none rounded-[14px] border border-input bg-card px-4 py-3 text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
            />
            {/* Заготовка содержит «НАЗВАНИЕ» — место, куда владелец вписывает своё.
            Незаполненным оно уезжает к КЛИЕНТАМ: агент так и представляется
            магазином «НАЗВАНИЕ». Предупреждаем прямо под полем, пока это ещё
            можно поправить. */}
            {hasTemplatePlaceholder(prompt) && (
              <p className="text-xs text-warning">{t("fields.promptPlaceholderLeft")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="agent-temperature"
              className="block text-[13px] font-semibold text-foreground/80"
            >
              {t("fields.temperature")}
            </label>
            <p className="text-xs text-muted-foreground">{t("fields.tempHint")}</p>
            <input
              id="agent-temperature"
              name="temperature"
              type="range"
              min="0"
              max="1"
              step="0.1"
              defaultValue={temp}
              className="w-full accent-primary"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{t("fields.tempPrecise")}</span>
              <span>{t("fields.tempCreative")}</span>
            </div>
          </div>

          {/* Клиенты пишут частями: «Здравствуйте», «сколько стоит», «доставка
              есть?». Агент ждёт паузу и отвечает на всё разом. */}
          <div className="space-y-1.5">
            <label
              htmlFor="agent-reply-delay"
              className="block text-[13px] font-semibold text-foreground/80"
            >
              {t("fields.replyDelay")}
            </label>
            <p className="text-xs text-muted-foreground">{t("fields.replyDelayHint")}</p>
            <select
              id="agent-reply-delay"
              name="replyDelaySec"
              defaultValue={String(agent?.replyDelaySec ?? 4)}
              className="w-full h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
            >
              <option value="0">{t("fields.replyDelayOff")}</option>
              <option value="2">{t("fields.replyDelaySeconds", { seconds: 2 })}</option>
              <option value="4">{t("fields.replyDelayRecommended", { seconds: 4 })}</option>
              <option value="8">{t("fields.replyDelaySeconds", { seconds: 8 })}</option>
            </select>
          </div>
        </>
      )}

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="flex justify-end gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel ?? (() => router.push(firstRun ? "/app/dashboard" : "/app/agents"))}
        >
          {tCommon("cancel")}
        </Button>
        <Button
          type="submit"
          disabled={loading || (firstRun && (!businessName.trim() || !shelf))}
          aria-busy={loading}
          className="group"
        >
          {loading ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <>
              {agent ? tCommon("save") : firstRun ? t("firstRunNext") : t("create")}
              <ArrowRight
                className="transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </>
          )}
        </Button>
      </div>
    </form>
  )
}
