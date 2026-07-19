import { Check, X } from "lucide-react"
import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"
import SectionHeading from "./SectionHeading"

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
        <SectionHeading eyebrow={t("eyebrow")} title={t("title")} sub={t("sub")} />

        <FadeIn>
          {/* Настоящая <table>: скринридер получает связку
              «возможность → колонка → вердикт», а не плоский поток yes/no. */}
          <div className="overflow-hidden rounded-[22px] border border-[var(--lp-line)] bg-[var(--lp-paper)]">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th scope="col" className="px-5 text-left md:px-6">
                    <span className="sr-only">{t("colFeature")}</span>
                  </th>
                  <th
                    scope="col"
                    className="w-[84px] bg-[var(--lp-ink)]/[0.05] px-3 py-4 text-center text-[0.8rem] font-extrabold uppercase tracking-[0.08em] text-[var(--lp-ink)] md:w-[150px]"
                  >
                    {t("colUs")}
                  </th>
                  <th
                    scope="col"
                    className="w-[120px] px-3 py-4 text-center text-[0.8rem] font-bold uppercase tracking-[0.08em] text-[var(--lp-muted)] md:w-[210px]"
                  >
                    {t("colBot")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row) => (
                  <tr key={row.k} className="border-t border-[var(--lp-line)]">
                    <th
                      scope="row"
                      className="px-5 py-4 text-left text-[0.95rem] font-medium md:px-6"
                    >
                      {t(`rows.${row.k}.label`)}
                    </th>
                    <td className="bg-[var(--lp-ink)]/[0.05] px-3 py-4 text-[var(--lp-ink)]">
                      <span className="flex items-center justify-center">{yes}</span>
                    </td>
                    <td className="px-3 py-4 text-center text-[var(--lp-muted)]">
                      <span className="flex flex-col items-center gap-1">
                        {row.bot === "yes" ? yes : no}
                        {row.bot === "note" && (
                          <span className="text-[0.74rem] leading-tight">
                            {t(`rows.${row.k}.bot`)}
                          </span>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadeIn>
      </div>
    </section>
  )
}
