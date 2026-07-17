import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"

export default function HowSteps() {
  const t = useTranslations("landing.how")
  const steps = [
    { n: "01", t: t("s1t"), d: t("s1d") },
    { n: "02", t: t("s2t"), d: t("s2d") },
    { n: "03", t: t("s3t"), d: t("s3d") },
  ]
  return (
    <section className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[620px]">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">
            {t("title")}
          </h2>
          <p className="mt-4 text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </FadeIn>
        <div className="grid gap-10 md:grid-cols-3 md:gap-0">
          {steps.map((s, i) => (
            <FadeIn key={s.n} delay={i * 0.1}>
              <div
                className={`md:px-9 ${i === 0 ? "md:pl-0" : "md:border-l md:border-[var(--lp-line)]"}`}
              >
                <div className="text-[2.6rem] font-extrabold tracking-[-0.04em] text-[var(--lp-faint)]">
                  {s.n}
                </div>
                <h3 className="mt-4 text-[1.2rem] font-extrabold">{s.t}</h3>
                <p className="mt-2.5 text-[0.97rem] text-[var(--lp-muted)]">{s.d}</p>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  )
}
