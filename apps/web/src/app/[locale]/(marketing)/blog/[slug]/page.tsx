import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MDXRemote } from "next-mdx-remote/rsc";
import { Link } from "@/i18n/routing";
import { routing } from "@/i18n/routing";
import { getPost, getPosts } from "@/lib/blog";
import { buildPageMetadata, orgJsonLd, blogPostingJsonLd, breadcrumbJsonLd, SITE_URL, SITE_NAME } from "@/lib/seo";
import JsonLd from "@/components/seo/JsonLd";

export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    getPosts().map((p) => ({ locale, slug: p.slug })),
  );
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const post = getPost(slug);
  if (!post) return {};
  return buildPageMetadata({
    locale,
    path: `/blog/${slug}`,
    title: post.meta.title,
    description: post.meta.excerpt,
    ogType: "article",
    ogImage: `https://linza.uz/${locale}/blog/${slug}/opengraph-image`,
  });
}

export default async function BlogPost({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const post = getPost(slug);
  if (!post) notFound();
  const t = await getTranslations("blogUi");
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" });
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
  ];
  return (
    <article className="max-w-[68ch]">
      <JsonLd data={jsonLd} />
      <Link href="/blog" className="text-[0.9rem] font-bold text-[var(--lp-muted)] no-underline hover:text-[var(--lp-ink)]">{t("back")}</Link>
      <time dateTime={post.meta.date} className="mt-8 block text-[0.85rem] font-bold text-[var(--lp-muted)]">{fmt.format(new Date(post.meta.date))}</time>
      <h1 className="mt-3 text-[clamp(2rem,3.6vw,2.9rem)] font-extrabold leading-[1.1] tracking-[-0.025em]">{post.meta.title}</h1>
      <div className="prose-landing mt-10">
        <MDXRemote source={post.content} />
      </div>
    </article>
  );
}
