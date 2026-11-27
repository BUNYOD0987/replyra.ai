import ChangePasswordForm from "@/components/app/ChangePasswordForm"
import DeleteAccountCard from "@/components/app/DeleteAccountCard"
import PageHeader from "@/components/app/PageHeader"
import ProfileForm from "@/components/app/ProfileForm"
import TelegramMiniAppCard from "@/components/app/TelegramMiniAppCard"
import { getUser } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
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
    <div className="flex flex-col gap-5">
      <PageHeader className="mb-1 lg:mb-3" title={t("title")} subtitle={t("subtitle")} />

      {/* Форма обращения переехала в «Помощь» — к ответам на частые вопросы. */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <ProfileForm name={user?.name ?? ""} email={user?.email ?? ""} />
          <ChangePasswordForm email={user?.email ?? ""} />
          <TelegramMiniAppCard />
        </div>

        <section className="rounded-[20px] border bg-card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
              {t("team")}
            </h3>
            <span className="inline-flex h-[26px] items-center rounded-full bg-secondary px-2.5 text-xs font-bold text-foreground/75">
              {t("teamSoonBadge")}
            </span>
          </div>
          <div className="mt-4 flex items-center gap-3 border-y py-3">
            <span className="grid size-9 place-items-center rounded-full bg-brand text-sm font-extrabold text-brand-foreground">
              {(user?.name ?? "?").charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-bold text-foreground">{user?.name}</div>
              <div className="truncate text-[13px] text-muted-foreground">{user?.email}</div>
            </div>
            <span className="text-[13px] text-muted-foreground">{t("roles.owner")}</span>
          </div>
          <p className="mt-4 text-[15px] leading-normal text-foreground/75">
            {t("teamSoon")}. {t("teamSoonDesc")}
          </p>
        </section>
      </div>

      {/* Последней полосой и в красной рамке: удаление необратимо, ему не
          место между профилем и поддержкой. */}
      <DeleteAccountCard email={user?.email ?? ""} />
    </div>
  )
}
