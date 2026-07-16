# SEO + GEO для маркетингового сайта Replyra.AI

Дата: 2026-07-16
Статус: дизайн согласован устно, спека на ревью
Связано: спеки лендинга/auth/маркетинг-страниц от 2026-07-16

## 1. Цель

Полный технический SEO для всех публичных страниц (лендинг, about,
contacts, blog, privacy, terms) во всех трёх локалях + GEO (generative
engine optimization): сайт должен корректно читаться и цитироваться
поисковиками и AI-ассистентами.

## 2. Текущее состояние (аудит)

- `<html lang="uz">` захардкожен в корневом layout — /ru и /en отдают
  неверный lang.
- Нет hreflang-альтернатив и canonical ни на одной странице.
- Ноль JSON-LD structured data.
- OG: одна uz-строка на весь сайт, нет OG-изображений.
- Sitemap без `alternates.languages`.
- Manifest со старыми тёмными цветами `#07090f`, пустые icons.
- robots.ts не адресует AI-краулеры; нет llms.txt.

## 3. Честный `<html lang>` (перенос корневого layout)

Канонический next-intl паттерн:

- `src/app/[locale]/layout.tsx` становится корневым layout: рендерит
  `<html lang={locale} suppressHydrationWarning>` + `<body>`, шрифты
  (Space Grotesk, Inter, JetBrains Mono, Manrope — импорт без изменений),
  ThemeProvider, NextIntlClientProvider.
- `src/app/layout.tsx` и `src/app/page.tsx` удаляются. Редирект `/` →
  `/uz` выполняет существующий next-intl middleware (`localePrefix:
  "always"`); проверить curl'ом `/` → 307 на `/uz`.
- Metadata-роуты (`robots.ts`, `sitemap.ts`, `manifest.ts`, `icon.svg`)
  остаются в `src/app/` — layout им не нужен.
- Статичный `metadata` из старого корневого layout переезжает в
  `generateMetadata` нового корневого `[locale]/layout.tsx` в
  локализованном виде (см. §4).

## 4. Метаданные: hreflang, canonical, OG

Хелпер в `src/lib/seo.ts`:

```ts
buildPageMetadata({ locale, path, title, description }): Metadata
```

- `metadataBase = new URL("https://replyra.ai")`.
- `alternates.canonical = /{locale}{path}`.
- `alternates.languages = { uz: /uz{path}, ru: /ru{path}, en: /en{path},
  "x-default": /uz{path} }`.
- `openGraph`: title, description, `locale` (`uz_UZ`/`ru_RU`/`en_US`),
  `alternateLocale` (две другие), `siteName: "Replyra.AI"`, `type`
  (`website`, для блог-статей `article`).
- `twitter.card = "summary_large_image"`.
- `robots: { index: true, follow: true }`.

Применение: все 7 публичных страниц (`page.tsx` главной, about,
contacts, blog, blog/[slug], privacy, terms) вызывают
`buildPageMetadata` из своих `generateMetadata`. Title-template
`%s · Replyra.AI` живёт в корневом `[locale]/layout.tsx`.

В messages добавляются недостающие ключи описаний (все 3 локали,
структурный паритет): `about.metaDescription`, `contacts.metaDescription`,
`blogUi.metaDescription`, `legal.privacyDescription`,
`legal.termsDescription`. Существующие `meta.title/description` — для
главной. Блог-статьи берут description из frontmatter `excerpt`.

Auth-страницы (login/signup): canonical + `robots: { index: false }` —
дубли форм в выдаче не нужны.

## 5. JSON-LD structured data

Хелперы в `src/lib/seo.ts` возвращают объекты; рендер — компонент
`src/components/seo/JsonLd.tsx`:

```tsx
<script type="application/ld+json"
  dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
```

Экранирование `<` → `\u003c` обязательно: защищает от `</script>`-
брейкаута, если в строку данных (заголовок статьи, ответ FAQ) попадёт
разметка. Источник данных — наши messages/frontmatter, user input в
JSON-LD не попадает.

Схемы по страницам:

- **Главная**: `Organization` (name Replyra.AI, url, logo `/icon.svg`,
  `sameAs` — t.me-ссылка из `lib/contacts.ts`, `contactPoint` — email
  оттуда же), `WebSite` (name, url, `inLanguage` по локали),
  `SoftwareApplication` (applicationCategory BusinessApplication,
  operatingSystem "Web", `offers` — 3 публичных тарифа из messages:
  Start 0 UZS, Pro 790 000 UZS, Business 2 490 000 UZS,
  `priceCurrency: "UZS"`), `FAQPage` (6 Q/A из `faq.items` текущей
  локали).
- **Блог-статья**: `BlogPosting` (headline, datePublished из frontmatter,
  `inLanguage` из frontmatter `lang`, description = excerpt,
  author/publisher = Organization) + `BreadcrumbList`
  (Главная → Блог → статья, локализованные названия).
- **Контакты**: `ContactPage` + Organization с contactPoint.
- Цены в JSON-LD читаются из messages (единый источник с UI) — парсинг
  «790 000 сум» не делать, завести числовые константы в `lib/seo.ts`
  рядом с ценами messages и комментарием о синхронизации.

## 6. Динамические OG-изображения (next/og)

- `src/app/[locale]/opengraph-image.tsx`: 1200×630, стиль лендинга —
  фон `#FDFCFA`, текст `#181512`, оранжевая точка бренда `#FF9E5E`,
  «Replyra.AI» + tagline локали (из messages `meta.ogTagline`, новый
  ключ ×3 локали). Шрифт Manrope ExtraBold: TTF кладётся в
  `src/lib/og/Manrope-ExtraBold.ttf` (общий для обоих image-роутов) и
  читается через `fetch(new URL(...))`. Наследуется всеми под-роутами
  локали.
- `src/app/[locale]/blog/[slug]/opengraph-image.tsx`: тот же шаблон +
  заголовок статьи (clamp до 3 строк) + «Блог · дата».
- `generateMetadata` ничего про images не указывает — file-convention
  next.js подхватывает автоматически.

## 7. Sitemap v2

- Каждая запись получает `alternates.languages` (uz/ru/en URL).
- `lastModified` блог-статей — из frontmatter `date`; статичные страницы
  — текущая дата билда (как сейчас).

## 8. GEO

- **robots.ts**: `userAgent: "*"` allow `/` + `disallow: ["/app"]`
  (дашборд под auth, в выдаче не нужен; проверить актуальный префикс
  роутов приложения). Явные allow-записи для AI-краулеров: `GPTBot`,
  `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `Claude-Web`,
  `anthropic-ai`, `PerplexityBot`, `Google-Extended`, `CCBot`,
  `meta-externalagent`, `Bytespider`. Политика: разрешаем всех — цель
  GEO, цитируемость в AI-ответах.
- **llms.txt**: route handler `src/app/llms.txt/route.ts`, Content-Type
  `text/plain; charset=utf-8`. Markdown-контент (en, статичный в файле
  роута): H1 Replyra.AI, один абзац «что это», секции Facts (языки
  uz/ru/en, каналы Telegram/Instagram/web widget, тарифы с ценами UZS,
  data residency ЗРУ-547 для Enterprise), Pages (абсолютные ссылки на
  /uz|/ru|/en главную, about, contacts, blog, privacy, terms), Contact
  (email из lib/contacts.ts). Комментарий о ручной синхронизации цен.

## 9. Manifest-фикс

`background_color`/`theme_color` → `#FDFCFA` (светлый лендинг),
`icons: [{ src: "/icon.svg", type: "image/svg+xml", sizes: "any" }]`,
`name`/`description` — оставить en-строки, `start_url: "/uz"`.

## 10. Гейты

- `cd apps/web && bun run build` — все публичные роуты остаются ● SSG.
- curl-проверки на dev: `/` → редирект на `/uz`; head каждой страницы ×
  3 локали содержит canonical, 4 hreflang, og:image, JSON-LD; `<html
  lang>` совпадает с локалью.
- JSON-LD каждой схемы валиден (JSON.parse + визуальная проверка
  структуры по schema.org).
- `/opengraph-image` рендерится для главной и блог-статьи — скриншот
  через chrome-attach, 1200×630, текст не обрезан (все 3 локали).
- `/llms.txt` и `/robots.txt` отдают 200 с ожидаемым контентом.

## 11. Вне скоупа

Новый контент/статьи, Search Console и аналитика, IndexNow/ping,
перф-оптимизация (LCP), OG для страниц приложения, RSS.
