import JsonLd from "@/components/seo/JsonLd"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { routing } from "@/i18n/routing"
import { getPost, getPosts } from "@/lib/blog"
import {
  SITE_NAME,
  SITE_URL,
  blogPostingJsonLd,
  breadcrumbJsonLd,
  buildPageMetadata,
  orgJsonLd,
} from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { MDXRemote } from "next-mdx-remote/rsc"
import { notFound, permanentRedirect } from "next/navigation"
import remarkGfm from "remark-gfm"

export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    getPosts(locale).map((p) => ({ locale, slug: p.slug })),
  )
}

export async function generateMetadata({
  params,
}: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params
  const post = getPost(slug, locale)
  if (!post) return {}
  return buildPageMetadata({
    locale,
    path: `/blog/${slug}`,
    title: post.meta.seoTitle ?? post.meta.title,
    description: post.meta.excerpt,
    ogType: "article",
    ogImage: `${SITE_URL}/${locale}/blog/${slug}/opengraph-image`,
  })
}

export default async function BlogPost({
  params,
}: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params
  setRequestLocale(locale)
  const post = getPost(slug, locale)
  if (!post) {
    // /en/blog/Skolko-Stoit-Chat-Bot — адрес статьи с заглавными (так его
    // набирают руками и пишут в постах). Статья есть — ведём на её адрес, а не
    // в 404. Выдуманные slug сюда не доходят: их раньше отсекает
    // lib/not-found-rewrites.ts.
    const lower = slug.toLowerCase()
    if (lower !== slug && getPost(lower, locale)) permanentRedirect(`/${locale}/blog/${lower}`)
    notFound()
  }
  const t = await getTranslations("blogUi")
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" })
  const jsonLd = [
    orgJsonLd(),
    blogPostingJsonLd({
      locale,
      slug,
      title: post.meta.title,
      excerpt: post.meta.excerpt,
      date: post.meta.date,
      inLanguage: post.meta.lang ?? "ru",
    }),
    breadcrumbJsonLd([
      { name: SITE_NAME, url: `${SITE_URL}/${locale}` },
      { name: t("title"), url: `${SITE_URL}/${locale}/blog` },
      { name: post.meta.title, url: `${SITE_URL}/${locale}/blog/${slug}` },
    ]),
  ]
  return (
    <article className="mx-auto max-w-[72ch]">
      <JsonLd data={jsonLd} />
      {/* py-3 при -my-3: цель касания 44 px без сдвига вёрстки. */}
      <Link
        href="/blog"
        className="-my-3 inline-block py-3 text-[15px] font-bold text-link hover:underline"
      >
        {t("back")}
      </Link>
      <time
        dateTime={post.meta.date}
        className="mt-8 block text-[0.85rem] font-bold text-muted-foreground"
      >
        {fmt.format(new Date(post.meta.date))}
      </time>
      <h1 className="mt-3 text-[clamp(2rem,3.6vw,2.9rem)] font-extrabold leading-[1.1] tracking-[-0.025em]">
        {post.meta.title}
      </h1>
      <div className="prose-landing mt-10">
        <MDXRemote source={post.content} options={{ mdxOptions: { remarkPlugins: [remarkGfm] } }} />
      </div>
      {/* Блог — главный вход из поиска, а дойти из статьи до демо и тарифов
          можно было только через шапку: сами статьи ссылаются на «демо-чат»
          и «страницу тарифов» текстом. Регистрацию блок не зовёт — кнопки
          тарифов сами знают, открыта ли она (StartLink). */}
      <aside className="mt-14 flex flex-col gap-5 rounded-[22px] border border-border bg-card p-6 lg:p-8">
        <div className="flex flex-col gap-2">
          <h2 className="text-[1.45rem] font-extrabold leading-tight tracking-[-0.02em]">
            {t("ctaTitle")}
          </h2>
          <p className="text-[0.98rem] leading-relaxed text-muted-foreground">{t("ctaSub")}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/#demo">{t("ctaDemo")}</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/#pricing">{t("ctaPricing")}</Link>
          </Button>
        </div>
      </aside>
    </article>
  )
}
