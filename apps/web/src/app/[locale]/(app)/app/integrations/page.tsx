import AmoCrmConnect from "@/components/app/AmoCrmConnect"
import Bitrix24Connect from "@/components/app/Bitrix24Connect"
import InstagramConnect from "@/components/app/InstagramConnect"
import PageHeader from "@/components/app/PageHeader"
import TelegramAccountConnect from "@/components/app/TelegramAccountConnect"
import TelegramConnect from "@/components/app/TelegramConnect"
import WhatsAppConnect from "@/components/app/WhatsAppConnect"
import WidgetConnect from "@/components/app/WidgetConnect"
import { buildAppPageMetadata } from "@/lib/seo"
import {
  Check,
  Clock,
  Code,
  Globe,
  Hammer,
  Instagram,
  KeyRound,
  Link2,
  MessageCircle,
  Send,
  UserRound,
} from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * Channel status board.
 *
 * Was a decorative grid where five channels showed a green "✓ Подключено" and a
 * "Настроить" button that did nothing — while the real controls directly above
 * said no bots were connected. It also listed Facebook Messenger and a site
 * widget, neither of which exists anywhere in the backend.
 *
 * Statuses are now the truth:
 *   live    — implemented and reachable today
 *   review  — implemented, blocked on Meta granting access (not on us)
 *   wip     — not built yet
 *
 * The `review` label deliberately says "waiting on Meta access", not "under
 * Meta review": the app has not been submitted yet (App Review is gated on
 * Business Verification, which is gated on owning the domain). Claiming a
 * review is in progress would be a promise we cannot back.
 */
const CHANNELS = [
  { key: "telegram", Icon: Send, status: "live" },
  { key: "telegramAccount", Icon: UserRound, status: "live" },
  { key: "bitrix24", Icon: Link2, status: "live" },
  { key: "amocrm", Icon: KeyRound, status: "live" },
  { key: "instagram", Icon: Instagram, status: "review" },
  { key: "whatsapp", Icon: MessageCircle, status: "review" },
  { key: "widget", Icon: Globe, status: "live" },
  { key: "api", Icon: Code, status: "wip" },
] as const

const STATUS_STYLE = {
  live: { Icon: Check, className: "text-success" },
  review: { Icon: Clock, className: "text-muted-foreground" },
  wip: { Icon: Hammer, className: "text-muted-foreground" },
} as const

/**
 * IG/WhatsApp connect flows stay hidden until Meta App Review approves the
 * Facebook App (NEXT_PUBLIC_META_CHANNELS_READY=true). Until then the OAuth
 * buttons could only fail against a non-existent app — a dead-end for the
 * customer — so we show an honest "coming soon" card instead.
 */
function GatedChannel({
  Icon,
  name,
  badge,
  note,
}: {
  Icon: typeof Instagram
  name: string
  badge: string
  note: string
}) {
  return (
    <div className="rounded-2xl border border-dashed bg-card/50 p-6">
      <div className="mb-3 flex items-start justify-between">
        <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-accent/40 text-foreground/60">
          <Icon className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <span className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
          <Clock className="h-3 w-3" /> {badge}
        </span>
      </div>
      <h3 className="text-base font-semibold text-foreground/80">{name}</h3>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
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
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("integrationsB")
  const metaReady = process.env.NEXT_PUBLIC_META_CHANNELS_READY === "true"

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <TelegramConnect />
      <TelegramAccountConnect />
      {metaReady ? (
        <>
          <InstagramConnect />
          <WhatsAppConnect />
        </>
      ) : (
        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <GatedChannel
            Icon={Instagram}
            name={t("channels.instagram.name")}
            badge={t("comingSoon.badge")}
            note={t("comingSoon.note")}
          />
          <GatedChannel
            Icon={MessageCircle}
            name={t("channels.whatsapp.name")}
            badge={t("comingSoon.badge")}
            note={t("comingSoon.note")}
          />
        </div>
      )}
      <WidgetConnect />
      <Bitrix24Connect />
      <AmoCrmConnect />

      <h2 className="mb-1 mt-8 text-sm font-semibold text-foreground">{t("statusTitle")}</h2>
      <p className="mb-4 text-xs text-muted-foreground">{t("statusSubtitle")}</p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CHANNELS.map(({ key, Icon, status }) => {
          const badge = STATUS_STYLE[status]
          return (
            <div key={key} className="rounded-2xl border bg-card p-6 shadow-xs">
              <div className="mb-4 flex items-start justify-between">
                <div className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-accent/50 text-foreground/80">
                  <Icon className="h-5 w-5" strokeWidth={1.5} />
                </div>
                <span className={`flex items-center gap-1 text-[11px] ${badge.className}`}>
                  <badge.Icon className="h-3 w-3" /> {t(`status.${status}`)}
                </span>
              </div>
              <h3 className="text-base font-semibold text-foreground">
                {t(`channels.${key}.name`)}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">{t(`channels.${key}.desc`)}</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
