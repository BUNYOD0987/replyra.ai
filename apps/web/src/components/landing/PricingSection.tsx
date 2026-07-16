import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"
import LandingButton from "./LandingButton"

const PLANS = ["free", "pro", "business", "ent"] as const
const FEATURE_COUNT: Record<(typeof PLANS)[number], number> = {
  free: 4,
  pro: 5,
  business: 7,
  ent: 6,
}

export default function PricingSection() {
  const t = useTranslations("pricing")
  return (
    <section id="pricing" className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[620px]">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">
            {t("title")}
          </h2>
          <p className="mt-4 text-[1.08rem] text-[var(--lp-muted)]">{t("subtitle")}</p>
        </FadeIn>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((p, i) => {
            const popular = p === "pro"
            return (
              <FadeIn key={p} delay={i * 0.06}>
                <article
                  className={`flex h-full flex-col rounded-[22px] border p-7 transition-all duration-500 ease-[var(--lp-ease)] hover:-translate-y-1.5 ${
                    popular
                      ? "border-[var(--lp-pop-border)] bg-[var(--lp-pop-bg)] text-[var(--lp-pop-fg)] shadow-[0_30px_60px_-30px_rgba(24,21,18,0.5)]"
                      : "border-[var(--lp-line)] bg-[var(--lp-card)] hover:shadow-[0_24px_50px_-30px_rgba(40,28,16,0.3)]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-[1.1rem] font-extrabold">{t(`plans.${p}.name`)}</h3>
                    {popular && (
                      <span className="rounded-full bg-[var(--lp-accent)] px-3 py-1 text-[0.7rem] font-extrabold uppercase tracking-wide text-[#181512]">
                        {t("popular")}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 text-[1.9rem] font-extrabold tracking-[-0.03em] xl:text-[1.4rem]">
                    {t(`plans.${p}.price`)}
                    <span
                      className={`ml-1 text-[0.85rem] font-semibold ${popular ? "text-[var(--lp-pop-fg)]/55" : "text-[var(--lp-muted)]"}`}
                    >
                      /{t("month")}
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-[0.92rem] ${popular ? "text-[var(--lp-pop-fg)]/70" : "text-[var(--lp-muted)]"}`}
                  >
                    {t(`plans.${p}.desc`)}
                  </p>
                  <ul className="mt-5 flex flex-col gap-2.5 text-[0.92rem]">
                    {Array.from({ length: FEATURE_COUNT[p] }, (_, fi) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: static feature list, index is stable per plan
                      <li key={`${p}-feat-${fi}`} className="flex items-start gap-2.5">
                        {/* biome-ignore lint/a11y/noSvgWithoutTitle: decorative checkmark, feature text follows */}
                        <svg viewBox="0 0 24 24" fill="none" aria-hidden focusable="false" className="mt-0.5 h-4 w-4 shrink-0">
                          <path
                            d="M5 12.5l4.2 4L19 7.5"
                            stroke={popular ? "#FF9E5E" : "var(--lp-ink)"}
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        {t(`plans.${p}.features.${fi}`)}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-auto pt-7">
                    <LandingButton
                      href="/signup"
                      variant={popular ? "white" : "ink"}
                      className="w-full justify-center"
                    >
                      {t("cta")}
                    </LandingButton>
                  </div>
                </article>
              </FadeIn>
            )
          })}
        </div>
      </div>
    </section>
  )
}
