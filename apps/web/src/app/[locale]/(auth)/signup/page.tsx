import SignupForm from "@/components/auth/SignupForm"
import { Link } from "@/i18n/routing"
import { getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "auth" })
  return { title: t("signupTitle"), robots: { index: false, follow: true } }
}

export default async function SignupPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("auth")

  return (
    <div>
      <span className="inline-flex items-center gap-2 rounded-full bg-[var(--lp-success-bg)] px-3.5 py-1.5 text-[0.78rem] font-extrabold text-[var(--lp-success)]">
        <span className="h-[7px] w-[7px] rounded-full bg-[var(--lp-success)]" />
        {t("glassChipSignup")}
      </span>
      <h1 className="mt-3.5 text-[1.9rem] font-extrabold tracking-[-0.03em]">{t("signupTitle")}</h1>
      <p className="mt-1.5 text-[0.95rem] text-[var(--lp-muted)]">{t("signupSubtitle")}</p>
      <div className="mt-6">
        <SignupForm />
      </div>
      <p className="mt-5 text-center text-[0.9rem] text-[var(--lp-muted)]">
        {t("haveAccount")}{" "}
        <Link
          href="/login"
          className="border-b-[1.5px] border-[var(--lp-accent)] font-bold text-[var(--lp-ink)] no-underline"
        >
          {t("loginLink")}
        </Link>
      </p>
    </div>
  )
}
