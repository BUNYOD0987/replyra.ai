import { setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";

import LandingNav from "@/components/landing/LandingNav";
import Hero from "@/components/landing/Hero";
import TrustStrip from "@/components/landing/TrustStrip";
import Industries from "@/components/landing/Industries";
import HowSteps from "@/components/landing/HowSteps";
import MetricsBand from "@/components/landing/MetricsBand";
import PricingSection from "@/components/landing/PricingSection";
import FaqSection from "@/components/landing/FaqSection";
import FinalCta from "@/components/landing/FinalCta";
import LandingFooter from "@/components/landing/LandingFooter";

type Props = { params: Promise<{ locale: string }> };

export default async function PreviewPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);

  return (
    <div className="landing">
      {/* TEMP preview route — delete in Task 8 */}
      <LandingNav />
      <Hero />
      <TrustStrip />
      <Industries />
      <HowSteps />
      <MetricsBand />
      <PricingSection />
      <FaqSection />
      <FinalCta />
      <LandingFooter />
    </div>
  );
}
