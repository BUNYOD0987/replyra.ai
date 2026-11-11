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
      <div className="max-w-[720px]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em]">
          {t("title")}
        </h1>
        <p className="mt-5 text-[1.12rem] text-muted-foreground">{t("sub")}</p>
      </div>
      {/* Свежая статья — крупной плиткой на две колонки, остальные в три. */}
      <div className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {posts.map((p, i) => (
          <Link
            key={p.slug}
            href={`/blog/${p.slug}`}
            className={`flex h-full flex-col rounded-[20px] border bg-card p-8 transition-colors ${
              i === 0
                ? "border-online/25 bg-online-soft/30 hover:border-online/60 md:col-span-2"
                : "border-border hover:border-foreground/30"
            }`}
          >
            <time dateTime={p.date} className="text-[0.82rem] font-bold text-muted-foreground">
              {fmt.format(new Date(p.date))}
            </time>
            <h2
              className={`mt-3 font-extrabold tracking-[-0.015em] text-foreground ${
                i === 0
                  ? "max-w-[22em] text-[clamp(1.5rem,2.4vw,2rem)] leading-tight"
                  : "text-[1.25rem] leading-snug"
              }`}
            >
              {p.title}
            </h2>
            <p
              className={`mt-3 text-[0.95rem] leading-relaxed text-muted-foreground ${
                i === 0 ? "max-w-[46em]" : ""
              }`}
            >
              {p.excerpt}
            </p>
          </Link>
        ))}
      </div>
    </div>
  )
}
