import { expect, test } from "bun:test"
import { getPosts } from "./blog"

/**
 * Заголовок вкладки статьи — `<seoTitle ?? title> · Replyra.AI` (шаблон из
 * [locale]/layout.tsx). QA 30.09: у 17 из 21 статьи он был длиннее 65 знаков,
 * и в выдаче обрезался вместе с брендом. Длинному title нужен seoTitle.
 */
const TITLE_MAX = 65
const EXCERPT_MAX = 160

test("заголовок статьи в выдаче помещается вместе с брендом", () => {
  for (const locale of ["uz", "ru", "en"]) {
    for (const p of getPosts(locale)) {
      const full = `${p.seoTitle ?? p.title} · Replyra.AI`
      expect({ post: `${locale}/${p.slug}`, len: [...full].length <= TITLE_MAX }).toEqual({
        post: `${locale}/${p.slug}`,
        len: true,
      })
    }
  }
})

test("описание статьи не длиннее того, что показывает выдача", () => {
  for (const locale of ["uz", "ru", "en"]) {
    for (const p of getPosts(locale)) {
      expect({ post: `${locale}/${p.slug}`, ok: [...p.excerpt].length <= EXCERPT_MAX }).toEqual({
        post: `${locale}/${p.slug}`,
        ok: true,
      })
    }
  }
})
