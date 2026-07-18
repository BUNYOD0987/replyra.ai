import { useTranslations } from "next-intl"
import Image from "next/image"
import LandingButton from "./LandingButton"
import RagDemo from "./RagDemo"

/**
 * Above-the-fold entrance. Deliberately NOT framer-motion.
 *
 * motion's `initial` is serialised into the SSR HTML, so the headline shipped as
 * opacity:0 and stayed invisible until JS downloaded, hydrated and animated it —
 * the LCP element gated behind the bundle (98% of a 3.7s LCP on a mid-range
 * Android was render delay, not network). Worse, useReducedMotion cannot run on
 * the server, so React hydrated the reduced-motion branch over markup that still
 * carried opacity:0 and never patched it: reduced-motion users got a permanently
 * blank hero.
 *
 * So: the resting state IS the server state. `lp-rise` (globals.css) animates
 * transform only and never touches opacity — text is painted and LCP-eligible on
 * the very first frame, with or without JS. The class is pure CSS, so
 * prefers-reduced-motion degrades to "no animation" rather than "no content".
 */
function Rise({
  children,
  delay,
  className,
}: { children: React.ReactNode; delay: number; className?: string }) {
  return (
    <div
      className={className ? `lp-rise ${className}` : "lp-rise"}
      style={{ animationDelay: `${delay}s` }}
    >
      {children}
    </div>
  )
}

export default function Hero() {
  const t = useTranslations("landing.hero")
  return (
    <header className="relative isolate flex min-h-[100dvh] items-end overflow-hidden text-white">
      <div className="absolute inset-0 -z-20">
        <Image
          src="/landing/hero.webp"
          alt={t("imageAlt")}
          fill
          priority
          sizes="100vw"
          className="object-cover object-[center_30%]"
        />
      </div>
      <div className="hero-scrim absolute inset-0 -z-10" />

      <div className="mx-auto w-full max-w-[1240px] px-5 pb-[84px] pt-[140px] md:px-10">
        <div className="grid items-end gap-14 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <Rise delay={0.15}>
              <h1 className="text-balance text-[clamp(2.5rem,5.2vw,5rem)] font-extrabold leading-[1.02] tracking-[-0.02em] md:tracking-[-0.03em] [text-shadow:0_2px_30px_rgba(0,0,0,0.3)]">
                {t("title1")}
                <br />
                {t("title2")}
              </h1>
            </Rise>
            <Rise delay={0.3}>
              <p className="mt-5 max-w-[27em] text-[clamp(1rem,1.4vw,1.15rem)] font-medium text-white">
                {t("sub")}
              </p>
            </Rise>
            <Rise delay={0.45} className="mt-8 flex flex-wrap gap-3.5">
              <LandingButton href="/signup" variant="white" withArrow>
                {t("ctaPrimary")}
              </LandingButton>
              <LandingButton href="/#pricing" variant="glass">
                {t("ctaSecondary")}
              </LandingButton>
            </Rise>
          </div>

          {/* Live RAG demo — the moat, pokeable. Answers come from /demo/ask
              grounded in the seeded demo documents; if the API is unreachable
              it degrades to a canned answer labeled as an example. */}
          <div className="flex flex-col items-start gap-3.5 lg:items-end">
            <Rise delay={0.7} className="w-full lg:w-auto">
              <RagDemo />
            </Rise>
          </div>
        </div>
      </div>
    </header>
  )
}
