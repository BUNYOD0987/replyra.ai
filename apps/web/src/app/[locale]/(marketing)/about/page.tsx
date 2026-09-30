import StartLink from "@/components/landing/messenger/StartLink"
import { Button } from "@/components/ui/button"
import { buildPageMetadata } from "@/lib/seo"
import { signupsOpen } from "@/lib/signups"
import { ArrowRight } from "lucide-react"
import { useTranslations } from "next-intl"
import { getTranslations, setRequestLocale } from "next-intl/server"
import Image from "next/image"
import { use } from "react"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "about" })
  return buildPageMetadata({
    locale,
    path: "/about",
    title: t("title"),
    description: t("metaDescription"),
  })
}

export default function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params)
  setRequestLocale(locale)
  const t = useTranslations("about")
  const tClosed = useTranslations("home.closed")
  // Пока регистрация закрыта, «Начать бесплатно» ведёт в Telegram (StartLink).
  const open = use(signupsOpen())
  const facts = [
    { v: t("f1v"), k: t("f1k") },
    { v: t("f2v"), k: t("f2k") },
    { v: t("f3v"), k: t("f3k") },
  ]
  const values = [
    { t: t("v1t"), d: t("v1d") },
    { t: t("v2t"), d: t("v2d") },
    { t: t("v3t"), d: t("v3d") },
  ]
  return (
    <div>
      <div className="max-w-[820px]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em]">
          {t("title")}
        </h1>
        <p className="mt-7 text-[1.12rem] leading-relaxed text-muted-foreground">{t("p1")}</p>
        <p className="mt-4 text-[1.12rem] leading-relaxed text-muted-foreground">{t("p2")}</p>
      </div>

      <div className="mt-16">
        <div className="relative aspect-[21/9] overflow-hidden rounded-[22px]">
          <Image
            src="/landing/retail.jpg"
            alt=""
            fill
            sizes="(max-width:1240px) 100vw, 1160px"
            className="object-cover"
          />
        </div>
      </div>

      <div className="mt-20 grid grid-cols-1 gap-10 border-t border-border pt-14 md:grid-cols-3 md:gap-0">
        {facts.map((f, i) => (
          <div key={f.v}>
            <div className={`md:px-10 ${i === 0 ? "md:pl-0" : "md:border-l md:border-border"}`}>
              <div className="text-[2.6rem] font-extrabold tracking-[-0.04em]">{f.v}</div>
              <p className="mt-2 text-[0.95rem] text-muted-foreground">{f.k}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-24">
        <div>
          <h2 className="text-[clamp(1.9rem,3vw,2.6rem)] font-extrabold tracking-[-0.025em]">
            {t("valuesTitle")}
          </h2>
        </div>
        <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-0">
          {values.map((v, i) => (
            <div key={v.t}>
              <div className={`md:px-10 ${i === 0 ? "md:pl-0" : "md:border-l md:border-border"}`}>
                <h3 className="text-[1.15rem] font-extrabold">{v.t}</h3>
                <p className="mt-2.5 text-[0.95rem] text-muted-foreground">{v.d}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-24 flex flex-wrap items-end justify-between gap-8 border-t border-border pt-14">
        <h2 className="max-w-[16em] text-[clamp(1.9rem,3vw,2.6rem)] font-extrabold leading-[1.1] tracking-[-0.025em]">
          {t("ctaTitle")}
        </h2>
        <Button asChild size="lg">
          <StartLink open={open}>
            {open ? t("ctaButton") : tClosed("cta")}
            <ArrowRight className="size-[18px]" />
          </StartLink>
        </Button>
      </div>
    </div>
  )
}
