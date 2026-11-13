"use client"

import AgentForm from "@/components/app/AgentForm"
import AgentSetupChat from "@/components/app/AgentSetupChat"
import PageHeader from "@/components/app/PageHeader"
import { Button } from "@/components/ui/button"
import { loadSetupChat } from "@/lib/setup-chat"
import { ArrowRight, MessagesSquare } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

/**
 * Создание агента двумя путями: ответить на вопросы в чате («Настроить в чате
 * с ИИ») или заполнить форму самому. Чат — первым и заметнее: человеку, который
 * впервые видит слова «инструкция для агента», проще рассказать о своём
 * магазине, чем выбрать из списка и надеяться, что подставилось то.
 *
 * Заголовок страницы живёт здесь, а не на странице: у чата и у формы он
 * разный, а переключаются они без перехода.
 */
export default function AgentCreate({
  firstRun = false,
  initialChat = false,
}: {
  firstRun?: boolean
  /** Открыть сразу чат (?setup=chat). */
  initialChat?: boolean
}) {
  const t = useTranslations("agents")
  const [mode, setMode] = useState<"form" | "chat">(initialChat ? "chat" : "form")

  // Незаконченное интервью открывается само: после перезагрузки страница
  // показывала форму, и ответы выглядели потерянными, хотя лежали в
  // sessionStorage и ждали нажатия «Начать». Эффект, а не начальное
  // состояние: на сервере хранилища нет.
  useEffect(() => {
    if (loadSetupChat()) setMode("chat")
  }, [])

  if (mode === "chat") {
    return (
      <>
        <PageHeader title={t("setupChat.title")} subtitle={t("setupChat.subtitle")} />
        <AgentSetupChat firstRun={firstRun} onManual={() => setMode("form")} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={firstRun ? t("firstRunTitle") : t("newTitle")}
        subtitle={firstRun ? t("firstRunSubtitle") : undefined}
      />
      <section className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-online-soft text-link">
          <MessagesSquare className="size-5" strokeWidth={1.7} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-[17px] font-extrabold tracking-[-0.01em]">
            {t("setupChat.cardTitle")}
          </h2>
          <p className="text-[15px] leading-normal text-foreground/75">{t("setupChat.cardDesc")}</p>
        </div>
        <Button
          type="button"
          onClick={() => setMode("chat")}
          className="group shrink-0 self-start sm:self-center"
        >
          {t("setupChat.cardCta")}
          <ArrowRight className="transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Button>
      </section>
      <div className="flex items-center gap-3 py-4 text-[13px] font-semibold text-muted-foreground">
        <span className="h-px flex-1 bg-border" aria-hidden />
        {t("setupChat.orManual")}
        <span className="h-px flex-1 bg-border" aria-hidden />
      </div>
      <AgentForm firstRun={firstRun} />
    </>
  )
}
