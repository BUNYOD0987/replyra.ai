import FadeIn from "@/components/landing/FadeIn"
import LandingButton from "@/components/landing/LandingButton"
import { buildPageMetadata } from "@/lib/seo"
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
      <FadeIn className="max-w-[820px]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em]">
          {t("title")}
        </h1>
        <p className="mt-7 text-[1.12rem] leading-relaxed text-[var(--lp-muted)]">{t("p1")}</p>
        <p className="mt-4 text-[1.12rem] leading-relaxed text-[var(--lp-muted)]">{t("p2")}</p>
      </FadeIn>

      <FadeIn className="mt-16">
        <div className="relative aspect-[21/9] overflow-hidden rounded-[22px]">
          <Image
            src="/landing/retail.jpg"
            alt=""
            fill
            sizes="(max-width:1240px) 100vw, 1160px"
            className="object-cover"
          />
        </div>
      </FadeIn>

      <div className="mt-20 grid gap-10 border-t border-[var(--lp-line)] pt-14 md:grid-cols-3 md:gap-0">
        {facts.map((f, i) => (
          <FadeIn key={f.v} delay={i * 0.08}>
            <div
              className={`md:px-10 ${i === 0 ? "md:pl-0" : "md:border-l md:border-[var(--lp-line)]"}`}
            >
              <div className="text-[2.6rem] font-extrabold tracking-[-0.04em]">{f.v}</div>
              <p className="mt-2 text-[0.95rem] text-[var(--lp-muted)]">{f.k}</p>
            </div>
          </FadeIn>
        ))}
      </div>

      <div className="mt-24">
        <FadeIn>
          <h2 className="text-[clamp(1.9rem,3vw,2.6rem)] font-extrabold tracking-[-0.025em]">
            {t("valuesTitle")}
          </h2>
        </FadeIn>
        <div className="mt-10 grid gap-10 md:grid-cols-3 md:gap-0">
          {values.map((v, i) => (
            <FadeIn key={v.t} delay={i * 0.08}>
              <div
                className={`md:px-10 ${i === 0 ? "md:pl-0" : "md:border-l md:border-[var(--lp-line)]"}`}
              >
                <h3 className="text-[1.15rem] font-extrabold">{v.t}</h3>
                <p className="mt-2.5 text-[0.95rem] text-[var(--lp-muted)]">{v.d}</p>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>

      <FadeIn className="mt-24 flex flex-wrap items-end justify-between gap-8 border-t border-[var(--lp-line)] pt-14">
        <h2 className="max-w-[16em] text-[clamp(1.9rem,3vw,2.6rem)] font-extrabold leading-[1.1] tracking-[-0.025em]">
          {t("ctaTitle")}
        </h2>
        <LandingButton href="/signup" variant="ink" withArrow>
          {t("ctaButton")}
        </LandingButton>
      </FadeIn>
    </div>
  )
}
