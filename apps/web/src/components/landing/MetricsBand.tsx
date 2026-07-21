import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"

export default function MetricsBand() {
  const t = useTranslations("landing.metrics")
  /* Не выдуманные числа, а проверяемые capability-клеймы (24/7, языки, CRM). */
  const items = [
    { v: t("m1v"), k: t("m1k") },
    { v: t("m2v"), k: t("m2k") },
    { v: t("m3v"), k: t("m3k") },
    { v: t("m4v"), k: t("m4k") },
  ]
  return (
    <section className="metrics-band bg-[var(--lp-band-bg)] py-24 text-[var(--lp-band-fg)]">
      <div className="mx-auto grid w-full max-w-[1240px] gap-9 px-5 md:grid-cols-2 md:gap-y-14 md:px-10 xl:grid-cols-4 xl:gap-0">
        {items.map((m, i) => (
          <FadeIn key={m.k} delay={i * 0.08}>
            <div
              className={`xl:px-9 ${i === 0 ? "xl:pl-0" : "xl:border-l xl:border-[var(--lp-band-line)]"}`}
            >
              {/* Кегль ограничен шириной колонки: словесные значения
                  («Секунды», «Soniyalar», «3 languages») при 4.6rem вылезали
                  на соседнюю колонку и накладывались на её текст. */}
              <div className="min-w-0 break-words text-[clamp(2.4rem,3.2vw,3.4rem)] font-extrabold leading-none tracking-[-0.04em]">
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
