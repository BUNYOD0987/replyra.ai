import FadeIn from "@/components/landing/FadeIn"
import { Link } from "@/i18n/routing"
import { getPosts } from "@/lib/blog"
import { buildPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "blogUi" })
  return buildPageMetadata({
    locale,
    path: "/blog",
    title: t("title"),
    description: t("metaDescription"),
  })
}

export default async function BlogIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("blogUi")
  const posts = getPosts(locale)
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" })
  return (
    <div>
      <FadeIn className="max-w-[720px]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em]">
          {t("title")}
        </h1>
        <p className="mt-5 text-[1.12rem] text-[var(--lp-muted)]">{t("sub")}</p>
      </FadeIn>
      <div className="mt-14 grid gap-5 md:grid-cols-2">
        {posts.map((p, i) => (
          <FadeIn key={p.slug} delay={i * 0.06}>
            <Link
              href={`/blog/${p.slug}`}
              className="flex h-full flex-col rounded-[22px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-8 no-underline transition-all duration-500 ease-[var(--lp-ease)] hover:-translate-y-1.5 hover:shadow-[0_24px_50px_-30px_rgba(40,28,16,0.3)]"
            >
              <time dateTime={p.date} className="text-[0.82rem] font-bold text-[var(--lp-muted)]">
                {fmt.format(new Date(p.date))}
              </time>
              <h2 className="mt-3 text-[1.35rem] font-extrabold leading-snug tracking-[-0.015em] text-[var(--lp-ink)]">
                {p.title}
              </h2>
              <p className="mt-3 text-[0.95rem] leading-relaxed text-[var(--lp-muted)]">
                {p.excerpt}
              </p>
            </Link>
          </FadeIn>
        ))}
      </div>
    </div>
  )
}
