import Bitrix24Connect from "@/components/app/Bitrix24Connect"
import InstagramConnect from "@/components/app/InstagramConnect"
import PageHeader from "@/components/app/PageHeader"
import TelegramConnect from "@/components/app/TelegramConnect"
import WhatsAppConnect from "@/components/app/WhatsAppConnect"
import {
  Check,
  Clock,
  Code,
  Globe,
  Hammer,
  Instagram,
  Link2,
  MessageCircle,
  Send,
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
 *   review  — implemented, blocked on Meta App Review (not on us)
 *   wip     — not built yet
 */
const CHANNELS = [
  { key: "telegram", Icon: Send, status: "live" },
  { key: "bitrix24", Icon: Link2, status: "live" },
  { key: "instagram", Icon: Instagram, status: "review" },
  { key: "whatsapp", Icon: MessageCircle, status: "review" },
  { key: "widget", Icon: Globe, status: "wip" },
  { key: "api", Icon: Code, status: "wip" },
] as const

const STATUS_STYLE = {
  live: { Icon: Check, className: "text-success" },
  review: { Icon: Clock, className: "text-muted-foreground" },
  wip: { Icon: Hammer, className: "text-muted-foreground" },
} as const

export default async function IntegrationsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("integrationsB")

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <TelegramConnect />
      <InstagramConnect />
      <WhatsAppConnect />
      <Bitrix24Connect />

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
