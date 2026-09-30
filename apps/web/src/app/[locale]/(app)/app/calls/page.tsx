import EmptyState from "@/components/app/EmptyState"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import { serverApi } from "@/lib/api-server"
import { getUser, redirectToLogin } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { AlertCircle, Phone } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * Voice calls.
 *
 * This page used to render a call button that simulated a conversation: it
 * "connected" after a two-second timeout and ticked a duration counter, with
 * the Vapi SDK call commented out and the SDK not even installed. A user could
 * watch "● live · 0:07" next to a banner saying voice was not configured.
 *
 * The channel really is unfinished — there is no way to bind a phone number
 * and no assistant-creation UI — so the page now says so and shows the call
 * history that the Vapi webhook genuinely records, rather than a hardcoded
 * empty state that hid it.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("calls"))
}

export default async function CallsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("callsB")
  const tc = await getTranslations("common")

  const user = await getUser()
  if (!user) return redirectToLogin(locale)

  const api = await serverApi()
  const { error } = await api.agents.get()
  if (error) {
    // На вход — только когда сессии нет; сбой API — это «не загрузилось».
    const status = Number(error.status)
    if (status === 401 || status === 403) return redirectToLogin(locale)
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

  const { data: voiceStatus } = await api.voice.status.get()
  const { data: calls, error: callsError } = voiceStatus?.enabled
    ? await api.voice.calls.get()
    : { data: [], error: null }

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      {!voiceStatus?.enabled && (
        <div className="rounded-xl border border-border bg-muted/50 p-4 mb-8">
          <p className="text-sm text-muted-foreground">{t("demoNotice")}</p>
        </div>
      )}

      <h2 className="mb-4 text-lg font-extrabold tracking-[-0.02em]">{t("history")}</h2>

      {callsError ? (
        <EmptyState icon={<Phone className="h-6 w-6" />} title={t("historyError")} />
      ) : Array.isArray(calls) && calls.length > 0 ? (
        <div className="rounded-[20px] border bg-card overflow-hidden">
          {calls.map((c, i) => (
            <div
              key={c.id}
              className={`flex items-center gap-4 px-5 py-4 ${
                i !== calls.length - 1 ? "border-b border-border" : ""
              }`}
            >
              <Phone className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-foreground">{c.summary ?? c.status}</div>
                <div className="text-xs text-muted-foreground">{c.status}</div>
              </div>
              {typeof c.durationSec === "number" && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {Math.floor(c.durationSec / 60)}:{String(c.durationSec % 60).padStart(2, "0")}
                </span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Phone className="h-6 w-6" />}
          title={t("noCalls")}
          description={t("noCallsDesc")}
        />
      )}
    </div>
  )
}
