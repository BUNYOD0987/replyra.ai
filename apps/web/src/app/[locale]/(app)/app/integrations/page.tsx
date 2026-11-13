import AmoCrmConnect from "@/components/app/AmoCrmConnect"
import Bitrix24Connect from "@/components/app/Bitrix24Connect"
import InstagramConnect from "@/components/app/InstagramConnect"
import PageHeader from "@/components/app/PageHeader"
import SetupSteps from "@/components/app/SetupSteps"
import TelegramAccountConnect from "@/components/app/TelegramAccountConnect"
import TelegramConnect from "@/components/app/TelegramConnect"
import WhatsAppConnect from "@/components/app/WhatsAppConnect"
import WidgetConnect from "@/components/app/WidgetConnect"
import { Link } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import { getPlatformRole } from "@/lib/auth-server"
import { TELEGRAM_URL } from "@/lib/contacts"
import { buildAppPageMetadata } from "@/lib/seo"
import { ArrowRight, Instagram, MessageCircle, Plug, Warehouse } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * IG/WhatsApp connect flows stay hidden until Meta App Review approves the
 * Facebook App (NEXT_PUBLIC_META_CHANNELS_READY=true). Until then the OAuth
 * buttons could only fail against a non-existent app — a dead-end for the
 * customer — so we show an honest "coming soon" card instead.
 *
 * The label deliberately says "waiting on Meta", not "under Meta review": the
 * app has not been submitted yet (App Review is gated on Business
 * Verification). Claiming a review is in progress would be a promise we
 * cannot back.
 */
function GatedChannel({
  Icon,
  name,
  badge,
  note,
  soon,
}: {
  Icon: typeof Instagram
  name: string
  badge: string
  note: string
  soon: string
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-foreground/70">
          <Icon className="size-5" strokeWidth={1.7} />
        </span>
        <h3 className="min-w-0 flex-1 text-[17px] font-extrabold tracking-[-0.01em]">{name}</h3>
        <span className="inline-flex h-[26px] shrink-0 items-center rounded-full bg-secondary px-2.5 text-xs font-bold text-foreground/75">
          {badge}
        </span>
      </div>
      <p className="text-[15px] leading-normal text-foreground/75">{note}</p>
      <span className="mt-auto inline-flex h-10 items-center self-start rounded-full bg-secondary px-4 text-sm font-semibold text-muted-foreground">
        {soon}
      </span>
    </div>
  )
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("integrations"))
}

export default async function IntegrationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ from?: string }>
}) {
  const { locale } = await params
  const { from } = await searchParams
  setRequestLocale(locale)
  const t = await getTranslations("integrationsB")
  // Разработчик платформы видит Instagram и WhatsApp до одобрения Meta: так
  // вход проверяется на проде его же аккаунтом-тестировщиком, а клиенты по-
  // прежнему видят «скоро» — у них до проверки Meta подключение не заработает.
  const metaReady =
    process.env.NEXT_PUBLIC_META_CHANNELS_READY === "true" ||
    (await getPlatformRole()) === "developer"

  // Пустая база: канал подключить можно, но первый покупатель получит
  // «уточню у коллеги». Говорим об этом над кнопкой, не запрещая её.
  let knowledgeEmpty = false
  try {
    const { data } = await (await serverApi()).knowledge.sources.get()
    knowledgeEmpty = Array.isArray(data) && data.length === 0
  } catch {
    knowledgeEmpty = false
  }

  return (
    <div className="flex flex-col gap-5">
      {from === "onboarding" && (
        <div className="-mb-6 max-w-2xl">
          <SetupSteps current="channel" />
        </div>
      )}
      <PageHeader className="mb-1 lg:mb-3" title={t("title")} subtitle={t("subtitle")} />

      {knowledgeEmpty && (
        <p className="rounded-[20px] border bg-card px-5 py-4 text-[15px] leading-normal text-foreground/80">
          {t("needKnowledge")}{" "}
          <Link href="/app/knowledge" className="font-bold text-link hover:underline">
            {t("needKnowledgeCta")}
          </Link>
        </p>
      )}

      {/* Telegram-бот — главный канал, поэтому во всю ширину и с инструкцией.
          Остальное — сеткой: раньше каждая интеграция занимала полосу во всю
          ширину, и до CRM приходилось листать три экрана. */}
      <TelegramConnect />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <TelegramAccountConnect />
        <WidgetConnect />
        <Bitrix24Connect />
        <AmoCrmConnect />
        {/* BILLZ, МойСклад и 1С живут на странице «Склад» — рядом со своей
            статистикой. Здесь остаётся указатель: сюда за ними приходили. */}
        <div className="flex flex-col gap-3 rounded-[20px] border bg-card p-5 sm:p-6">
          <div className="flex items-center gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-foreground/70">
              <Warehouse className="size-5" strokeWidth={1.7} />
            </span>
            <h3 className="text-[17px] font-extrabold tracking-[-0.01em]">
              {t("warehouse.title")}
            </h3>
          </div>
          <p className="text-[15px] leading-normal text-foreground/75">{t("warehouse.desc")}</p>
          <Link
            href="/app/warehouse"
            className="mt-auto inline-flex items-center gap-1.5 self-start text-[15px] font-bold text-link hover:underline"
          >
            {t("warehouse.cta")}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {metaReady ? (
          <>
            <InstagramConnect />
            <WhatsAppConnect />
          </>
        ) : (
          <>
            <GatedChannel
              Icon={Instagram}
              name={t("channels.instagram.name")}
              badge={t("comingSoon.badge")}
              note={t("comingSoon.note")}
              soon={t("comingSoon.button")}
            />
            <GatedChannel
              Icon={MessageCircle}
              name={t("channels.whatsapp.name")}
              badge={t("comingSoon.badge")}
              note={t("comingSoon.note")}
              soon={t("comingSoon.button")}
            />
          </>
        )}
        <div className="flex flex-col gap-3 rounded-[20px] border bg-card p-5 sm:p-6">
          <div className="flex items-center gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-foreground/70">
              <Plug className="size-5" strokeWidth={1.7} />
            </span>
            <h3 className="text-[17px] font-extrabold tracking-[-0.01em]">{t("other.title")}</h3>
          </div>
          <p className="text-[15px] leading-normal text-foreground/75">{t("other.desc")}</p>
          <a
            href={TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-auto inline-flex min-h-11 items-center gap-1.5 self-start text-[15px] font-bold text-link hover:underline"
          >
            {t("other.cta")}
            <ArrowRight className="size-4" aria-hidden />
          </a>
        </div>
      </div>
    </div>
  )
}
