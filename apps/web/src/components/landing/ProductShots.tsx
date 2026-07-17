import { useTranslations } from "next-intl"
import Image from "next/image"
import FadeIn from "./FadeIn"

const SHOTS = [
  { key: "studio", img: "/landing/product/studio.png", big: true },
  { key: "knowledge", img: "/landing/product/knowledge.png", big: false },
  { key: "channels", img: "/landing/product/channels.png", big: false },
] as const

export default function ProductShots() {
  const t = useTranslations("landing.product")
  return (
    <section id="product" className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[620px]">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">
            {t("title")}
          </h2>
          <p className="mt-4 text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </FadeIn>
        <div className="grid gap-5 md:grid-cols-2">
          {SHOTS.map((s, i) => (
            <FadeIn key={s.key} delay={i * 0.08} className={s.big ? "md:col-span-2" : ""}>
              <figure className="overflow-hidden rounded-[22px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-1.5 shadow-[0_20px_50px_-30px_rgba(40,28,16,0.3)]">
                <div
                  className={`relative w-full overflow-hidden rounded-2xl ${s.big ? "aspect-[2/1]" : "aspect-[8/5]"}`}
                >
                  <Image
                    src={s.img}
                    alt={t(s.key)}
                    fill
                    sizes="(max-width:768px) 100vw, 50vw"
                    className="object-cover object-top"
                  />
                </div>
                <figcaption className="px-4 py-3.5 text-[0.92rem] font-semibold text-[var(--lp-muted)]">
                  {t(s.key)}
                </figcaption>
              </figure>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  )
}
