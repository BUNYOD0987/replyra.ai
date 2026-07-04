import { getTranslations, setRequestLocale } from "next-intl/server";
import { getUser } from "@/lib/auth-server";
import PageHeader from "@/components/app/PageHeader";
import DemoBadge from "@/components/app/DemoBadge";
import FormField from "@/components/app/FormField";
import { UserPlus } from "lucide-react";

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("settingsB");
  const user = await getUser();

  const members = [
    { name: user?.name ?? "You", email: user?.email ?? "", role: "owner" },
    { name: "Jasur M.", email: "jasur@kompaniya.uz", role: "admin" },
  ];

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <DemoBadge />

      <div className="space-y-6 max-w-3xl">
        {/* Profile */}
        <section className="card-pro rounded-2xl p-6">
          <h3 className="font-[var(--font-display)] text-base font-semibold text-[var(--color-silk)] mb-5">
            {t("profile")}
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField name="name" label={t("name")} defaultValue={user?.name ?? ""} />
            <FormField name="email" label={t("email")} type="email" defaultValue={user?.email ?? ""} />
          </div>
          <div className="flex justify-end mt-5">
            <button type="button" className="rounded-lg bg-[var(--color-gold)] px-5 py-2 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] transition-colors">
              Save
            </button>
          </div>
        </section>

        {/* Team */}
        <section className="card-pro rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-[var(--font-display)] text-base font-semibold text-[var(--color-silk)]">
              {t("team")}
            </h3>
          </div>

          <div className="flex gap-2 mb-5">
            <input
              type="email"
              placeholder={t("invitePlaceholder")}
              className="flex-1 rounded-xl bg-white/[0.03] border border-[var(--color-line)] px-4 py-2.5 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60"
            />
            <button type="button" className="inline-flex items-center gap-2 rounded-xl bg-white/5 border border-[var(--color-line)] px-4 py-2.5 text-sm text-[var(--color-silk)] hover:bg-white/10 transition-colors">
              <UserPlus className="h-4 w-4" />
              {t("invite")}
            </button>
          </div>

          <div className="space-y-1">
            {members.map((m) => (
              <div key={m.email} className="flex items-center gap-3 py-3 border-b border-[var(--color-line)] last:border-0">
                <span className="h-9 w-9 rounded-full bg-gradient-to-br from-[var(--color-lapis)] to-[var(--color-lapis-deep)] grid place-items-center text-xs font-semibold text-[var(--color-gold-soft)]">
                  {m.name.charAt(0)}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-silk)] truncate">{m.name}</div>
                  <div className="text-xs text-[var(--color-muted)] truncate">{m.email}</div>
                </div>
                <span className="text-xs text-[var(--color-muted)] capitalize">{t(`roles.${m.role}`)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
