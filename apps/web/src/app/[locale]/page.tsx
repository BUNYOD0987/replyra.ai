import { setRequestLocale } from "next-intl/server";
import { getTranslations } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";

import Nav from "@/components/layout/Nav";
import Hero from "@/components/sections/Hero";
import Trust from "@/components/sections/Trust";
import How from "@/components/sections/How";
import Modules from "@/components/sections/Modules";
import Workflow from "@/components/sections/Workflow";
import Integrations from "@/components/sections/Integrations";
import Showcase from "@/components/sections/Showcase";
import Advantages from "@/components/sections/Advantages";
import Pricing from "@/components/sections/Pricing";
import Analytics from "@/components/sections/Analytics";
import Social from "@/components/sections/Social";
import Faq from "@/components/sections/Faq";
import CtaFinal from "@/components/sections/CtaFinal";
import Footer from "@/components/layout/Footer";
import CursorGlow from "@/components/ui/CursorGlow";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale);

  return (
    <div className="dark bg-aurora bg-background text-foreground">
      <CursorGlow />
      <Nav />
      <main>
        <Hero />
        <Trust />
        <How />
        <Modules />
        <Workflow />
        <Integrations />
        <Showcase />
        <Advantages />
        <Analytics />
        <Social />
        <Pricing />
        <Faq />
        <CtaFinal />
      </main>
      <Footer />
    </div>
  );
}
