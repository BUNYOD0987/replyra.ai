import { Check, X } from "lucide-react"
import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"

/**
 * Честная capability-таблица против типичного сценарного бота (Д6#3).
 * Ни одного выдуманного числа, конкурент не назван; r6 намеренно «оба ✓» —
 * таблица, где у соперника всё ✗, читается как реклама, а не сравнение.
 */
const ROWS = [
  { k: "r1", bot: "note" },
  { k: "r2", bot: "note" },
  { k: "r3", bot: "note" },
  { k: "r4", bot: "no" },
  { k: "r5", bot: "note" },
  { k: "r6", bot: "yes" },
] as const

export default function CompareTable() {
  const t = useTranslations("landing.compare")

  const yes = (
    <>
      <Check className="h-5 w-5 shrink-0" aria-hidden strokeWidth={2.4} />
      <span className="sr-only">{t("yes")}</span>
    </>
  )
  const no = (
    <>
      <X className="h-5 w-5 shrink-0 opacity-45" aria-hidden strokeWidth={2.2} />
      <span className="sr-only">{t("no")}</span>
    </>
  )

  return (
    <section className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[640px]">
          <p className="mb-3 text-[0.8rem] font-extrabold uppercase tracking-[0.14em] text-[var(--lp-mark)]">
            {t("eyebrow")}
          </p>
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">
            {t("title")}
          </h2>
          <p className="mt-4 text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </FadeIn>

        <FadeIn>
          <div className="overflow-hidden rounded-[22px] border border-[var(--lp-line)] bg-[var(--lp-paper)]">
            {/* Шапка */}
            <div className="grid grid-cols-[minmax(0,1fr)_84px_120px] items-center md:grid-cols-[minmax(0,1fr)_150px_210px]">
              <span aria-hidden />
              <span className="bg-[var(--lp-ink)]/[0.05] px-3 py-4 text-center text-[0.8rem] font-extrabold uppercase tracking-[0.08em] text-[var(--lp-ink)]">
                {t("colUs")}
              </span>
              <span className="px-3 py-4 text-center text-[0.8rem] font-bold uppercase tracking-[0.08em] text-[var(--lp-muted)]">
                {t("colBot")}
              </span>
            </div>

            {ROWS.map((row) => (
              <div
                key={row.k}
                className="grid grid-cols-[minmax(0,1fr)_84px_120px] items-center border-t border-[var(--lp-line)] md:grid-cols-[minmax(0,1fr)_150px_210px]"
              >
                <span className="px-5 py-4 text-[0.95rem] font-medium md:px-6">
                  {t(`rows.${row.k}.label`)}
                </span>
                <span className="flex h-full items-center justify-center self-stretch bg-[var(--lp-ink)]/[0.05] px-3 py-4 text-[var(--lp-ink)]">
                  {yes}
                </span>
                <span className="flex flex-col items-center gap-1 px-3 py-4 text-center text-[var(--lp-muted)]">
                  {row.bot === "yes" ? yes : no}
                  {row.bot === "note" && (
                    <span className="text-[0.74rem] leading-tight">{t(`rows.${row.k}.bot`)}</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </FadeIn>
      </div>
    </section>
  )
}
