import { setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function MarketingLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <div className="landing">
      <LandingNav />
      <main className="mx-auto w-full max-w-[1240px] px-5 pt-36 pb-24 md:px-10">
        {children}
      </main>
      <LandingFooter />
    </div>
  );
}
