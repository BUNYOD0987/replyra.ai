import { useTranslations } from "next-intl"

const MARKS: { name: string; d: string; box?: boolean }[] = [
  { name: "Korzinka", d: "M7 12.5l3.2 3L17 9" },
  { name: "Uzum", d: "M8 8v5a4 4 0 0 0 8 0V8", box: true },
  { name: "Payme", d: "M8 16V8h4.5a2.5 2.5 0 0 1 0 5H8" },
  { name: "Click", d: "M15.5 9.5A4 4 0 1 0 15.5 14.5", box: true },
  { name: "Humans", d: "M8 16v-6m0 0a3 3 0 0 1 6 0v6m2-9h.01", box: true },
]

export default function TrustStrip() {
  const t = useTranslations("landing.trust")
  return (
    <section className="border-b border-[var(--lp-line)] py-8">
      <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-7 px-5 md:px-10">
        <small className="text-[0.8rem] font-bold uppercase tracking-[0.14em] text-[var(--lp-muted)]">
          {t("label")}
        </small>
        <div className="flex flex-wrap items-center gap-9">
          {MARKS.map((m) => (
            <span key={m.name} className="inline-flex items-center gap-2 text-[var(--lp-mark)]">
              {/* Decorative checkmark icon — the adjacent text conveys meaning,
                  so this SVG is hidden from assistive tech via aria-hidden. */}
              {/* biome-ignore lint/a11y/noSvgWithoutTitle: decorative, paired with text */}
              <svg viewBox="0 0 24 24" fill="none" aria-hidden focusable="false" className="h-[22px] w-[22px]">
                {m.box ? (
                  <rect
                    x="2"
                    y="2"
                    width="20"
                    height="20"
                    rx="6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                ) : (
                  <circle cx="12" cy="12" r="11" stroke="currentColor" strokeWidth="1.5" />
                )}
                <path
                  d={m.d}
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <b className="text-base font-extrabold">{m.name}</b>
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
