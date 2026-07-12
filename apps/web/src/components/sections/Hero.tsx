"use client";

import { useTranslations } from "next-intl";
import { motion, useReducedMotion } from "framer-motion";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/MarketingButton";
import LiveDemo from "./LiveDemo";
import VoiceWidget from "@/components/app/VoiceWidget";
import { ArrowRight, Play } from "lucide-react";

export default function Hero() {
  const t = useTranslations("hero");
  const reduce = useReducedMotion();

  const fullTitle = t("title");
  const accent = t("titleAccent");
  const accentIdx = fullTitle.lastIndexOf(accent);
  const titleBase =
    accentIdx >= 0
      ? fullTitle.slice(0, accentIdx).replace(/\s+$/, "")
      : fullTitle;

  const container = {
    hidden: {},
    show: {
      transition: { staggerChildren: 0.12, delayChildren: 0.1 },
    },
  };
  const item = reduce
    ? { hidden: {}, show: {} }
    : {
        hidden: { opacity: 0, y: 24 },
        show: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const },
        },
      };

  return (
    <section className="relative pt-36 pb-20 md:pt-44 md:pb-28 overflow-hidden">
      {/* Decorative grid lines */}
      <div
        className="absolute inset-0 -z-10 opacity-[0.15]"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
          maskImage:
            "radial-gradient(ellipse 80% 60% at 50% 0%, black 30%, transparent 70%)",
        }}
      />

      <Container>
        <div className="grid lg:grid-cols-[1.1fr_0.9fr] gap-12 lg:gap-16 items-center">
          {/* Left: copy */}
          <motion.div
            variants={container}
            initial="hidden"
            animate="show"
            className="text-center lg:text-left"
          >
            <motion.div variants={item}>
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--color-gold)]/30 bg-[var(--color-gold)]/5 px-4 py-1.5 text-xs text-[var(--color-gold)] shadow-[0_0_20px_-6px_rgba(242,198,97,0.3)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-gold)] animate-pulse" />
                {t("badge")}
              </span>
            </motion.div>

            <motion.h1
              variants={item}
              className="mt-6 font-[var(--font-display)] text-5xl md:text-7xl font-bold tracking-tight leading-[1.05] [text-wrap:balance]"
            >
              <span className="text-[var(--color-silk)]">{titleBase}</span>{" "}
              <span className="text-gradient">{accent}</span>
            </motion.h1>

            <motion.p
              variants={item}
              className="mt-6 text-lg md:text-xl text-[var(--color-muted)] max-w-xl leading-relaxed mx-auto lg:mx-0"
            >
              {t("subtitle")}
            </motion.p>

            <motion.div
              variants={item}
              className="mt-9 flex flex-col sm:flex-row gap-3 justify-center lg:justify-start"
            >
              <Button variant="primary" href="/signup">
                {t("ctaPrimary")}
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button variant="outline" href="/#how">
                <Play className="h-3.5 w-3.5" />
                {t("ctaSecondary")}
              </Button>
            </motion.div>

            {/* Voice AI demo button */}
            <motion.div variants={item} className="mt-4">
              <VoiceWidget compact />
            </motion.div>

            {/* Stats */}
            <motion.div
              variants={item}
              className="mt-12 grid grid-cols-3 gap-4 max-w-lg mx-auto lg:mx-0"
            >
              <Stat label={t("stats.uptime")} value={t("stats.uptimeVal")} />
              <Stat label={t("stats.response")} value={t("stats.responseVal")} />
              <Stat label={t("stats.lang")} value={t("stats.langVal")} />
            </motion.div>
          </motion.div>

          {/* Right: live demo */}
          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.9, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            <LiveDemo />
          </motion.div>
        </div>
      </Container>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-glass text-center lg:text-left p-3 rounded-xl">
      <div className="font-[var(--font-display)] text-2xl md:text-3xl font-bold text-[var(--color-gold)]">
        {value}
      </div>
      <div className="mt-1 text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
        {label}
      </div>
    </div>
  );
}
