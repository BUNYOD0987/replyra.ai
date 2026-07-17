import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"
import LandingButton from "./LandingButton"

export default function FinalCta() {
  const t = useTranslations("landing.finalCta")
  return (
    <section className="border-t border-[var(--lp-line)] py-32">
      <FadeIn className="mx-auto flex w-full max-w-[1240px] flex-wrap items-end justify-between gap-10 px-5 md:px-10">
        <div>
          <h2 className="max-w-[14em] text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[30em] text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </div>
        <LandingButton href="/signup" variant="ink" withArrow>
          {t("button")}
        </LandingButton>
      </FadeIn>
    </section>
  )
}
