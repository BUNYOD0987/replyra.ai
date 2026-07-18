import AuthCard from "@/components/auth/AuthCard"
import LocaleSwitcher from "@/components/layout/LocaleSwitcher"
import { Link } from "@/i18n/routing"
import { useTranslations } from "next-intl"
import Image from "next/image"

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const t = useTranslations("auth")
  return (
    <div className="landing relative isolate flex min-h-[100dvh] flex-col overflow-hidden">
      <Image
        src="/landing/hero.webp"
        alt=""
        fill
        priority
        sizes="100vw"
        className="-z-20 object-cover object-[center_30%]"
      />
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_90%_90%_at_50%_45%,rgba(20,14,8,0.55),rgba(20,14,8,0.78))]" />

      <div className="flex items-center justify-between px-6 py-7 md:px-11">
        <Link
          href="/"
          className="flex items-center gap-2 text-[1.1rem] font-extrabold tracking-tight text-white no-underline"
        >
          <span className="h-2 w-2 rounded-full bg-[var(--lp-accent)]" />
          Replyra
        </Link>
        <LocaleSwitcher />
      </div>

      <div className="flex flex-1 items-center justify-center px-5 pb-16 pt-4">
        <AuthCard>{children}</AuthCard>
      </div>

      <p className="pb-7 text-center text-[0.85rem] text-white/75 [text-shadow:0_1px_10px_rgba(0,0,0,0.4)]">
        {t("footNote")}
      </p>
    </div>
  )
}
