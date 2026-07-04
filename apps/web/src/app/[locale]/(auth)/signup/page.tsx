import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import SignupForm from "@/components/auth/SignupForm";

export default async function SignupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth");

  return (
    <div>
      <h1 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-[var(--color-silk)]">
        {t("signupTitle")}
      </h1>
      <p className="mt-2 text-sm text-[var(--color-muted)]">
        {t("signupSubtitle")}
      </p>

      <div className="mt-8">
        <SignupForm />
      </div>

      <p className="mt-8 text-sm text-[var(--color-muted)] text-center">
        {t("haveAccount")}{" "}
        <Link
          href="/login"
          className="text-[var(--color-gold)] hover:underline font-medium"
        >
          {t("loginLink")}
        </Link>
      </p>
    </div>
  );
}
