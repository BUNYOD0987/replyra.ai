import { useTranslations } from "next-intl"
import Image from "next/image"
import FadeIn from "./FadeIn"

const CARDS = [
  { key: "retail", img: "/landing/retail.jpg" },
  { key: "delivery", img: "/landing/delivery.jpg" },
  { key: "services", img: "/landing/services.jpg" },
] as const

export default function Industries() {
  const t = useTranslations("landing.industries")
  return (
    <section id="industries" className="py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[620px]">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">
            {t("title")}
          </h2>
          <p className="mt-4 max-w-[36em] text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </FadeIn>
        <div className="grid gap-5 md:grid-cols-3">
          {CARDS.map((c, i) => (
            <FadeIn key={c.key} delay={i * 0.08}>
              <article className="group relative isolate flex h-[430px] flex-col justify-end overflow-hidden rounded-[22px] p-6 text-white transition-all duration-700 ease-[var(--lp-ease)] hover:-translate-y-2 hover:shadow-[0_30px_60px_-24px_rgba(40,28,16,0.35)]">
                <Image
                  src={c.img}
                  alt={t(`${c.key}.title`)}
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="-z-20 object-cover transition-transform duration-1000 ease-[var(--lp-ease)] group-hover:scale-105"
                />
                <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(18,12,6,0.84),rgba(18,12,6,0.06)_55%)]" />
                <div className="pointer-events-none absolute inset-0 rounded-[22px] border border-white/18" />
                <h3 className="text-[1.35rem] font-extrabold tracking-[-0.01em]">
                  {t(`${c.key}.title`)}
                </h3>
                <p className="mt-2 text-[0.93rem] leading-normal text-white/84">
                  {t(`${c.key}.desc`)}
                </p>
                <div className="mt-3.5 rounded-[14px] border border-white/20 bg-white/13 p-3 text-[0.86rem] leading-snug shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md">
                  <b className="mb-1 block text-[0.7rem] font-bold uppercase tracking-[0.1em] opacity-65">
                    {t("agentLabel")}
                  </b>
                  {t(`${c.key}.chip`)}
                </div>
              </article>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  )
}
