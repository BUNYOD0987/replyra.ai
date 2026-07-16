import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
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
