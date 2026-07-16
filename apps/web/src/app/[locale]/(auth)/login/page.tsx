import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import LoginForm from "@/components/auth/LoginForm";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("loginTitle"), robots: { index: false, follow: true } };
}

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
      <span className="inline-flex items-center gap-2 rounded-full bg-[rgba(62,124,79,0.1)] px-3.5 py-1.5 text-[0.78rem] font-extrabold text-[#3E7C4F]">
        <span className="h-[7px] w-[7px] rounded-full bg-[#3E7C4F]" />
        {t("glassChip")}
      </span>
      <h1 className="mt-3.5 text-[1.9rem] font-extrabold tracking-[-0.03em]">{t("loginTitle")}</h1>
      <p className="mt-1.5 text-[0.95rem] text-[var(--lp-muted)]">{t("loginSubtitle")}</p>
      <div className="mt-6">
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
      <p className="mt-5 text-center text-[0.9rem] text-[var(--lp-muted)]">
        {t("noAccount")}{" "}
        <Link href="/signup" className="border-b-[1.5px] border-[var(--lp-accent)] font-bold text-[var(--lp-ink)] no-underline">
          {t("signupLink")}
        </Link>
      </p>
    </div>
  );
}
