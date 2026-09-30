import fs from "node:fs"
import path from "node:path"
import matter from "gray-matter"

const BLOG_DIR = path.join(process.cwd(), "content", "blog")

/** Язык, на котором статьи написаны изначально. На него откатываемся, когда
 *  перевода ещё нет: пустой блог хуже статьи на другом языке. */
const FALLBACK_LANG = "ru"

export type PostMeta = {
  slug: string
  title: string
  /** Короткий заголовок для вкладки и выдачи — если title длиннее ~50 знаков:
   *  с приставкой « · Replyra.AI» длинный title обрезался в выдаче вместе с
   *  брендом. На странице (h1, JSON-LD, превью) остаётся полный title. */
  seoTitle?: string
  date: string
  excerpt: string
  /** Язык ТЕКСТА статьи. Может не совпадать с локалью страницы — тогда
   *  интерфейс честно помечает, что перевода пока нет. */
  lang: string
}

/**
 * Файлы называются `<slug>.<lang>.mdx`.
 *
 * Раньше статья лежала как `<slug>.mdx` и отдавалась во ВСЕ локали разом:
 * узбек заходил на /uz/blog и видел русские заголовки, английская версия
 * статьи тоже была русской — включая заголовок вкладки. Для продукта, который
 * продаёт «узбекский как родной», блог и есть то место, где это обещание
 * проверяют первым.
 */
function parseFileName(file: string): { slug: string; lang: string } | null {
  const m = file.match(/^([a-z0-9-]+)\.([a-z]{2})\.mdx$/)
  if (m) return { slug: m[1], lang: m[2] }
  // Имя без языка — исходник на языке по умолчанию.
  const legacy = file.match(/^([a-z0-9-]+)\.mdx$/)
  return legacy ? { slug: legacy[1], lang: FALLBACK_LANG } : null
}

/** Все файлы, сгруппированные по slug: slug → (язык → имя файла). */
function index(): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>()
  for (const file of fs.readdirSync(BLOG_DIR)) {
    const parsed = parseFileName(file)
    if (!parsed) continue
    const byLang = out.get(parsed.slug) ?? new Map<string, string>()
    byLang.set(parsed.lang, file)
    out.set(parsed.slug, byLang)
  }
  return out
}

function read(file: string, slug: string, lang: string) {
  const { data, content } = matter(fs.readFileSync(path.join(BLOG_DIR, file), "utf8"))
  const meta: PostMeta = {
    slug,
    title: data.title as string,
    ...(data.seoTitle ? { seoTitle: data.seoTitle as string } : {}),
    date: data.date as string,
    excerpt: data.excerpt as string,
    lang: (data.lang as string) ?? lang,
  }
  return { meta, content }
}

/** Статьи для локали: перевод, если он есть, иначе исходник. */
export function getPosts(locale: string = FALLBACK_LANG): PostMeta[] {
  const posts: PostMeta[] = []
  for (const [slug, byLang] of index()) {
    const lang = byLang.has(locale) ? locale : FALLBACK_LANG
    const file = byLang.get(lang)
    if (!file) continue
    posts.push(read(file, slug, lang).meta)
  }
  return posts.sort((a, b) => (a.date < b.date ? 1 : -1))
}

export function getPost(
  slug: string,
  locale: string = FALLBACK_LANG,
): { meta: PostMeta; content: string } | null {
  if (!/^[a-z0-9-]+$/.test(slug)) return null
  const byLang = index().get(slug)
  if (!byLang) return null
  const lang = byLang.has(locale) ? locale : FALLBACK_LANG
  const file = byLang.get(lang)
  return file ? read(file, slug, lang) : null
}
