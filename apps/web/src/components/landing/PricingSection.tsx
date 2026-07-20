import { PLANS, type Plan } from "@replyra/shared"
import { useLocale, useTranslations } from "next-intl"
import FadeIn from "./FadeIn"
import LandingButton from "./LandingButton"

/**
 * Prices, features and the highlighted plan come from
 * packages/shared/src/plans.ts — the same source the API quotes and checkout
 * charge from. The landing used to carry its own copies in the locale files,
 * which is exactly how a price change ships to billing but not to the page
 * selling it. Locales keep only what plans.ts doesn't know: the descriptions
 * and label words (currency, "talk to us").
 */
const LANDING_PLANS: Plan[] = [PLANS.free, PLANS.pro, PLANS.business, PLANS.enterprise]

function formatUZS(amount: number, locale: string): string {
  return amount.toLocaleString(locale === "en" ? "en-US" : "ru-RU")
}

export default function PricingSection() {
  const t = useTranslations("pricing")
  const locale = useLocale() as keyof Plan["name"]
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
          {LANDING_PLANS.map((plan, i) => {
            const popular = Boolean(plan.popular)
            const byQuote = plan.id === "enterprise"
            return (
              <FadeIn key={plan.id} delay={i * 0.06}>
                <article
                  className={`flex h-full flex-col rounded-[22px] border p-7 transition-all duration-500 ease-[var(--lp-ease)] hover:-translate-y-1.5 ${
                    popular
                      ? "border-[var(--lp-pop-border)] bg-[var(--lp-pop-bg)] text-[var(--lp-pop-fg)] shadow-[0_30px_60px_-30px_rgba(24,21,18,0.5)]"
                      : "border-[var(--lp-line)] bg-[var(--lp-card)] hover:shadow-[0_24px_50px_-30px_rgba(40,28,16,0.3)]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-[1.1rem] font-extrabold">{plan.name[locale]}</h3>
                    {popular && (
                      <span className="rounded-full bg-[var(--lp-accent)] px-3 py-1 text-[0.7rem] font-extrabold uppercase tracking-wide text-[#181512]">
                        {t("popular")}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 text-[1.9rem] font-extrabold tracking-[-0.03em]">
                    {byQuote ? t("quote") : `${formatUZS(plan.priceUZS, locale)} ${t("currency")}`}
                    {!byQuote && (
                      <span
                        className={`ml-1 text-[0.85rem] font-semibold ${popular ? "text-[var(--lp-pop-fg)]/55" : "text-[var(--lp-muted)]"}`}
                      >
                        /{t("month")}
                      </span>
                    )}
                  </div>
                  <p
                    className={`mt-1.5 text-[0.92rem] ${popular ? "text-[var(--lp-pop-fg)]/70" : "text-[var(--lp-muted)]"}`}
                  >
                    {t(`plans.${plan.id}.desc`)}
                  </p>
                  <ul className="mt-5 flex flex-col gap-2.5 text-[0.92rem]">
                    {plan.features[locale].map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        {/* biome-ignore lint/a11y/noSvgWithoutTitle: decorative checkmark, feature text follows */}
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden
                          focusable="false"
                          className="mt-0.5 h-4 w-4 shrink-0"
                        >
                          <path
                            d="M5 12.5l4.2 4L19 7.5"
                            stroke={popular ? "#FF9E5E" : "var(--lp-ink)"}
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        {feature}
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
