import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"

export default function MetricsBand() {
  const t = useTranslations("landing.metrics")
  /* Значения метрик — маркетинговые mock-цифры, заменить при появлении реальных. */
  const items = [
    { v: t("m1v"), k: t("m1k") },
    { v: t("m2v"), k: t("m2k") },
    { v: t("m3v"), k: t("m3k") },
  ]
  return (
    <section className="metrics-band bg-[var(--lp-band-bg)] py-24 text-[var(--lp-band-fg)]">
      <div className="mx-auto grid w-full max-w-[1240px] gap-9 px-5 md:grid-cols-3 md:gap-0 md:px-10">
        {items.map((m, i) => (
          <FadeIn key={m.k} delay={i * 0.08}>
            <div
              className={`md:px-11 ${i === 0 ? "md:pl-0" : "md:border-l md:border-[var(--lp-band-line)]"}`}
            >
              <div className="text-[clamp(3rem,5vw,4.6rem)] font-extrabold leading-none tracking-[-0.04em]">
                {m.v}
              </div>
              <p className="mt-3.5 max-w-[16em] text-base font-medium text-[var(--lp-band-fg)] opacity-60">
                {m.k}
              </p>
            </div>
          </FadeIn>
        ))}
      </div>
    </section>
  )
}
