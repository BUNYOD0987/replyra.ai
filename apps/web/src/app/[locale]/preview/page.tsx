import { setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";

import LandingNav from "@/components/landing/LandingNav";
import Hero from "@/components/landing/Hero";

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
      <div className="min-h-[115vh]" style={{ background: "var(--lp-paper)" }} />
    </div>
  );
}
