import JsonLd from "@/components/seo/JsonLd"
import { routing } from "@/i18n/routing"
import {
  buildPageMetadata,
  faqJsonLd,
  orgJsonLd,
  softwareAppJsonLd,
  webSiteJsonLd,
} from "@/lib/seo"
import { hasLocale } from "next-intl"
import { setRequestLocale } from "next-intl/server"
import { getTranslations } from "next-intl/server"
import { notFound } from "next/navigation"

import CompareTable from "@/components/landing/CompareTable"
import FaqSection from "@/components/landing/FaqSection"
import FinalCta from "@/components/landing/FinalCta"
import Hero from "@/components/landing/Hero"
import HowSteps from "@/components/landing/HowSteps"
import Industries from "@/components/landing/Industries"
import LandingFooter from "@/components/landing/LandingFooter"
import LandingNav from "@/components/landing/LandingNav"
import MetricsBand from "@/components/landing/MetricsBand"
import PricingSection from "@/components/landing/PricingSection"
import ProductShots from "@/components/landing/ProductShots"
import RagVsScripts from "@/components/landing/RagVsScripts"

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "meta" })
  return buildPageMetadata({
    locale,
    path: "",
    title: { absolute: t("title") },
    description: t("description"),
  })
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()

  setRequestLocale(locale)

  const tMeta = await getTranslations({ locale, namespace: "meta" })
  const tFaq = await getTranslations({ locale, namespace: "faq" })
  const faqItems = Array.from({ length: 6 }, (_, i) => ({
    q: tFaq(`items.${i + 1}.q`),
    a: tFaq(`items.${i + 1}.a`),
  }))

  return (
    <div className="landing">
      <JsonLd
        data={[
          orgJsonLd(),
          webSiteJsonLd(locale),
          softwareAppJsonLd(tMeta("description")),
          faqJsonLd(faqItems),
        ]}
      />
      <LandingNav />
      <main>
        <Hero />
        <Industries />
        <HowSteps />
        <RagVsScripts />
        <ProductShots />
        <MetricsBand />
        <CompareTable />
        <PricingSection />
        <FaqSection />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  )
}
