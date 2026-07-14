import type { Metadata } from "next"
import { setRequestLocale } from "next-intl/server"
import { Hero } from "@/components/landing/hero"
import { Features } from "@/components/landing/features"
import { ProductShowcase } from "@/components/landing/product-showcase"
import { TechStack } from "@/components/landing/tech-stack"
import { UseCases } from "@/components/landing/use-cases"
import { FAQ } from "@/components/landing/faq"
import { CTA } from "@/components/landing/cta"
import { Footer } from "@/components/landing/footer"
import { LanguageSwitcher } from "@/components/language-switcher"

type Props = {
  params: Promise<{ locale: string }>
}

export const metadata: Metadata = {
  // TODO: Update with your homepage metadata
  title: "Your App — Tagline Here",
  description: "Your app description.",
  alternates: {
    canonical: "/",
  },
}

export default async function Page({ params }: Props) {
  const { locale } = await params

  // Enable static rendering
  setRequestLocale(locale)

  return (
    <main className="min-h-screen">
      {/* Language switcher in fixed position */}
      <div className="fixed top-4 right-4 z-50 flex gap-2">
        <LanguageSwitcher />
      </div>

      <Hero />
      <Features />
      <ProductShowcase />
      <TechStack />
      <UseCases />
      <FAQ />
      <CTA />
      <Footer />
    </main>
  )
}
