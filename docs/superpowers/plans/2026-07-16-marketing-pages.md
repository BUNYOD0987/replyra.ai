# Marketing Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Пять публичных страниц (/about, /contacts, /blog + /blog/[slug], /privacy, /terms) в дизайн-системе лендинга + колоночный footer (спека `docs/superpowers/specs/2026-07-16-marketing-pages-design.md`).

**Architecture:** Route-группа `(marketing)` с общим layout (`.landing` + LandingNav + LandingFooter). Блог и легал — MDX-файлы в `apps/web/content/`, рендер через `next-mdx-remote/rsc`, loader на fs+gray-matter. Footer расширяется и остаётся общим для лендинга.

**Tech Stack:** Next 16 (App Router, RSC), Tailwind 4, next-intl, next-mdx-remote v5, gray-matter.

## Global Constraints

- Дизайн-токены `--lp-*`, Manrope через `.landing`; easing `cubic-bezier(0.32,0.72,0,1)`.
- Контент-страницы: `pt-36` минимум сверху (fixed nav-пилюля), контейнер `max-w-[1240px] mx-auto px-5 md:px-10`.
- Контакты — только через `apps/web/src/lib/contacts.ts` с комментарием `// mock — заменить на реальные`.
- Легал-файлы начинаются плашкой-черновиком (см. Task 4), без выдуманных юр-реквизитов.
- Никаких window scroll listeners; reveal — существующий `FadeIn`.
- Гейт: `cd apps/web && bun run build`; chrome-attach проверка на :3000.
- Коммиты с трейлером `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

---

### Task 1: Рамка (marketing)-группы + колоночный footer + i18n

**Files:**
- Create: `apps/web/src/app/[locale]/(marketing)/layout.tsx`
- Modify: `apps/web/src/components/landing/LandingFooter.tsx` (полная замена)
- Modify: `apps/web/messages/{ru,uz,en}.json` (footer-ссылки + namespace `about`, `contacts`, `blogUi`, `legal`)

**Interfaces:**
- Produces: layout группы `(marketing)` (обёртка `.landing`+Nav+Footer, у страниц группы свой контент без собственной рамки); `LandingFooter` с колонками; i18n-ключи для Task 2-4 (точный список в Step 2).

- [ ] **Step 1: layout группы**

`apps/web/src/app/[locale]/(marketing)/layout.tsx`:

```tsx
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="landing">
      <LandingNav />
      <main className="mx-auto w-full max-w-[1240px] px-5 pt-36 pb-24 md:px-10">
        {children}
      </main>
      <LandingFooter />
    </div>
  );
}
```

- [ ] **Step 2: i18n**

Во все три локали добавить (ru-значения ниже; uz/en — полные переводы тех же ключей, выполняются в этом же шаге):

```json
"footerNav": {
  "industries": "Отрасли", "pricing": "Цены", "faq": "FAQ",
  "about": "О нас", "contacts": "Контакты", "blog": "Блог",
  "privacy": "Политика конфиденциальности", "terms": "Условия использования"
},
"about": {
  "title": "Сервис на языке клиента — норма, а не роскошь",
  "p1": "Replyra родилась из простого наблюдения: бизнес в Узбекистане говорит с клиентами на трёх языках, а инструменты поддержки — в лучшем случае на одном. Мы делаем ИИ-агентов, для которых узбекский, русский и английский — первый класс, а не «поддерживаемая локаль».",
  "p2": "Наша цель — чтобы каждый магазин, клиника и служба доставки отвечали клиентам мгновенно, вежливо и на родном языке. Без найма ночной смены и без единой строки кода.",
  "f1v": "3 языка", "f1k": "узбекский, русский и английский из коробки",
  "f2v": "24/7", "f2k": "агент отвечает без выходных и праздников",
  "f3v": "15 минут", "f3k": "от регистрации до работающего агента",
  "valuesTitle": "Во что мы верим",
  "v1t": "Язык прежде всего", "v1d": "Естественный узбекский — не перевод с английского. Агент говорит так, как говорят ваши клиенты.",
  "v2t": "Простота без кода", "v2d": "Настроить агента должно быть проще, чем нанять сотрудника. Конструктор вместо программиста.",
  "v3t": "Данные дома", "v3d": "Хранение данных в Узбекистане по ЗРУ-547 — для тех, кому это важно по закону и по совести.",
  "ctaTitle": "Посмотрите, как это работает у вас",
  "ctaButton": "Начать бесплатно"
},
"contacts": {
  "title": "Напишите нам",
  "sub": "Отвечаем быстро: нам помогает наш же агент.",
  "emailLabel": "Email", "emailDesc": "По вопросам продукта, партнёрства и прессы",
  "tgLabel": "Telegram", "tgDesc": "Самый быстрый способ получить ответ",
  "note": "Юридические реквизиты появятся здесь после завершения регистрации компании."
},
"blogUi": {
  "title": "Блог",
  "sub": "Про ИИ-агентов, поддержку клиентов и бизнес в Узбекистане.",
  "back": "← Все статьи"
},
"legal": {
  "privacyTitle": "Политика конфиденциальности",
  "termsTitle": "Условия использования",
  "updated": "Обновлено",
  "draft": "Черновик. Требует проверки юристом перед публикацией."
}
```

Валидация: `python3 -c "import json;[json.load(open(f'apps/web/messages/{l}.json')) for l in ('ru','uz','en')];print('ok')"` + паритет ключей между локалями (рекурсивный diff).

- [ ] **Step 3: LandingFooter — полная замена**

```tsx
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";

const COLS = [
  { title: "product", items: [
    { key: "industries", href: "/#industries" },
    { key: "pricing", href: "/#pricing" },
    { key: "faq", href: "/#faq" },
  ]},
  { title: "company", items: [
    { key: "about", href: "/about" },
    { key: "contacts", href: "/contacts" },
    { key: "blog", href: "/blog" },
  ]},
  { title: "legal", items: [
    { key: "privacy", href: "/privacy" },
    { key: "terms", href: "/terms" },
  ]},
] as const;

export default function LandingFooter() {
  const t = useTranslations("footer");
  const nav = useTranslations("footerNav");
  return (
    <footer className="border-t border-[var(--lp-line)] py-14 text-[0.9rem]">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <div className="grid gap-10 sm:grid-cols-3">
          {COLS.map((col) => (
            <div key={col.title}>
              <div className="text-[0.78rem] font-extrabold uppercase tracking-[0.12em] text-[var(--lp-muted)]">
                {t(col.title)}
              </div>
              <ul className="mt-4 flex flex-col gap-2.5">
                {col.items.map((i) => (
                  <li key={i.key}>
                    <Link href={i.href} className="font-semibold text-[var(--lp-ink)] no-underline transition-opacity duration-300 hover:opacity-60">
                      {nav(i.key)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--lp-line)] pt-6 text-[0.85rem] text-[var(--lp-muted)]">
          <span>© 2026 Replyra.AI</span>
          <span>{t("tagline")}</span>
        </div>
      </div>
    </footer>
  );
}
```

- [ ] **Step 4: Build + визуальная проверка**

`cd apps/web && bun run build` — успех. chrome-attach: низ `/ru` — footer 3 колонки, ссылки ведут на /about и т.д. (страниц ещё нет — 404 ок на этом этапе, проверить только вёрстку footer).

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/[locale]/(marketing)" apps/web/src/components/landing/LandingFooter.tsx apps/web/messages
git commit -m "feat(web): marketing route group frame and columnar footer"
```

---

### Task 2: /about и /contacts

**Files:**
- Create: `apps/web/src/app/[locale]/(marketing)/about/page.tsx`
- Create: `apps/web/src/app/[locale]/(marketing)/contacts/page.tsx`
- Create: `apps/web/src/lib/contacts.ts`

**Interfaces:**
- Consumes: layout группы (Task 1), i18n `about.*`/`contacts.*`, `FadeIn`, `LandingButton`, фото `/landing/retail.jpg`.
- Produces: `CONTACTS = { email: string, telegram: string }` из `lib/contacts.ts` (Task 4-легал может ссылаться).

- [ ] **Step 1: contacts.ts**

```ts
// mock — заменить на реальные контакты перед продакшеном
export const CONTACTS = {
  email: "hello@replyra.ai",
  telegram: "replyra_ai",
} as const;
```

- [ ] **Step 2: about/page.tsx**

```tsx
import Image from "next/image";
import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import FadeIn from "@/components/landing/FadeIn";
import LandingButton from "@/components/landing/LandingButton";

export default function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("about");
  const facts = [
    { v: t("f1v"), k: t("f1k") },
    { v: t("f2v"), k: t("f2k") },
    { v: t("f3v"), k: t("f3k") },
  ];
  const values = [
    { t: t("v1t"), d: t("v1d") },
    { t: t("v2t"), d: t("v2d") },
    { t: t("v3t"), d: t("v3d") },
  ];
  return (
    <div>
      <FadeIn className="max-w-[820px]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em]">{t("title")}</h1>
        <p className="mt-7 text-[1.12rem] leading-relaxed text-[var(--lp-muted)]">{t("p1")}</p>
        <p className="mt-4 text-[1.12rem] leading-relaxed text-[var(--lp-muted)]">{t("p2")}</p>
      </FadeIn>

      <FadeIn className="mt-16">
        <div className="relative aspect-[21/9] overflow-hidden rounded-[22px]">
          <Image src="/landing/retail.jpg" alt="" fill sizes="(max-width:1240px) 100vw, 1160px" className="object-cover" />
        </div>
      </FadeIn>

      <div className="mt-20 grid gap-10 border-t border-[var(--lp-line)] pt-14 md:grid-cols-3 md:gap-0">
        {facts.map((f, i) => (
          <FadeIn key={f.v} delay={i * 0.08}>
            <div className={"md:px-10 " + (i === 0 ? "md:pl-0" : "md:border-l md:border-[var(--lp-line)]")}>
              <div className="text-[2.6rem] font-extrabold tracking-[-0.04em]">{f.v}</div>
              <p className="mt-2 text-[0.95rem] text-[var(--lp-muted)]">{f.k}</p>
            </div>
          </FadeIn>
        ))}
      </div>

      <div className="mt-24">
        <FadeIn><h2 className="text-[clamp(1.9rem,3vw,2.6rem)] font-extrabold tracking-[-0.025em]">{t("valuesTitle")}</h2></FadeIn>
        <div className="mt-10 grid gap-10 md:grid-cols-3 md:gap-0">
          {values.map((v, i) => (
            <FadeIn key={v.t} delay={i * 0.08}>
              <div className={"md:px-10 " + (i === 0 ? "md:pl-0" : "md:border-l md:border-[var(--lp-line)]")}>
                <h3 className="text-[1.15rem] font-extrabold">{v.t}</h3>
                <p className="mt-2.5 text-[0.95rem] text-[var(--lp-muted)]">{v.d}</p>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>

      <FadeIn className="mt-24 flex flex-wrap items-end justify-between gap-8 border-t border-[var(--lp-line)] pt-14">
        <h2 className="max-w-[16em] text-[clamp(1.9rem,3vw,2.6rem)] font-extrabold leading-[1.1] tracking-[-0.025em]">{t("ctaTitle")}</h2>
        <LandingButton href="/signup" variant="ink" withArrow>{t("ctaButton")}</LandingButton>
      </FadeIn>
    </div>
  );
}
```

- [ ] **Step 3: contacts/page.tsx**

```tsx
import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import FadeIn from "@/components/landing/FadeIn";
import { CONTACTS } from "@/lib/contacts";

export default function ContactsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("contacts");
  const channels = [
    { label: t("emailLabel"), desc: t("emailDesc"), value: CONTACTS.email, href: `mailto:${CONTACTS.email}` },
    { label: t("tgLabel"), desc: t("tgDesc"), value: `@${CONTACTS.telegram}`, href: `https://t.me/${CONTACTS.telegram}` },
  ];
  return (
    <div>
      <FadeIn className="max-w-[720px]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em]">{t("title")}</h1>
        <p className="mt-5 text-[1.12rem] text-[var(--lp-muted)]">{t("sub")}</p>
      </FadeIn>
      <div className="mt-14 grid gap-5 md:grid-cols-2">
        {channels.map((c, i) => (
          <FadeIn key={c.label} delay={i * 0.08}>
            <a href={c.href} className="block rounded-[22px] border border-[var(--lp-line)] bg-white p-8 no-underline transition-all duration-500 ease-[var(--lp-ease)] hover:-translate-y-1.5 hover:shadow-[0_24px_50px_-30px_rgba(40,28,16,0.3)]">
              <div className="text-[0.78rem] font-extrabold uppercase tracking-[0.12em] text-[var(--lp-muted)]">{c.label}</div>
              <div className="mt-3 text-[1.5rem] font-extrabold tracking-[-0.02em] text-[var(--lp-ink)]">{c.value}</div>
              <p className="mt-2 text-[0.95rem] text-[var(--lp-muted)]">{c.desc}</p>
            </a>
          </FadeIn>
        ))}
      </div>
      <FadeIn className="mt-10">
        <p className="text-[0.9rem] text-[var(--lp-muted)]">{t("note")}</p>
      </FadeIn>
    </div>
  );
}
```

- [ ] **Step 4: Build + визуальная проверка**

`bun run build`; chrome-attach: /ru/about (манифест, фото, 3+3 hairline-сетки, CTA), /ru/contacts (2 карточки, hover), 1440 и 390.

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/[locale]/(marketing)" apps/web/src/lib/contacts.ts
git commit -m "feat(web): about and contacts pages"
```

---

### Task 3: Блог — MDX-инфраструктура, 2 поста, index и страница поста

**Files:**
- Modify: `apps/web/package.json` (deps)
- Create: `apps/web/content/blog/agent-na-uzbekskom.mdx`, `apps/web/content/blog/rutina-podderzhki.mdx`
- Create: `apps/web/src/lib/blog.ts`
- Create: `apps/web/src/app/[locale]/(marketing)/blog/page.tsx`
- Create: `apps/web/src/app/[locale]/(marketing)/blog/[slug]/page.tsx`

**Interfaces:**
- Produces: `getPosts(): PostMeta[]` где `PostMeta = { slug, title, date, excerpt }` (sorted date desc); `getPost(slug): { meta: PostMeta, content: string } | null`. Task 4 переиспользует MDX-рендер-подход.

- [ ] **Step 1: Зависимости**

```bash
cd apps/web && bun add next-mdx-remote@^5 gray-matter@^4
```

- [ ] **Step 2: Посты**

`content/blog/agent-na-uzbekskom.mdx` — frontmatter `title: "Зачем бизнесу агент, говорящий на узбекском"`, `date: "2026-07-10"`, `excerpt: "Клиенты пишут на том языке, на котором думают. Почему ответ на «неродном» языке стоит вам продаж."`, `lang: "ru"`. Тело: 450-650 слов, структура: почему язык = доверие → что теряет бизнес, отвечающий только по-русски → как работает мультиязычный агент (уместно упомянуть продукт 1-2 раза, без рекламной воды) → короткий вывод. Заголовки h2, спокойный экспертный тон, без «Elevate/революция», без декоративных тире.

`content/blog/rutina-podderzhki.mdx` — frontmatter `title: "Как ИИ-агент забирает рутину поддержки"`, `date: "2026-07-14"`, `excerpt: "Статусы заказов, часы работы, наличие — 80% вопросов повторяются. Что если их вообще не видеть?"`, `lang: "ru"`. Тело: 450-650 слов: типовые повторяющиеся вопросы → цена ручных ответов (время, ночные смены, выгорание) → сценарий с агентом (знания + каналы + эскалация человеку) → с чего начать. Тот же тон.

- [ ] **Step 3: lib/blog.ts**

```ts
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const BLOG_DIR = path.join(process.cwd(), "content", "blog");

export type PostMeta = {
  slug: string;
  title: string;
  date: string;
  excerpt: string;
};

export function getPosts(): PostMeta[] {
  return fs
    .readdirSync(BLOG_DIR)
    .filter((f) => f.endsWith(".mdx"))
    .map((f) => {
      const slug = f.replace(/\.mdx$/, "");
      const { data } = matter(fs.readFileSync(path.join(BLOG_DIR, f), "utf8"));
      return { slug, title: data.title as string, date: data.date as string, excerpt: data.excerpt as string };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getPost(slug: string): { meta: PostMeta; content: string } | null {
  const file = path.join(BLOG_DIR, `${slug}.mdx`);
  if (!/^[a-z0-9-]+$/.test(slug) || !fs.existsSync(file)) return null;
  const { data, content } = matter(fs.readFileSync(file, "utf8"));
  return {
    meta: { slug, title: data.title as string, date: data.date as string, excerpt: data.excerpt as string },
    content,
  };
}
```

- [ ] **Step 4: blog/page.tsx**

```tsx
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import FadeIn from "@/components/landing/FadeIn";
import { getPosts } from "@/lib/blog";

export default async function BlogIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("blogUi");
  const posts = getPosts();
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" });
  return (
    <div>
      <FadeIn className="max-w-[720px]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] font-extrabold leading-[1.06] tracking-[-0.03em]">{t("title")}</h1>
        <p className="mt-5 text-[1.12rem] text-[var(--lp-muted)]">{t("sub")}</p>
      </FadeIn>
      <div className="mt-14 grid gap-5 md:grid-cols-2">
        {posts.map((p, i) => (
          <FadeIn key={p.slug} delay={i * 0.06}>
            <Link href={`/blog/${p.slug}`} className="flex h-full flex-col rounded-[22px] border border-[var(--lp-line)] bg-white p-8 no-underline transition-all duration-500 ease-[var(--lp-ease)] hover:-translate-y-1.5 hover:shadow-[0_24px_50px_-30px_rgba(40,28,16,0.3)]">
              <time className="text-[0.82rem] font-bold text-[var(--lp-muted)]">{fmt.format(new Date(p.date))}</time>
              <h2 className="mt-3 text-[1.35rem] font-extrabold leading-snug tracking-[-0.015em] text-[var(--lp-ink)]">{p.title}</h2>
              <p className="mt-3 text-[0.95rem] leading-relaxed text-[var(--lp-muted)]">{p.excerpt}</p>
            </Link>
          </FadeIn>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: blog/[slug]/page.tsx**

```tsx
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MDXRemote } from "next-mdx-remote/rsc";
import { Link } from "@/i18n/routing";
import { routing } from "@/i18n/routing";
import { getPost, getPosts } from "@/lib/blog";

export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    getPosts().map((p) => ({ locale, slug: p.slug })),
  );
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { slug } = await params;
  const post = getPost(slug);
  return post ? { title: post.meta.title, description: post.meta.excerpt } : {};
}

export default async function BlogPost({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const post = getPost(slug);
  if (!post) notFound();
  const t = await getTranslations("blogUi");
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" });
  return (
    <article className="mx-auto max-w-[68ch]">
      <Link href="/blog" className="text-[0.9rem] font-bold text-[var(--lp-muted)] no-underline hover:text-[var(--lp-ink)]">{t("back")}</Link>
      <time className="mt-8 block text-[0.85rem] font-bold text-[var(--lp-muted)]">{fmt.format(new Date(post.meta.date))}</time>
      <h1 className="mt-3 text-[clamp(2rem,3.6vw,2.9rem)] font-extrabold leading-[1.1] tracking-[-0.025em]">{post.meta.title}</h1>
      <div className="prose-landing mt-10">
        <MDXRemote source={post.content} />
      </div>
    </article>
  );
}
```

И в `globals.css` (в конец, рядом с `.landing`):

```css
/* Типографика статей блога и легал-страниц */
.prose-landing { font-size: 1.02rem; line-height: 1.75; color: var(--lp-ink); }
.prose-landing h2 { margin: 2.2em 0 0.7em; font-size: 1.45rem; font-weight: 800; letter-spacing: -0.02em; }
.prose-landing h3 { margin: 1.8em 0 0.6em; font-size: 1.15rem; font-weight: 800; }
.prose-landing p { margin: 0 0 1.1em; }
.prose-landing ul, .prose-landing ol { margin: 0 0 1.1em; padding-left: 1.4em; }
.prose-landing li { margin-bottom: 0.4em; }
.prose-landing a { color: var(--lp-ink); font-weight: 700; text-decoration: none; border-bottom: 1.5px solid var(--lp-accent); }
.prose-landing strong { font-weight: 800; }
```

- [ ] **Step 6: Build + визуальная проверка**

`bun run build` — маршруты `/[locale]/blog` и `/[locale]/blog/[slug]` (SSG, 2 slug × 3 локали). chrome-attach: /ru/blog (2 карточки), клик в пост (prose-типографика, «← Все статьи» работает), 390.

- [ ] **Step 7: Commit**

```bash
git add apps/web/package.json bun.lock apps/web/content/blog apps/web/src/lib/blog.ts "apps/web/src/app/[locale]/(marketing)/blog" apps/web/src/app/globals.css
git commit -m "feat(web): mdx blog with two launch posts"
```

---

### Task 4: Privacy и Terms + sitemap

**Files:**
- Create: `apps/web/content/legal/privacy.{ru,uz,en}.mdx`, `apps/web/content/legal/terms.{ru,uz,en}.mdx`
- Create: `apps/web/src/lib/legal.ts`
- Create: `apps/web/src/components/landing/LegalArticle.tsx`
- Create: `apps/web/src/app/[locale]/(marketing)/privacy/page.tsx`, `.../terms/page.tsx`
- Modify: `apps/web/src/app/sitemap.ts`

**Interfaces:**
- Consumes: `.prose-landing` (Task 3), `MDXRemote`, i18n `legal.*` (Task 1).
- Produces: `getLegal(doc: "privacy"|"terms", locale: string): { updated: string, content: string }` (fallback на ru при отсутствии локали).

- [ ] **Step 1: Тексты (6 файлов)**

Frontmatter каждого: `updated: "2026-07-16"`. Русские оригиналы пишутся полностью, разделы:

privacy.ru.mdx — h2-разделы: 1. Какие данные мы собираем (аккаунт: имя/email/пароль-хэш; данные агентов: загруженные знания, диалоги клиентов; технические: логи, cookies). 2. Зачем (работа сервиса, биллинг Click/Payme, улучшение качества ответов). 3. Где хранятся (серверы; для тарифа Enterprise — в Узбекистане согласно ЗРУ-547 «О персональных данных»). 4. Кому передаём (платёжные провайдеры, мессенджер-платформы по подключённым каналам; не продаём третьим лицам). 5. Cookies (сессионная авторизация, настройки локали). 6. Ваши права (доступ, исправление, удаление аккаунта и данных, экспорт). 7. Контакты (email из lib/contacts.ts прописать текстом hello@replyra.ai с пометкой-комментарием в mdx `{/* sync with lib/contacts.ts */}`). Объём 500-800 слов, ясный язык без канцелярита.

terms.ru.mdx — h2-разделы: 1. О сервисе (SaaS-платформа ИИ-агентов). 2. Аккаунт (достоверность данных, ответственность за доступ). 3. Тарифы и оплата (подписка, Click/Payme, изменение тарифов с уведомлением). 4. Допустимое использование (запрет спама, незаконного контента, выдачи агента за человека в регулируемых сферах). 5. Контент и данные (ваши знания — ваши; лицензия нам только на обработку для работы сервиса). 6. Доступность (стремимся к 99%+, без гарантий SLA на бесплатном тарифе). 7. Ответственность (ограничение суммой подписки за месяц). 8. Изменения условий. 9. Право (законодательство Республики Узбекистан). Объём 500-800 слов.

uz/en — полные переводы соответствующих ru-файлов (не сокращённые пересказы).

Каждый файл сразу после frontmatter начинается блоком:

```mdx
<div className="legal-draft">Черновик. Требует проверки юристом перед публикацией.</div>
```

(в uz/en — переведённая фраза; CSS-класс один).

- [ ] **Step 2: lib/legal.ts**

```ts
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const LEGAL_DIR = path.join(process.cwd(), "content", "legal");

export function getLegal(doc: "privacy" | "terms", locale: string): { updated: string; content: string } {
  const tryFile = path.join(LEGAL_DIR, `${doc}.${locale}.mdx`);
  const file = fs.existsSync(tryFile) ? tryFile : path.join(LEGAL_DIR, `${doc}.ru.mdx`);
  const { data, content } = matter(fs.readFileSync(file, "utf8"));
  return { updated: data.updated as string, content };
}
```

- [ ] **Step 3: LegalArticle + страницы**

`LegalArticle.tsx`:

```tsx
import { MDXRemote } from "next-mdx-remote/rsc";
import { getTranslations } from "next-intl/server";
import { getLegal } from "@/lib/legal";

export default async function LegalArticle({
  doc, locale, titleKey,
}: { doc: "privacy" | "terms"; locale: string; titleKey: "privacyTitle" | "termsTitle" }) {
  const t = await getTranslations("legal");
  const { updated, content } = getLegal(doc, locale);
  const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" });
  return (
    <article className="mx-auto max-w-[72ch]">
      <h1 className="text-[clamp(2rem,3.6vw,2.9rem)] font-extrabold leading-[1.1] tracking-[-0.025em]">{t(titleKey)}</h1>
      <p className="mt-3 text-[0.9rem] font-bold text-[var(--lp-muted)]">{t("updated")}: {fmt.format(new Date(updated))}</p>
      <div className="prose-landing mt-10">
        <MDXRemote source={content} />
      </div>
    </article>
  );
}
```

Страницы (обе одинаковой формы; terms — c `doc="terms"`, `titleKey="termsTitle"`):

```tsx
import { setRequestLocale } from "next-intl/server";
import LegalArticle from "@/components/landing/LegalArticle";

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalArticle doc="privacy" locale={locale} titleKey="privacyTitle" />;
}
```

CSS плашки в globals.css (рядом с .prose-landing):

```css
.legal-draft {
  margin-bottom: 2rem; border: 1px solid rgba(196,69,58,.35); border-radius: 14px;
  background: rgba(196,69,58,.07); padding: 12px 18px;
  font-weight: 700; font-size: .92rem; color: #A93226;
}
```

(Спека упоминала sticky-оглавление на lg+ — в v1 опускаем осознанно: длина документов ~700 слов, оглавление не окупается; отметить в отчёте как принятое упрощение.)

- [ ] **Step 4: sitemap.ts — полная замена return**

```ts
import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getPosts } from "@/lib/blog";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://replyra.ai";
  const now = new Date();
  const staticPaths = ["", "/about", "/contacts", "/blog", "/privacy", "/terms"];
  const blogPaths = getPosts().map((p) => `/blog/${p.slug}`);

  return routing.locales.flatMap((locale) =>
    [...staticPaths, ...blogPaths].map((p) => ({
      url: `${base}/${locale}${p}`,
      lastModified: now,
      changeFrequency: p === "" ? ("weekly" as const) : ("monthly" as const),
      priority: p === "" ? (locale === routing.defaultLocale ? 1 : 0.8) : 0.6,
    })),
  );
}
```

- [ ] **Step 5: Build + визуальная проверка**

`bun run build`; chrome-attach: /ru/privacy и /ru/terms (плашка-черновик, дата, prose), /uz/privacy (uz-текст), 390.

- [ ] **Step 6: Commit**

```bash
git add apps/web/content/legal apps/web/src/lib/legal.ts apps/web/src/components/landing/LegalArticle.tsx "apps/web/src/app/[locale]/(marketing)" apps/web/src/app/sitemap.ts apps/web/src/app/globals.css
git commit -m "feat(web): privacy and terms draft pages, sitemap update"
```

---

### Task 5: Визуальная QA (контроллер)

- [ ] **Step 1:** chrome-attach проходка всех 6 маршрутов (about/contacts/blog/blog-post/privacy/terms) на ru, 1440 + 390; footer-ссылки с лендинга кликом; uz/en выборочно (about + privacy).
- [ ] **Step 2:** Проверить: nav-пилюля читаема на светлых страницах, pt-36 не даёт пилюле накрыть h1, sitemap в build-выводе.
- [ ] **Step 3:** Правки + commit `polish(web): marketing pages QA fixes`.

## Self-Review

- Spec coverage: §2→T1, §3→T2, §4→T2, §5→T3, §6→T4, §7→T1, §8→T1, §9→T4(sitemap)+T5. Оглавление легала — осознанно опущено, отражено в T4 Step 3. Пробелов нет.
- Placeholders: контент постов/легала задан обязательными структурами и объёмами (авторская проза — задача имплементера), код полный.
- Types: `PostMeta`, `getPosts/getPost`, `getLegal`, `CONTACTS` согласованы между задачами.
