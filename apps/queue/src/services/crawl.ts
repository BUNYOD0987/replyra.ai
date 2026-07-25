import { safeFetch } from "@replyra/shared"

/**
 * Read a whole website into the knowledge base from one link.
 *
 * The single biggest thing standing between a new customer and a working bot
 * is assembling the knowledge base. Most businesses already wrote everything
 * down — on their own site — and asking them to re-upload it as documents is
 * asking them to do the work twice. One URL, and the agent knows the business.
 *
 * Bounded on every axis, because this fetches whatever a stranger typed:
 * same-origin only, a page cap, a depth cap, a total-text cap, and a wall
 * clock. Every request still goes through safeFetch, so the SSRF guard,
 * redirect re-validation and body cap apply to each page, not just the first.
 */

const MAX_PAGES = 30
const MAX_DEPTH = 2
const MAX_TOTAL_CHARS = 400_000
const MAX_WALL_MS = 90_000
const MIN_PAGE_CHARS = 12

/** Paths that are never business content and only waste the page budget. */
const SKIP = /\.(png|jpe?g|gif|svg|webp|ico|css|js|mjs|woff2?|ttf|zip|mp4|mp3|avi|exe)($|\?)/i
const SKIP_PATH = /\/(wp-admin|wp-json|admin|login|signin|cart|checkout|feed|rss)(\/|$)/i

export type CrawlResult = {
  text: string
  pages: number
  visited: string[]
}

/** Turn one HTML document into readable text, minus the furniture. */
export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|header|footer)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** Same-origin links only — a crawl that wanders off-site is a crawl of the
 *  internet, and none of it is the customer's business. */
/**
 * @param base   URL СТРАНИЦЫ, из которой извлекаются ссылки — от него
 *               разрешаются относительные пути.
 * @param origin Origin стартового URL: за его пределы краул не выходит.
 *
 * base и origin разделены не случайно. Раньше базой всегда передавался
 * стартовый URL, и на глубине от единицы относительные ссылки разрешались
 * неправильно: со страницы /blog/post-1 ссылка «post-2» превращалась в
 * /post-2 вместо /blog/post-2. Краул читал 404-страницы и индексировал их
 * как содержимое сайта.
 */
export function extractLinks(html: string, base: URL, origin = base.origin): string[] {
  const out: string[] = []
  // Capture the whole href and let the URL parser drop the fragment below.
  // Excluding "#" from the pattern instead skipped such links entirely — and
  // on plenty of sites the whole navigation is anchors, so the crawl would
  // read the landing page and stop.
  for (const m of html.matchAll(/<a\s[^>]*href\s*=\s*["']([^"']+)["']/gi)) {
    const href = m[1]?.trim()
    if (!href || href.startsWith("#")) continue
    if (href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:"))
      continue
    let u: URL
    try {
      u = new URL(href, base)
    } catch {
      continue
    }
    if (u.origin !== origin) continue
    if (SKIP.test(u.pathname) || SKIP_PATH.test(u.pathname)) continue
    u.hash = ""
    out.push(u.toString())
  }
  return out
}

export async function crawlSite(startUrl: string): Promise<CrawlResult> {
  const start = new URL(startUrl)
  const deadline = Date.now() + MAX_WALL_MS

  const seen = new Set<string>([start.toString()])
  const queue: Array<{ url: string; depth: number }> = [{ url: start.toString(), depth: 0 }]
  const parts: string[] = []
  const visited: string[] = []
  let total = 0

  while (queue.length > 0 && visited.length < MAX_PAGES && Date.now() < deadline) {
    const next = queue.shift()
    if (!next) break

    let html: string
    try {
      const buf = await safeFetch(next.url)
      html = new TextDecoder().decode(buf)
    } catch {
      // One unreachable page must not abort the whole import — a site with a
      // single broken link would otherwise yield nothing at all.
      continue
    }

    const text = htmlToText(html)
    // Low on purpose. The threshold is only meant to skip pages that are pure
    // navigation with no content; at 40 characters it was quietly dropping
    // real pages — "Контакты: +998 71 200-00-15" is 27 characters and is
    // exactly the kind of page customers ask about most.
    if (text.length > MIN_PAGE_CHARS) {
      // Keep the page URL with its text: the agent can then say where a fact
      // came from, and the owner can go fix that page.
      const block = `## ${next.url}\n${text}`
      parts.push(block)
      total += block.length
      visited.push(next.url)
    }
    if (total >= MAX_TOTAL_CHARS) break

    if (next.depth < MAX_DEPTH) {
      for (const link of extractLinks(html, new URL(next.url), start.origin)) {
        if (seen.has(link)) continue
        seen.add(link)
        queue.push({ url: link, depth: next.depth + 1 })
      }
    }
  }

  return { text: parts.join("\n\n").slice(0, MAX_TOTAL_CHARS), pages: visited.length, visited }
}

export const CRAWL_LIMITS = { MAX_PAGES, MAX_DEPTH, MAX_TOTAL_CHARS, MAX_WALL_MS, MIN_PAGE_CHARS }
