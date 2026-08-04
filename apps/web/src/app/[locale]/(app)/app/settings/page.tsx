import DeleteAccountCard from "@/components/app/DeleteAccountCard"
import PageHeader from "@/components/app/PageHeader"
import ProfileForm from "@/components/app/ProfileForm"
import SupportCard from "@/components/app/SupportCard"
import { getUser } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { Users } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * Two lies used to live on this page: a second team member ("Jasur M.,
 * admin") invented in a constant and shown to every user as somebody with
 * access to their workspace, and two buttons — Save and Invite — with no
 * handlers at all.
 *
 * Profile now saves for real. The team section says plainly that inviting
 * colleagues is not built rather than offering a control that does nothing.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("settings"))
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("settingsB")
  const user = await getUser()

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <div className="space-y-6 max-w-3xl">
        <ProfileForm name={user?.name ?? ""} email={user?.email ?? ""} />

        <section className="rounded-2xl border bg-card shadow-xs p-6">
          <h3 className="text-base font-semibold text-foreground mb-5">{t("team")}</h3>

          <div className="flex items-center gap-3 py-3 border-b border-border">
            <span className="h-9 w-9 rounded-full bg-primary/15 grid place-items-center text-xs font-semibold text-primary">
              {(user?.name ?? "?").charAt(0).toUpperCase()}
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-foreground truncate">{user?.name}</div>
              <div className="text-xs text-muted-foreground truncate">{user?.email}</div>
            </div>
            <span className="text-xs text-muted-foreground">{t("roles.owner")}</span>
          </div>

          <div className="mt-5 flex gap-3 rounded-lg border border-border bg-accent/40 px-4 py-3">
            <Users className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" strokeWidth={1.5} />
            <div>
              <p className="text-sm font-medium text-foreground">{t("teamSoon")}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("teamSoonDesc")}</p>
            </div>
          </div>
        </section>

        <SupportCard />

        {/* Последней секцией и в красной рамке: удаление необратимо, ему не
            место между профилем и поддержкой. */}
        <DeleteAccountCard email={user?.email ?? ""} />
      </div>
    </div>
  )
}
