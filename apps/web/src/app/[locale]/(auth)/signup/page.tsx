import AuthScreen from "@/components/auth/AuthScreen"
import { routing } from "@/i18n/routing"
import { buildPageMetadata } from "@/lib/seo"
import { signupsOpen } from "@/lib/signups"
import { hasLocale } from "next-intl"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "auth" })
  // Вкладка и превью ссылки говорят то же, что страница: при закрытой
  // регистрации — «по заявке», а не «Создайте аккаунт».
  const open = await signupsOpen()
  return {
    ...buildPageMetadata({
      locale,
      path: "/signup",
      title: open ? t("signupTitle") : t("closed.title"),
      description: open ? t("signupSubtitle") : t("closed.lead"),
    }),
    // Форма входа и регистрации поисковику не нужна: в выдаче «Создайте
    // аккаунт…» обещала регистрацию, которая сейчас закрыта. follow — чтобы
    // ссылки на оферту и политику со страницы по-прежнему учитывались.
    robots: { index: false, follow: true },
  }
}

export default async function SignupPage({ params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  setRequestLocale(locale)
  return <AuthScreen mode="signup" signupsOpen={await signupsOpen()} />
}
