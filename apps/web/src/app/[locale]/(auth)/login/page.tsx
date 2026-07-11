import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import LoginForm from "@/components/auth/LoginForm";

export default async function LoginPage({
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
        {t("loginTitle")}
      </h1>
      <p className="mt-2 text-sm text-[var(--color-muted)]">
        {t("loginSubtitle")}
      </p>

      <div className="mt-8">
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>

      <p className="mt-8 text-sm text-[var(--color-muted)] text-center">
        {t("noAccount")}{" "}
        <Link
          href="/signup"
          className="text-[var(--color-gold)] hover:underline font-medium"
        >
          {t("signupLink")}
        </Link>
      </p>
    </div>
  );
}
