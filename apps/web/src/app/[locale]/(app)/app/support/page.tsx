import PageHeader from "@/components/app/PageHeader"
import SupportCard from "@/components/app/SupportCard"
import { CONTACTS, TELEGRAM_URL } from "@/lib/contacts"
import { buildAppPageMetadata } from "@/lib/seo"
import { ArrowUpRight, ChevronDown, Send } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * «Помощь»: ответы на вопросы, с которыми владельцы приходят чаще всего, и
 * связь с нами. Раньше форма обращения была спрятана внизу «Настроек», а
 * ответов не было вовсе — на «агент не отвечает» человек шёл писать нам, хотя
 * в девяти случаях из десяти причина одна из четырёх и проверяется за минуту.
 *
 * Ответы ссылаются на разделы и кнопки кабинета их настоящими названиями:
 * переименовали кнопку — поправьте и ответ (helpB.items в трёх языках).
 */
const QUESTIONS = [
  "bot",
  "silent",
  "takeover",
  "knowledge",
  "orders",
  "widget",
  "quota",
  "plan",
] as const

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("support"))
}

export default async function SupportPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("helpB")

  return (
    <div className="flex flex-col gap-5">
      <PageHeader className="mb-1 lg:mb-3" title={t("title")} subtitle={t("subtitle")} />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section className="rounded-[20px] border bg-card p-5 sm:p-6">
          <h3 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
            {t("faqTitle")}
          </h3>
          {/* details/summary, а не свой аккордеон: открывается без скриптов
              и с клавиатуры, и искать по странице можно через Ctrl+F. */}
          <div className="mt-3 divide-y border-y">
            {QUESTIONS.map((key) => (
              <details key={key} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3.5 text-[15px] font-bold text-foreground [&::-webkit-details-marker]:hidden">
                  {t(`items.${key}.q`)}
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <p className="pb-4 text-[15px] leading-relaxed text-foreground/75">
                  {t(`items.${key}.a`)}
                </p>
              </details>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-5">
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-start gap-3.5 rounded-[20px] border bg-card p-5 transition-colors hover:border-foreground/35 sm:p-6"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-success/15 text-success">
              <Send className="h-5 w-5" strokeWidth={1.5} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
                {t("telegramTitle")}
                <ArrowUpRight
                  className="size-4 text-muted-foreground transition-colors group-hover:text-foreground"
                  aria-hidden
                />
              </span>
              <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">
                {t("telegramDesc", { handle: CONTACTS.telegram })}
              </span>
            </span>
          </a>

          <SupportCard />
        </div>
      </div>
    </div>
  )
}
