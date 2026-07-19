import FadeIn from "./FadeIn"

/** Единый заголовок лендинг-секции: eyebrow + h2 + подзаголовок.
 *  Тип-рампа живёт здесь одна (была скопирована в RagVsScripts и CompareTable). */
export default function SectionHeading({
  eyebrow,
  title,
  sub,
}: {
  eyebrow: string
  title: string
  sub: string
}) {
  return (
    <FadeIn className="mb-14 max-w-[640px]">
      <p className="mb-3 text-[0.8rem] font-extrabold uppercase tracking-[0.14em] text-[var(--lp-mark)]">
        {eyebrow}
      </p>
      <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">
        {title}
      </h2>
      <p className="mt-4 text-[1.08rem] text-[var(--lp-muted)]">{sub}</p>
    </FadeIn>
  )
}
