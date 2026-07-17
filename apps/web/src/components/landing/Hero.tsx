"use client"

import { motion, useReducedMotion } from "framer-motion"
import { useTranslations } from "next-intl"
import Image from "next/image"
import LandingButton from "./LandingButton"

const EASE = [0.32, 0.72, 0, 1] as const

function Rise({
  children,
  delay,
  className,
}: { children: React.ReactNode; delay: number; className?: string }) {
  const reduce = useReducedMotion()
  if (reduce) return <div className={className}>{children}</div>
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 26, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 1.1, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  )
}

export default function Hero() {
  const t = useTranslations("landing.hero")
  return (
    <header className="relative isolate flex min-h-[100dvh] items-end overflow-hidden text-white">
      <div className="absolute inset-0 -z-20">
        <Image
          src="/landing/hero.jpg"
          alt={t("imageAlt")}
          fill
          priority
          sizes="100vw"
          className="object-cover object-[center_30%]"
        />
      </div>
      <div className="hero-scrim absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(20,14,8,0.8)_0%,rgba(20,14,8,0.22)_48%,rgba(20,14,8,0.38)_100%)]" />

      <div className="mx-auto w-full max-w-[1240px] px-5 pb-[84px] pt-[140px] md:px-10">
        <div className="grid items-end gap-14 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <Rise delay={0.15}>
              <h1 className="text-[clamp(2.5rem,5.2vw,5rem)] font-extrabold leading-[1.02] tracking-[-0.03em] [text-shadow:0_2px_30px_rgba(0,0,0,0.3)]">
                {t("title1")}
                <br />
                {t("title2")}
              </h1>
            </Rise>
            <Rise delay={0.3}>
              <p className="mt-5 max-w-[27em] text-[1.15rem] font-medium text-white/88">
                {t("sub")}
              </p>
            </Rise>
            <Rise delay={0.45} className="mt-8 flex flex-wrap gap-3.5">
              <LandingButton href="/signup" variant="white" withArrow>
                {t("ctaPrimary")}
              </LandingButton>
              <LandingButton href="/#industries" variant="glass">
                {t("ctaSecondary")}
              </LandingButton>
            </Rise>
          </div>

          <div className="flex flex-col items-start gap-3.5 lg:items-end">
            <Rise delay={0.7}>
              <div className="rounded-3xl border border-white/14 bg-white/8 p-1.5 backdrop-blur-sm">
                <div className="w-[290px] rounded-[18px] bg-white/90 p-5 text-[#181512] shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_30px_80px_-20px_rgba(0,0,0,0.45)]">
                  <small className="mb-1.5 block text-[0.72rem] font-bold opacity-60">
                    {t("chatUserMeta")}
                  </small>
                  <p className="text-[0.95rem] leading-normal">{t("chatUser")}</p>
                </div>
              </div>
            </Rise>
            <Rise delay={0.95}>
              <div className="rounded-3xl border border-white/14 bg-white/8 p-1.5 backdrop-blur-sm">
                <div className="w-[330px] rounded-[18px] border border-white/14 bg-[var(--lp-glass)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_30px_80px_-20px_rgba(0,0,0,0.45)] backdrop-blur-xl">
                  <div className="mb-2.5 flex items-center gap-2.5 text-[0.9rem] font-bold">
                    <span className="h-2 w-2 rounded-full bg-[#7ED09B]" />
                    {t("agentName")}
                  </div>
                  <p className="text-[0.95rem] leading-normal">{t("chatAgent")}</p>
                  <div className="mt-3.5 flex gap-2">
                    {(["slot1", "slot2", "slot3"] as const).map((s, i) => (
                      <span
                        key={s}
                        className={`flex-1 cursor-pointer rounded-[10px] border border-white/28 py-2 text-center text-[0.85rem] font-bold transition-all duration-500 ease-[var(--lp-ease)] hover:bg-white hover:text-[#181512]${i === 1 ? " bg-white text-[#181512]" : ""}`}
                      >
                        {t(s)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </Rise>
          </div>
        </div>
      </div>
    </header>
  )
}
