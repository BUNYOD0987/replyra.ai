import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"

/**
 * The anti-scripted-bot wedge (Д4#2): the same customer question side by side —
 * a menu-driven bot dead-ends, Replyra answers from the merchant's documents
 * with a source. Names no competitor; the demo makes the point.
 *
 * Static by design (the live demo already sits in the hero): both "chats" are
 * SSR text, so the section costs nothing and reads instantly.
 */
export default function RagVsScripts() {
  const t = useTranslations("landing.rag")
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

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Сценарный бот: тупик */}
          <FadeIn>
            <article className="flex h-full flex-col rounded-[22px] border border-[var(--lp-line)] bg-[var(--lp-paper)] p-7">
              <h3 className="text-[0.85rem] font-extrabold uppercase tracking-[0.1em] text-[var(--lp-muted)]">
                {t("scripted.label")}
              </h3>
              <div className="mt-5 flex flex-col gap-3">
                <p className="ml-auto w-fit max-w-[85%] rounded-[14px] rounded-br-[5px] bg-[var(--lp-ink)]/8 px-4 py-2.5 text-[0.95rem]">
                  {t("question")}
                </p>
                <div className="w-fit max-w-[85%] rounded-[14px] rounded-bl-[5px] border border-[var(--lp-line)] px-4 py-2.5 text-[0.95rem] text-[var(--lp-muted)]">
                  {t("scripted.reply")}
                  <span className="mt-2.5 flex flex-wrap gap-1.5">
                    {(["m1", "m2", "m3"] as const).map((k) => (
                      <span
                        key={k}
                        className="rounded-full border border-[var(--lp-line)] px-3 py-1 text-[0.78rem]"
                      >
                        {t(`scripted.${k}`)}
                      </span>
                    ))}
                  </span>
                </div>
                <p className="text-[0.82rem] text-[var(--lp-muted)]">{t("scripted.verdict")}</p>
              </div>
            </article>
          </FadeIn>

          {/* Replyra: ответ из документов */}
          <FadeIn delay={0.08}>
            <article className="flex h-full flex-col rounded-[22px] border border-[var(--lp-pop-border)] bg-[var(--lp-pop-bg)] p-7 text-[var(--lp-pop-fg)] shadow-[0_30px_60px_-30px_rgba(24,21,18,0.5)]">
              <h3 className="flex items-center gap-2 text-[0.85rem] font-extrabold uppercase tracking-[0.1em]">
                <span className="h-2 w-2 rounded-full bg-[#7ED09B]" aria-hidden />
                {t("grounded.label")}
              </h3>
              <div className="mt-5 flex flex-col gap-3">
                <p className="ml-auto w-fit max-w-[85%] rounded-[14px] rounded-br-[5px] bg-[var(--lp-pop-fg)]/12 px-4 py-2.5 text-[0.95rem]">
                  {t("question")}
                </p>
                <div className="w-fit max-w-[88%] rounded-[14px] rounded-bl-[5px] border border-[var(--lp-pop-fg)]/20 bg-[var(--lp-pop-fg)]/6 px-4 py-2.5 text-[0.95rem]">
                  {t("grounded.reply")}
                  <span className="mt-2.5 block">
                    <span className="rounded-full border border-[var(--lp-pop-fg)]/25 bg-[var(--lp-pop-fg)]/10 px-2.5 py-0.5 text-[0.72rem] font-semibold opacity-80">
                      {t("grounded.source")}
                    </span>
                  </span>
                </div>
                <p className="text-[0.82rem] text-[var(--lp-pop-fg)]/60">{t("grounded.verdict")}</p>
              </div>
            </article>
          </FadeIn>
        </div>
      </div>
    </section>
  )
}
