import DemoBadge from "@/components/app/DemoBadge"
import FormField from "@/components/app/FormField"
import PageHeader from "@/components/app/PageHeader"
import { getUser } from "@/lib/auth-server"
import { UserPlus } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("settingsB")
  const user = await getUser()

  const members = [
    { name: user?.name ?? "You", email: user?.email ?? "", role: "owner" },
    { name: "Jasur M.", email: "jasur@kompaniya.uz", role: "admin" },
  ]

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <DemoBadge />

      <div className="space-y-6 max-w-3xl">
        {/* Profile */}
        <section className="rounded-2xl border bg-card shadow-xs p-6">
          <h3 className="text-base font-semibold text-foreground mb-5">{t("profile")}</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField name="name" label={t("name")} defaultValue={user?.name ?? ""} />
            <FormField
              name="email"
              label={t("email")}
              type="email"
              defaultValue={user?.email ?? ""}
            />
          </div>
          <div className="flex justify-end mt-5">
            <button
              type="button"
              className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Save
            </button>
          </div>
        </section>

        {/* Team */}
        <section className="rounded-2xl border bg-card shadow-xs p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-base font-semibold text-foreground">{t("team")}</h3>
          </div>

          <div className="flex gap-2 mb-5">
            <input
              type="email"
              placeholder={t("invitePlaceholder")}
              className="flex-1 rounded-xl bg-accent/50 border border-border px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/60"
            />
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-accent/50 border border-border px-4 py-2.5 text-sm text-foreground hover:bg-accent transition-colors"
            >
              <UserPlus className="h-4 w-4" />
              {t("invite")}
            </button>
          </div>

          <div className="space-y-1">
            {members.map((m) => (
              <div
                key={m.email}
                className="flex items-center gap-3 py-3 border-b border-border last:border-0"
              >
                <span className="h-9 w-9 rounded-full bg-primary/15 grid place-items-center text-xs font-semibold text-primary">
                  {m.name.charAt(0)}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-foreground truncate">{m.name}</div>
                  <div className="text-xs text-muted-foreground truncate">{m.email}</div>
                </div>
                <span className="text-xs text-muted-foreground capitalize">
                  {t(`roles.${m.role}`)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
