# Landing «Human + Overlay» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Заменить 13-секционный лендинг Replyra.AI на новый 10-блочный в направлении «Human + Overlay» (спека `docs/superpowers/specs/2026-07-16-landing-human-overlay-redesign-design.md`).

**Architecture:** Новые компоненты в `apps/web/src/components/landing/` (изолированы от app-темы), scoped-токены `.landing` в globals.css, шрифт Manrope через next/font, фото локально в `public/landing/`. Старые секции и их i18n-ключи удаляются в финальной задаче.

**Tech Stack:** Next 16 App Router, Tailwind 4, framer-motion, next-intl, next/image.

## Global Constraints

- Палитра: `--lp-paper:#FDFCFA; --lp-ink:#181512; --lp-muted:#6E675E; --lp-line:#E9E4DC; --lp-glass:rgba(40,31,22,.52); --lp-accent:#FF9E5E`.
- Easing везде: `cubic-bezier(0.32,0.72,0,1)` (`--lp-ease`).
- Шрифт лендинга: Manrope (400–800), subsets `["latin","cyrillic"]`.
- Запрещено: `window.addEventListener("scroll")`, div-фейки скриншотов, серифы, декоративные тире в новых строках, чистый `#000`/`#fff`.
- Все анимации уважают `useReducedMotion`.
- Гейт каждой задачи: `bun run build` (из корня: `bun run build --filter=@replyra/web` или в `apps/web`) проходит.
- Визуальный гейт: скриншот через chrome-attach на 1440px (и 390px в финале). Dev-сервер: `cd apps/web && bun dev` (порт 3000).
- Коммит после каждой задачи.

---

### Task 1: Фундамент — шрифт, токены, фото, базовые компоненты

**Files:**
- Modify: `apps/web/src/app/layout.tsx` (добавить Manrope)
- Modify: `apps/web/src/app/globals.css` (scoped-блок `.landing`)
- Create: `apps/web/public/landing/` (4 фото)
- Create: `apps/web/src/components/landing/LandingButton.tsx`
- Create: `apps/web/src/components/landing/FadeIn.tsx`

**Interfaces:**
- Produces: `LandingButton({ href, variant: "white"|"ink"|"glass"|"ghost", withArrow?, className?, children })`; `FadeIn({ children, delay?, className? })`; CSS-переменные `--lp-*`; класс `.landing`.

- [ ] **Step 1: Скачать фото**

```bash
mkdir -p apps/web/public/landing
curl -sL "https://images.unsplash.com/photo-1556740738-b6a63e27c4df?auto=format&fit=crop&w=2400&q=80" -o apps/web/public/landing/hero.jpg
curl -sL "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=75" -o apps/web/public/landing/retail.jpg
curl -sL "https://images.unsplash.com/photo-1526367790999-0150786686a2?auto=format&fit=crop&w=1200&q=75" -o apps/web/public/landing/delivery.jpg
curl -sL "https://images.unsplash.com/photo-1521737604893-d14cc237f11d?auto=format&fit=crop&w=1200&q=75" -o apps/web/public/landing/services.jpg
ls -la apps/web/public/landing/   # все 4 файла > 100KB
```

- [ ] **Step 2: Manrope в root layout**

В `apps/web/src/app/layout.tsx` к существующим импортам шрифтов добавить:

```tsx
import { Space_Grotesk, Inter, JetBrains_Mono, Manrope } from "next/font/google";

const landing = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-landing",
  display: "swap",
});
```

И добавить `landing.variable` в className `<body>` рядом с остальными `*.variable`.

- [ ] **Step 3: Scoped-токены в globals.css**

Добавить в конец `apps/web/src/app/globals.css`:

```css
/* ── Landing «Human + Overlay» — scoped tokens ── */
.landing {
  --lp-paper: #FDFCFA;
  --lp-ink: #181512;
  --lp-muted: #6E675E;
  --lp-line: #E9E4DC;
  --lp-glass: rgba(40, 31, 22, 0.52);
  --lp-accent: #FF9E5E;
  --lp-ease: cubic-bezier(0.32, 0.72, 0, 1);
  font-family: var(--font-landing), ui-sans-serif, system-ui, sans-serif;
  background: var(--lp-paper);
  color: var(--lp-ink);
}
.landing ::selection { background: var(--lp-ink); color: var(--lp-paper); }
```

- [ ] **Step 4: LandingButton**

`apps/web/src/components/landing/LandingButton.tsx`:

```tsx
import { Link } from "@/i18n/routing";
import { cn } from "@/lib/utils";

const VARIANTS = {
  white: "bg-white text-[var(--lp-ink)] hover:shadow-[0_10px_30px_rgba(0,0,0,0.28)]",
  ink: "bg-[var(--lp-ink)] text-[var(--lp-paper)] hover:shadow-[0_14px_40px_-10px_rgba(24,21,18,0.5)]",
  glass:
    "bg-white/12 text-white border border-white/22 backdrop-blur-md hover:bg-white/22",
  ghost: "text-[var(--lp-ink)] hover:opacity-70",
} as const;

const ICON_BG = {
  white: "bg-black/7 text-[var(--lp-ink)]",
  ink: "bg-white/14 text-[var(--lp-paper)]",
  glass: "bg-white/14 text-white",
  ghost: "",
} as const;

type Props = {
  href: string;
  variant?: keyof typeof VARIANTS;
  withArrow?: boolean;
  className?: string;
  children: React.ReactNode;
};

export default function LandingButton({
  href,
  variant = "ink",
  withArrow = false,
  className,
  children,
}: Props) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center gap-2.5 rounded-full text-[0.95rem] font-bold no-underline",
        "transition-all duration-500 ease-[var(--lp-ease)] active:scale-[0.98]",
        withArrow ? "py-2 pl-6 pr-2" : "px-6 py-3",
        VARIANTS[variant],
        className,
      )}
    >
      {children}
      {withArrow && (
        <span
          className={cn(
            "flex h-[34px] w-[34px] items-center justify-center rounded-full",
            "transition-transform duration-500 ease-[var(--lp-ease)]",
            "group-hover:-translate-y-px group-hover:translate-x-0.5 group-hover:scale-105",
            ICON_BG[variant],
          )}
        >
          →
        </span>
      )}
    </Link>
  );
}
```

- [ ] **Step 5: FadeIn**

`apps/web/src/components/landing/FadeIn.tsx`:

```tsx
"use client";

import { motion, useReducedMotion } from "framer-motion";

type Props = {
  children: React.ReactNode;
  delay?: number;
  className?: string;
};

export default function FadeIn({ children, delay = 0, className }: Props) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.9, delay, ease: [0.32, 0.72, 0, 1] }}
    >
      {children}
    </motion.div>
  );
}
```

- [ ] **Step 6: Build**

Run: `cd apps/web && bun run build`
Expected: успех, без ошибок типов.

- [ ] **Step 7: Commit**

```bash
git add apps/web/public/landing apps/web/src/app/layout.tsx apps/web/src/app/globals.css apps/web/src/components/landing
git commit -m "feat(web): landing foundation - Manrope, lp tokens, photos, base components"
```

---

### Task 2: i18n — namespace `landing` во всех локалях

**Files:**
- Modify: `apps/web/messages/ru.json`, `apps/web/messages/uz.json`, `apps/web/messages/en.json`

**Interfaces:**
- Produces: ключи `landing.nav.*`, `landing.hero.*`, `landing.trust.*`, `landing.industries.*`, `landing.how.*`, `landing.product.*`, `landing.metrics.*`, `landing.finalCta.*` (Pricing/FAQ переиспользуют существующие `pricing.*`/`faq.*`).

- [ ] **Step 1: Добавить в `ru.json` (корневой ключ `landing`)**

```json
"landing": {
  "nav": { "product": "Продукт", "industries": "Отрасли", "pricing": "Цены", "faq": "FAQ", "login": "Войти", "cta": "Начать" },
  "hero": {
    "title1": "Лучший сервис.",
    "title2": "На языке клиента.",
    "sub": "Replyra отвечает вашим клиентам в Telegram, Instagram и на сайте. На узбекском, русском и английском. Мгновенно, 24/7.",
    "ctaPrimary": "Начать бесплатно",
    "ctaSecondary": "Смотреть демо",
    "chatUserMeta": "Клиент · 21:47",
    "chatUser": "Ertaga soat nechada ochilasizlar? Buyurtmani olib ketmoqchiman",
    "agentName": "Replyra Agent",
    "chatAgent": "Ertaga 9:00 dan ochigmiz! Buyurtmangiz №4821 tayyor. Qulay vaqtni tanlang:",
    "slot1": "9:00", "slot2": "11:30", "slot3": "14:00",
    "imageAlt": "Продавщица принимает оплату на кассе"
  },
  "trust": { "label": "Работаем с командами" },
  "industries": {
    "title": "Один агент. Тысячи разговоров в вашей отрасли",
    "sub": "Replyra берёт рутину на себя в ритейле, доставке и услугах, а людям оставляет главное.",
    "agentLabel": "Агент отвечает",
    "retail": { "title": "Магазины и e-commerce", "desc": "Статусы заказов, наличие, возвраты. Без очереди из сообщений.", "chip": "Ha, XL o‘lchami bor. Yetkazib berish ertaga." },
    "delivery": { "title": "Еда и курьерские службы", "desc": "Приём заказов и трекинг курьера прямо в чате.", "chip": "Курьер будет через 12 минут. Ссылка для отслеживания →" },
    "services": { "title": "Клиники, салоны, образование", "desc": "Запись, перенос, напоминания. Календарь заполняется сам.", "chip": "Ertaga 11:30 bo‘sh. Yozib qo‘yaymi?" }
  },
  "how": {
    "title": "Три шага до работающего агента",
    "sub": "От регистрации до первого ответа клиенту быстрее, чем сварить плов.",
    "s1t": "Загрузите знания", "s1d": "Прайс, FAQ, каталог файлом или ссылкой. Агент выучит всё за минуты.",
    "s2t": "Настройте характер", "s2d": "Тон, языки, правила эскалации на оператора. Без единой строки кода.",
    "s3t": "Подключите каналы", "s3d": "Telegram, Instagram, сайт. Агент отвечает везде и сразу, 24/7."
  },
  "product": {
    "title": "Внутри: студия, знания, каналы",
    "sub": "Всё, что нужно для запуска и контроля агента, в одном интерфейсе.",
    "studio": "Prompt Studio: характер и правила агента",
    "knowledge": "База знаний: документы и каталоги",
    "channels": "Каналы: Telegram, Instagram, виджет"
  },
  "metrics": {
    "m1v": "99,2%", "m1k": "вопросов агент закрывает без оператора",
    "m2v": "<1 сек", "m2k": "среднее время первого ответа клиенту",
    "m3v": "3 языка", "m3k": "узбекский, русский и английский из коробки"
  },
  "finalCta": {
    "title": "Ваши клиенты уже пишут. Пусть Replyra ответит",
    "sub": "Запуск за 15 минут. Карта не нужна, отмена в любой момент.",
    "button": "Начать бесплатно"
  }
}
```

- [ ] **Step 2: `uz.json` — тот же контур, узбекские значения**

```json
"landing": {
  "nav": { "product": "Mahsulot", "industries": "Sohalar", "pricing": "Narxlar", "faq": "FAQ", "login": "Kirish", "cta": "Boshlash" },
  "hero": {
    "title1": "Eng yaxshi xizmat.",
    "title2": "Mijoz tilida.",
    "sub": "Replyra mijozlaringizga Telegram, Instagram va saytda javob beradi. O‘zbek, rus va ingliz tillarida. Bir zumda, 24/7.",
    "ctaPrimary": "Bepul boshlash",
    "ctaSecondary": "Demoni ko‘rish",
    "chatUserMeta": "Mijoz · 21:47",
    "chatUser": "Ertaga soat nechada ochilasizlar? Buyurtmani olib ketmoqchiman",
    "agentName": "Replyra Agent",
    "chatAgent": "Ertaga 9:00 dan ochigmiz! Buyurtmangiz №4821 tayyor. Qulay vaqtni tanlang:",
    "slot1": "9:00", "slot2": "11:30", "slot3": "14:00",
    "imageAlt": "Sotuvchi kassada to‘lov qabul qilmoqda"
  },
  "trust": { "label": "Biz bilan ishlaydigan jamoalar" },
  "industries": {
    "title": "Bitta agent. Sohangizdagi minglab suhbatlar",
    "sub": "Replyra ritel, yetkazib berish va xizmatlarda odatiy ishlarni o‘z zimmasiga oladi.",
    "agentLabel": "Agent javob beradi",
    "retail": { "title": "Do‘konlar va e-commerce", "desc": "Buyurtma holati, mavjudlik, qaytarish. Xabarlar navbatisiz.", "chip": "Ha, XL o‘lchami bor. Yetkazib berish ertaga." },
    "delivery": { "title": "Ovqat va kuryer xizmatlari", "desc": "Buyurtma qabul qilish va kuryerni kuzatish chatning o‘zida.", "chip": "Kuryer 12 daqiqada yetib boradi. Kuzatish havolasi →" },
    "services": { "title": "Klinikalar, salonlar, ta’lim", "desc": "Yozilish, ko‘chirish, eslatmalar. Kalendar o‘zi to‘ladi.", "chip": "Ertaga 11:30 bo‘sh. Yozib qo‘yaymi?" }
  },
  "how": {
    "title": "Ishlaydigan agentgacha uch qadam",
    "sub": "Ro‘yxatdan o‘tishdan mijozga birinchi javobgacha palov pishirishdan tezroq.",
    "s1t": "Bilimlarni yuklang", "s1d": "Narxlar, FAQ, katalog fayl yoki havola orqali. Agent bir necha daqiqada o‘rganadi.",
    "s2t": "Xarakterni sozlang", "s2d": "Ohang, tillar, operatorga o‘tkazish qoidalari. Bir qator kodsiz.",
    "s3t": "Kanallarni ulang", "s3d": "Telegram, Instagram, sayt. Agent hamma joyda birdan javob beradi, 24/7."
  },
  "product": {
    "title": "Ichkarida: studiya, bilimlar, kanallar",
    "sub": "Agentni ishga tushirish va nazorat qilish uchun hamma narsa bitta interfeysda.",
    "studio": "Prompt Studio: agent xarakteri va qoidalari",
    "knowledge": "Bilimlar bazasi: hujjatlar va kataloglar",
    "channels": "Kanallar: Telegram, Instagram, vidjet"
  },
  "metrics": {
    "m1v": "99,2%", "m1k": "savollarni agent operatorsiz yopadi",
    "m2v": "<1 son", "m2k": "mijozga birinchi javobning o‘rtacha vaqti",
    "m3v": "3 til", "m3k": "o‘zbek, rus va ingliz tillari qutidan tashqari"
  },
  "finalCta": {
    "title": "Mijozlaringiz allaqachon yozmoqda. Replyra javob bersin",
    "sub": "15 daqiqada ishga tushirish. Karta kerak emas, istalgan payt bekor qilish.",
    "button": "Bepul boshlash"
  }
}
```

(В uz `"m2v"` исправить на `"<1 s"` — «son» ошибка, сек = «s».)

- [ ] **Step 3: `en.json`**

```json
"landing": {
  "nav": { "product": "Product", "industries": "Industries", "pricing": "Pricing", "faq": "FAQ", "login": "Log in", "cta": "Get started" },
  "hero": {
    "title1": "Better service.",
    "title2": "In your customer's language.",
    "sub": "Replyra answers your customers on Telegram, Instagram and your website. In Uzbek, Russian and English. Instantly, 24/7.",
    "ctaPrimary": "Start for free",
    "ctaSecondary": "Watch demo",
    "chatUserMeta": "Customer · 21:47",
    "chatUser": "Ertaga soat nechada ochilasizlar? Buyurtmani olib ketmoqchiman",
    "agentName": "Replyra Agent",
    "chatAgent": "Ertaga 9:00 dan ochigmiz! Buyurtmangiz №4821 tayyor. Qulay vaqtni tanlang:",
    "slot1": "9:00", "slot2": "11:30", "slot3": "14:00",
    "imageAlt": "Shop assistant taking a payment at the till"
  },
  "trust": { "label": "Trusted by teams at" },
  "industries": {
    "title": "One agent. Thousands of conversations in your industry",
    "sub": "Replyra handles the routine in retail, delivery and services, leaving people the work that matters.",
    "agentLabel": "Agent replies",
    "retail": { "title": "Stores and e-commerce", "desc": "Order status, stock, returns. No message backlog.", "chip": "Ha, XL o‘lchami bor. Yetkazib berish ertaga." },
    "delivery": { "title": "Food and courier services", "desc": "Order intake and courier tracking right in the chat.", "chip": "Courier arrives in 12 minutes. Tracking link →" },
    "services": { "title": "Clinics, salons, education", "desc": "Booking, rescheduling, reminders. The calendar fills itself.", "chip": "Ertaga 11:30 bo‘sh. Yozib qo‘yaymi?" }
  },
  "how": {
    "title": "Three steps to a working agent",
    "sub": "From sign-up to the first customer reply, faster than cooking plov.",
    "s1t": "Upload your knowledge", "s1d": "Price list, FAQ, catalog as a file or link. The agent learns it in minutes.",
    "s2t": "Shape its character", "s2d": "Tone, languages, operator escalation rules. Not a single line of code.",
    "s3t": "Connect channels", "s3d": "Telegram, Instagram, website. The agent replies everywhere at once, 24/7."
  },
  "product": {
    "title": "Inside: studio, knowledge, channels",
    "sub": "Everything you need to launch and control the agent, in one interface.",
    "studio": "Prompt Studio: the agent's character and rules",
    "knowledge": "Knowledge base: documents and catalogs",
    "channels": "Channels: Telegram, Instagram, widget"
  },
  "metrics": {
    "m1v": "99.2%", "m1k": "of questions closed by the agent without an operator",
    "m2v": "<1 sec", "m2k": "average time to first reply",
    "m3v": "3 languages", "m3k": "Uzbek, Russian and English out of the box"
  },
  "finalCta": {
    "title": "Your customers are already texting. Let Replyra answer",
    "sub": "Launch in 15 minutes. No card needed, cancel anytime.",
    "button": "Start for free"
  }
}
```

- [ ] **Step 4: Валидация JSON**

Run: `python3 -c "import json;[json.load(open(f'apps/web/messages/{l}.json')) for l in ('ru','uz','en')];print('ok')"`
Expected: `ok`

- [ ] **Step 5: Commit**

```bash
git add apps/web/messages
git commit -m "feat(web): landing i18n namespace for uz/ru/en"
```

---

### Task 3: LandingNav — плавающая стеклянная пилюля

**Files:**
- Create: `apps/web/src/components/landing/LandingNav.tsx`

**Interfaces:**
- Consumes: `landing.nav.*`, `LocaleSwitcher` (`@/components/layout/LocaleSwitcher`).
- Produces: `LandingNav()` — default export, без пропсов.

- [ ] **Step 1: Компонент**

```tsx
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import LocaleSwitcher from "@/components/layout/LocaleSwitcher";
import LandingButton from "./LandingButton";

const ITEMS = [
  { key: "product", href: "/#product" },
  { key: "industries", href: "/#industries" },
  { key: "pricing", href: "/#pricing" },
  { key: "faq", href: "/#faq" },
] as const;

export default function LandingNav() {
  const t = useTranslations("landing.nav");
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[22px] z-40 flex justify-center">
      <div
        className="pointer-events-auto flex items-center gap-6 rounded-full border border-white/16 py-2.5 pl-6 pr-3"
        style={{
          background: "rgba(24,19,14,0.42)",
          backdropFilter: "blur(20px) saturate(150%)",
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.12), 0 12px 40px -12px rgba(0,0,0,0.35)",
        }}
      >
        <Link href="/" className="flex items-center gap-2 text-[1.1rem] font-extrabold tracking-tight text-white no-underline">
          <span className="h-2 w-2 rounded-full bg-[var(--lp-accent)]" />
          Replyra
        </Link>
        <nav className="hidden items-center gap-5 text-[0.9rem] font-semibold md:flex">
          {ITEMS.map((i) => (
            <Link key={i.key} href={i.href} className="text-white/80 no-underline transition-colors duration-300 hover:text-white">
              {t(i.key)}
            </Link>
          ))}
        </nav>
        <div className="hidden md:block"><LocaleSwitcher /></div>
        <LandingButton href="/signup" variant="white" withArrow>
          {t("cta")}
        </LandingButton>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Build**

Run: `cd apps/web && bun run build` — успех. (Компонент ещё не подключён к странице, это нормально.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/landing/LandingNav.tsx
git commit -m "feat(web): landing floating pill nav"
```

---

### Task 4: Hero — фото + стеклянный оверлей-чат

**Files:**
- Create: `apps/web/src/components/landing/Hero.tsx`

**Interfaces:**
- Consumes: `landing.hero.*`, `LandingButton`, `/landing/hero.jpg`.
- Produces: `Hero()` — default export.

- [ ] **Step 1: Компонент**

```tsx
"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { motion, useReducedMotion } from "framer-motion";
import LandingButton from "./LandingButton";

const EASE = [0.32, 0.72, 0, 1] as const;

function Rise({ children, delay, className }: { children: React.ReactNode; delay: number; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 26, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 1.1, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

export default function Hero() {
  const t = useTranslations("landing.hero");
  return (
    <header className="relative flex min-h-[100dvh] items-end overflow-hidden text-white">
      <div className="absolute inset-0 -z-20">
        <Image src="/landing/hero.jpg" alt={t("imageAlt")} fill priority sizes="100vw" className="object-cover object-[center_30%]" />
      </div>
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(20,14,8,0.8)_0%,rgba(20,14,8,0.22)_48%,rgba(20,14,8,0.38)_100%)]" />

      <div className="mx-auto w-full max-w-[1240px] px-5 pb-[84px] pt-[140px] md:px-10">
        <div className="grid items-end gap-14 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <Rise delay={0.15}>
              <h1 className="text-[clamp(3rem,5.2vw,5rem)] font-extrabold leading-[1.02] tracking-[-0.03em] [text-shadow:0_2px_30px_rgba(0,0,0,0.3)]">
                {t("title1")}
                <br />
                {t("title2")}
              </h1>
            </Rise>
            <Rise delay={0.3}>
              <p className="mt-5 max-w-[27em] text-[1.15rem] font-medium text-white/88">{t("sub")}</p>
            </Rise>
            <Rise delay={0.45} className="mt-8 flex flex-wrap gap-3.5">
              <LandingButton href="/signup" variant="white" withArrow>{t("ctaPrimary")}</LandingButton>
              <LandingButton href="/#product" variant="glass">{t("ctaSecondary")}</LandingButton>
            </Rise>
          </div>

          <div className="flex flex-col items-start gap-3.5 lg:items-end">
            <Rise delay={0.7}>
              <div className="rounded-3xl border border-white/14 bg-white/8 p-1.5 backdrop-blur-sm">
                <div className="w-[290px] rounded-[18px] bg-white/90 p-5 text-[var(--lp-ink)] shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_30px_80px_-20px_rgba(0,0,0,0.45)]">
                  <small className="mb-1.5 block text-[0.72rem] font-bold opacity-60">{t("chatUserMeta")}</small>
                  <p className="text-[0.95rem] leading-normal">{t("chatUser")}</p>
                </div>
              </div>
            </Rise>
            <Rise delay={0.95}>
              <div className="rounded-3xl border border-white/14 bg-white/8 p-1.5 backdrop-blur-sm">
                <div className="w-[330px] rounded-[18px] border border-white/14 bg-[var(--lp-glass)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_30px_80px_-20px_rgba(0,0,0,0.45)] backdrop-blur-xl">
                  <div className="mb-2.5 flex items-center gap-2.5 text-[0.9rem] font-bold">
                    <span className="h-2 w-2 rounded-full bg-[#7ED09B]" />
                    {t("agentName")}
                  </div>
                  <p className="text-[0.95rem] leading-normal">{t("chatAgent")}</p>
                  <div className="mt-3.5 flex gap-2">
                    {(["slot1", "slot2", "slot3"] as const).map((s, i) => (
                      <span
                        key={s}
                        className={
                          "flex-1 cursor-pointer rounded-[10px] border border-white/28 py-2 text-center text-[0.85rem] font-bold transition-all duration-500 ease-[var(--lp-ease)] hover:bg-white hover:text-[var(--lp-ink)]" +
                          (i === 1 ? " bg-white text-[var(--lp-ink)]" : "")
                        }
                      >
                        {t(s)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </Rise>
          </div>
        </div>
      </div>
    </header>
  );
}
```

- [ ] **Step 2: Build**

Run: `cd apps/web && bun run build` — успех.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/landing/Hero.tsx
git commit -m "feat(web): landing hero with photo and glass agent overlay"
```

---

### Task 5: TrustStrip, Industries, HowSteps

**Files:**
- Create: `apps/web/src/components/landing/TrustStrip.tsx`
- Create: `apps/web/src/components/landing/Industries.tsx`
- Create: `apps/web/src/components/landing/HowSteps.tsx`

**Interfaces:**
- Consumes: `landing.trust.*`, `landing.industries.*`, `landing.how.*`, `FadeIn`, фото `/landing/{retail,delivery,services}.jpg`.
- Produces: три default-export компонента без пропсов.

- [ ] **Step 1: TrustStrip**

```tsx
import { useTranslations } from "next-intl";

const MARKS: { name: string; d: string; box?: boolean }[] = [
  { name: "Korzinka", d: "M7 12.5l3.2 3L17 9" },
  { name: "Uzum", d: "M8 8v5a4 4 0 0 0 8 0V8", box: true },
  { name: "Payme", d: "M8 16V8h4.5a2.5 2.5 0 0 1 0 5H8" },
  { name: "Click", d: "M15.5 9.5A4 4 0 1 0 15.5 14.5", box: true },
  { name: "Humans", d: "M8 16v-6m0 0a3 3 0 0 1 6 0v6m2-9h.01", box: true },
];

export default function TrustStrip() {
  const t = useTranslations("landing.trust");
  return (
    <section className="border-b border-[var(--lp-line)] py-8">
      <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-7 px-5 md:px-10">
        <small className="text-[0.8rem] font-bold uppercase tracking-[0.14em] text-[var(--lp-muted)]">{t("label")}</small>
        <div className="flex flex-wrap items-center gap-9">
          {MARKS.map((m) => (
            <span key={m.name} className="inline-flex items-center gap-2 text-[#A69C90]">
              <svg viewBox="0 0 24 24" fill="none" className="h-[22px] w-[22px]">
                {m.box ? (
                  <rect x="2" y="2" width="20" height="20" rx="6" stroke="currentColor" strokeWidth="1.5" />
                ) : (
                  <circle cx="12" cy="12" r="11" stroke="currentColor" strokeWidth="1.5" />
                )}
                <path d={m.d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <b className="text-base font-extrabold">{m.name}</b>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Industries**

```tsx
import Image from "next/image";
import { useTranslations } from "next-intl";
import FadeIn from "./FadeIn";

const CARDS = [
  { key: "retail", img: "/landing/retail.jpg" },
  { key: "delivery", img: "/landing/delivery.jpg" },
  { key: "services", img: "/landing/services.jpg" },
] as const;

export default function Industries() {
  const t = useTranslations("landing.industries");
  return (
    <section id="industries" className="py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[620px]">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">{t("title")}</h2>
          <p className="mt-4 max-w-[36em] text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </FadeIn>
        <div className="grid gap-5 md:grid-cols-3">
          {CARDS.map((c, i) => (
            <FadeIn key={c.key} delay={i * 0.08}>
              <article className="group relative flex h-[430px] flex-col justify-end overflow-hidden rounded-[22px] p-6 text-white transition-all duration-700 ease-[var(--lp-ease)] hover:-translate-y-2 hover:shadow-[0_30px_60px_-24px_rgba(40,28,16,0.35)]">
                <Image src={c.img} alt={t(`${c.key}.title`)} fill sizes="(max-width: 768px) 100vw, 33vw" className="-z-20 object-cover transition-transform duration-1000 ease-[var(--lp-ease)] group-hover:scale-105" />
                <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(18,12,6,0.84),rgba(18,12,6,0.06)_55%)]" />
                <div className="pointer-events-none absolute inset-0 rounded-[22px] border border-white/18" />
                <h3 className="text-[1.35rem] font-extrabold tracking-[-0.01em]">{t(`${c.key}.title`)}</h3>
                <p className="mt-2 text-[0.93rem] leading-normal text-white/84">{t(`${c.key}.desc`)}</p>
                <div className="mt-3.5 rounded-[14px] border border-white/20 bg-white/13 p-3 text-[0.86rem] leading-snug shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md">
                  <b className="mb-1 block text-[0.7rem] font-bold uppercase tracking-[0.1em] opacity-65">{t("agentLabel")}</b>
                  {t(`${c.key}.chip`)}
                </div>
              </article>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: HowSteps**

```tsx
import { useTranslations } from "next-intl";
import FadeIn from "./FadeIn";

export default function HowSteps() {
  const t = useTranslations("landing.how");
  const steps = [
    { n: "01", t: t("s1t"), d: t("s1d") },
    { n: "02", t: t("s2t"), d: t("s2d") },
    { n: "03", t: t("s3t"), d: t("s3d") },
  ];
  return (
    <section className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[620px]">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">{t("title")}</h2>
          <p className="mt-4 text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </FadeIn>
        <div className="grid gap-10 md:grid-cols-3 md:gap-0">
          {steps.map((s, i) => (
            <FadeIn key={s.n} delay={i * 0.1}>
              <div className={"md:px-9 " + (i === 0 ? "md:pl-0" : "md:border-l md:border-[var(--lp-line)]")}>
                <div className="text-[2.6rem] font-extrabold tracking-[-0.04em] text-[#D9CFC2]">{s.n}</div>
                <h3 className="mt-4 text-[1.2rem] font-extrabold">{s.t}</h3>
                <p className="mt-2.5 text-[0.97rem] text-[var(--lp-muted)]">{s.d}</p>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Build + Commit**

Run: `cd apps/web && bun run build` — успех.

```bash
git add apps/web/src/components/landing
git commit -m "feat(web): landing trust strip, industries, how steps"
```

---

### Task 6: ProductShots — реальные скриншоты приложения

**Files:**
- Create: `apps/web/public/landing/product/{studio,knowledge,channels}.png`
- Create: `apps/web/src/components/landing/ProductShots.tsx`

**Interfaces:**
- Consumes: `landing.product.*`, `FadeIn`.
- Produces: `ProductShots()` — default export.

- [ ] **Step 1: Снять скриншоты реального приложения**

Запустить дев-сервер (`cd apps/web && bun dev`), войти в приложение в Chrome (chrome-attach), открыть страницы Prompt Studio, Knowledge, Channels/Integrations и снять по скриншоту (1600×1000, `take_screenshot filePath=...`). Сохранить в `apps/web/public/landing/product/{studio,knowledge,channels}.png`.

**Fallback (если авторизация/данные недоступны):** секция НЕ добавляется на страницу в Task 8 (закомментированный импорт с TODO), div-фейки запрещены. Скриншоты снимаются позже вручную.

- [ ] **Step 2: Компонент**

```tsx
import Image from "next/image";
import { useTranslations } from "next-intl";
import FadeIn from "./FadeIn";

const SHOTS = [
  { key: "studio", img: "/landing/product/studio.png", big: true },
  { key: "knowledge", img: "/landing/product/knowledge.png", big: false },
  { key: "channels", img: "/landing/product/channels.png", big: false },
] as const;

export default function ProductShots() {
  const t = useTranslations("landing.product");
  return (
    <section id="product" className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[620px]">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">{t("title")}</h2>
          <p className="mt-4 text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </FadeIn>
        <div className="grid gap-5 md:grid-cols-2">
          {SHOTS.map((s, i) => (
            <FadeIn key={s.key} delay={i * 0.08} className={s.big ? "md:col-span-2" : ""}>
              <figure className="overflow-hidden rounded-[22px] border border-[var(--lp-line)] bg-white p-1.5 shadow-[0_20px_50px_-30px_rgba(40,28,16,0.3)]">
                <div className={"relative w-full overflow-hidden rounded-2xl " + (s.big ? "aspect-[2/1]" : "aspect-[8/5]")}>
                  <Image src={s.img} alt={t(s.key)} fill sizes="(max-width:768px) 100vw, 50vw" className="object-cover object-top" />
                </div>
                <figcaption className="px-4 py-3.5 text-[0.92rem] font-semibold text-[var(--lp-muted)]">{t(s.key)}</figcaption>
              </figure>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Build + Commit**

Run: `cd apps/web && bun run build` — успех.

```bash
git add apps/web/public/landing/product apps/web/src/components/landing/ProductShots.tsx
git commit -m "feat(web): landing product screenshots section"
```

---

### Task 7: MetricsBand, PricingSection, FaqSection, FinalCta, LandingFooter

**Files:**
- Create: `apps/web/src/components/landing/MetricsBand.tsx`
- Create: `apps/web/src/components/landing/PricingSection.tsx`
- Create: `apps/web/src/components/landing/FaqSection.tsx`
- Create: `apps/web/src/components/landing/FinalCta.tsx`
- Create: `apps/web/src/components/landing/LandingFooter.tsx`

**Interfaces:**
- Consumes: `landing.metrics.*`, `landing.finalCta.*`, существующие `pricing.*`, `faq.*`, `footer.*`; `FadeIn`, `LandingButton`, accordion из `@/components/ui/accordion`.
- Produces: пять default-export компонентов.

- [ ] **Step 1: MetricsBand**

```tsx
import { useTranslations } from "next-intl";
import FadeIn from "./FadeIn";

export default function MetricsBand() {
  const t = useTranslations("landing.metrics");
  /* Значения метрик — маркетинговые mock-цифры, заменить при появлении реальных. */
  const items = [
    { v: t("m1v"), k: t("m1k") },
    { v: t("m2v"), k: t("m2k") },
    { v: t("m3v"), k: t("m3k") },
  ];
  return (
    <section className="bg-[var(--lp-ink)] py-24 text-[var(--lp-paper)]">
      <div className="mx-auto grid w-full max-w-[1240px] gap-9 px-5 md:grid-cols-3 md:gap-0 md:px-10">
        {items.map((m, i) => (
          <FadeIn key={m.k} delay={i * 0.08}>
            <div className={"md:px-11 " + (i === 0 ? "md:pl-0" : "md:border-l md:border-white/12")}>
              <div className="text-[clamp(3rem,5vw,4.6rem)] font-extrabold leading-none tracking-[-0.04em]">{m.v}</div>
              <p className="mt-3.5 max-w-[16em] text-base font-medium text-[color:rgba(253,252,250,0.6)]">{m.k}</p>
            </div>
          </FadeIn>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 2: PricingSection** (4 тарифа из существующих ключей; voice-тарифы на лендинг v1 не выносим)

```tsx
import { useTranslations } from "next-intl";
import FadeIn from "./FadeIn";
import LandingButton from "./LandingButton";

const PLANS = ["free", "pro", "business", "ent"] as const;
const FEATURE_COUNT: Record<(typeof PLANS)[number], number> = { free: 4, pro: 5, business: 7, ent: 6 };

export default function PricingSection() {
  const t = useTranslations("pricing");
  return (
    <section id="pricing" className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <FadeIn className="mb-14 max-w-[620px]">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">{t("title")}</h2>
          <p className="mt-4 text-[1.08rem] text-[var(--lp-muted)]">{t("subtitle")}</p>
        </FadeIn>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((p, i) => {
            const popular = p === "pro";
            return (
              <FadeIn key={p} delay={i * 0.06}>
                <article
                  className={
                    "flex h-full flex-col rounded-[22px] border p-7 transition-all duration-500 ease-[var(--lp-ease)] hover:-translate-y-1.5 " +
                    (popular
                      ? "border-[var(--lp-ink)] bg-[var(--lp-ink)] text-[var(--lp-paper)] shadow-[0_30px_60px_-30px_rgba(24,21,18,0.5)]"
                      : "border-[var(--lp-line)] bg-white hover:shadow-[0_24px_50px_-30px_rgba(40,28,16,0.3)]")
                  }
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-[1.1rem] font-extrabold">{t(`plans.${p}.name`)}</h3>
                    {popular && (
                      <span className="rounded-full bg-[var(--lp-accent)] px-3 py-1 text-[0.7rem] font-extrabold uppercase tracking-wide text-[var(--lp-ink)]">
                        {t("popular")}
                      </span>
                    )}
                  </div>
                  <div className="mt-4 text-[1.9rem] font-extrabold tracking-[-0.03em]">
                    {t(`plans.${p}.price`)}
                    <span className={"ml-1 text-[0.85rem] font-semibold " + (popular ? "text-white/55" : "text-[var(--lp-muted)]")}>/{t("month")}</span>
                  </div>
                  <p className={"mt-1.5 text-[0.92rem] " + (popular ? "text-white/70" : "text-[var(--lp-muted)]")}>{t(`plans.${p}.desc`)}</p>
                  <ul className="mt-5 flex flex-col gap-2.5 text-[0.92rem]">
                    {Array.from({ length: FEATURE_COUNT[p] }, (_, fi) => (
                      <li key={fi} className="flex items-start gap-2.5">
                        <svg viewBox="0 0 24 24" fill="none" className="mt-0.5 h-4 w-4 shrink-0">
                          <path d="M5 12.5l4.2 4L19 7.5" stroke={popular ? "#FF9E5E" : "#181512"} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        {t(`plans.${p}.features.${fi}`)}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-auto pt-7">
                    <LandingButton href="/signup" variant={popular ? "white" : "ink"} className="w-full justify-center">
                      {t("cta")}
                    </LandingButton>
                  </div>
                </article>
              </FadeIn>
            );
          })}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: FaqSection**

```tsx
"use client";

import { useTranslations } from "next-intl";
import FadeIn from "./FadeIn";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const KEYS = ["1", "2", "3", "4", "5", "6"] as const;

export default function FaqSection() {
  const t = useTranslations("faq");
  const items = useTranslations("faq.items");
  return (
    <section id="faq" className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[760px] px-5 md:px-10">
        <FadeIn className="mb-12">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">{t("title")}</h2>
        </FadeIn>
        <FadeIn>
          <Accordion type="single" defaultValue="1" className="border-y border-[var(--lp-line)]">
            {KEYS.map((k) => (
              <AccordionItem key={k} value={k} className="border-b border-[var(--lp-line)] last:border-0">
                <AccordionTrigger className="py-5 text-left text-[1.05rem] font-bold hover:no-underline hover:opacity-70">
                  {items(`${k}.q`)}
                </AccordionTrigger>
                <AccordionContent className="pr-10 text-base leading-relaxed text-[var(--lp-muted)]">
                  {items(`${k}.a`)}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </FadeIn>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: FinalCta + LandingFooter**

```tsx
// FinalCta.tsx
import { useTranslations } from "next-intl";
import FadeIn from "./FadeIn";
import LandingButton from "./LandingButton";

export default function FinalCta() {
  const t = useTranslations("landing.finalCta");
  return (
    <section className="border-t border-[var(--lp-line)] py-32">
      <FadeIn className="mx-auto flex w-full max-w-[1240px] flex-wrap items-end justify-between gap-10 px-5 md:px-10">
        <div>
          <h2 className="max-w-[14em] text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">{t("title")}</h2>
          <p className="mt-4 max-w-[30em] text-[1.08rem] text-[var(--lp-muted)]">{t("sub")}</p>
        </div>
        <LandingButton href="/signup" variant="ink" withArrow>{t("button")}</LandingButton>
      </FadeIn>
    </section>
  );
}
```

```tsx
// LandingFooter.tsx
import { useTranslations } from "next-intl";

export default function LandingFooter() {
  const t = useTranslations("footer");
  return (
    <footer className="border-t border-[var(--lp-line)] py-7 text-[0.85rem] text-[var(--lp-muted)]">
      <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-2.5 px-5 md:px-10">
        <span>© 2026 Replyra.AI</span>
        <span>{t("tagline")}</span>
      </div>
    </footer>
  );
}
```

- [ ] **Step 5: Build + Commit**

Run: `cd apps/web && bun run build` — успех.

```bash
git add apps/web/src/components/landing
git commit -m "feat(web): landing metrics, pricing, faq, final cta, footer"
```

---

### Task 8: Пересборка страницы + снос старого

**Files:**
- Modify: `apps/web/src/app/[locale]/page.tsx` (полная замена состава)
- Delete: `apps/web/src/components/sections/*` (все 14 файлов), `apps/web/src/components/layout/Nav.tsx`, `apps/web/src/components/layout/Footer.tsx`
- Modify: `apps/web/messages/{ru,uz,en}.json` (удалить осиротевшие namespace)
- Modify: `apps/web/src/app/globals.css` (удалить мёртвые утилиты `.marquee*`, `.eyebrow`, если больше не используются)

**Interfaces:**
- Consumes: все компоненты из Task 3–7.

- [ ] **Step 1: Новый `page.tsx`**

Заменить блок импортов и JSX (metadata-часть без изменений):

```tsx
import LandingNav from "@/components/landing/LandingNav";
import Hero from "@/components/landing/Hero";
import TrustStrip from "@/components/landing/TrustStrip";
import Industries from "@/components/landing/Industries";
import HowSteps from "@/components/landing/HowSteps";
import ProductShots from "@/components/landing/ProductShots";
import MetricsBand from "@/components/landing/MetricsBand";
import PricingSection from "@/components/landing/PricingSection";
import FaqSection from "@/components/landing/FaqSection";
import FinalCta from "@/components/landing/FinalCta";
import LandingFooter from "@/components/landing/LandingFooter";
```

```tsx
return (
  <div className="landing">
    <LandingNav />
    <main>
      <Hero />
      <TrustStrip />
      <Industries />
      <HowSteps />
      <ProductShots />
      <MetricsBand />
      <PricingSection />
      <FaqSection />
      <FinalCta />
    </main>
    <LandingFooter />
  </div>
);
```

(Если в Task 6 сработал fallback без скриншотов — импорт и `<ProductShots />` не добавлять, оставить `{/* TODO: ProductShots после съёмки скриншотов */}`.)

- [ ] **Step 2: Удалить старые компоненты (после grep-проверки использования)**

```bash
grep -rn "components/sections\|layout/Nav\|layout/Footer" apps/web/src --include='*.tsx' | grep -v components/sections/
# ожидание: только page.tsx (уже переписан) — других потребителей нет
git rm apps/web/src/components/sections/*.tsx apps/web/src/components/layout/Nav.tsx apps/web/src/components/layout/Footer.tsx
```

Если grep нашёл других потребителей (например, Footer в app-части) — этот файл НЕ удалять.

- [ ] **Step 3: Почистить messages**

Удалить из всех трёх локалей namespace: `hero`, `trust`, `how`, `modules`, `workflow`, `integrations`, `showcase`, `social`, `advantages`, `analytics`. Оставить: `meta`, `nav` (проверить: используется auth/app? если только старым Nav — удалить), `pricing`, `faq`, `cta` (если не используется — удалить, FinalCta использует `landing.finalCta`), `footer`, `common`, `auth` и все app-namespace (`sidebar`, `topbar`, `dashboard`, …).

Проверка сиротских ключей:

```bash
for ns in hero trust how modules workflow integrations showcase social advantages analytics cta nav; do
  echo "== $ns =="; grep -rn "useTranslations(\"$ns\"\|getTranslations.*\"$ns\"" apps/web/src --include='*.ts*' | head -3;
done
```

Удалять только те, где grep пуст.

- [ ] **Step 4: Мёртвый CSS**

```bash
grep -rn "marquee\|eyebrow" apps/web/src --include='*.tsx' | grep -v globals
```

Если пусто — удалить `.marquee*`-блок и `.eyebrow` из `globals.css`.

- [ ] **Step 5: Build (все локали)**

Run: `cd apps/web && bun run build`
Expected: успех; в выводе нет `MISSING_MESSAGE`.

- [ ] **Step 6: Commit**

```bash
git add -A apps/web
git commit -m "feat(web): assemble Human+Overlay landing, remove legacy sections"
```

---

### Task 9: Визуальная верификация и полировка

**Files:**
- Возможные точечные правки любых файлов из Task 1–8.

- [ ] **Step 1: Дев-сервер + проходка 1440px**

`cd apps/web && bun dev`. Через chrome-attach открыть `http://localhost:3000/ru`, resize 1440×900, скриншоты каждой секции скроллом. Чек: hero-оверлеи без наложений, nav-пилюля читаема на светлых секциях, фото загружены, кириллица в Manrope без fallback-шрифта.

- [ ] **Step 2: Проходка 390px**

Resize 390×844. Чек: nav не переполнен (лого + CTA), hero-чат под заголовком, карточки в столбец, metrics в столбец.

- [ ] **Step 3: Локали uz/en**

Открыть `/uz` и `/en`, скриншот hero + pricing. Чек: нет MISSING_MESSAGE, длинные узбекские строки не ломают layout.

- [ ] **Step 4: Reduced motion**

Через chrome-attach `emulate` включить `prefers-reduced-motion: reduce`, перезагрузить. Чек: контент виден сразу, без анимаций.

- [ ] **Step 5: Lighthouse**

`lighthouse_audit` на `/ru` (mobile). Чек: LCP < 2.5s (hero.jpg с `priority`), CLS < 0.1. Если LCP хуже — сжать hero.jpg (например, `w=1800&q=70`).

- [ ] **Step 6: Финальные правки + commit**

```bash
git add -A apps/web
git commit -m "polish(web): landing visual QA fixes"
```

---

## Self-Review

- Spec coverage: §2 все 10 блоков → Task 3–8; §3 токены → Task 1; §5 фото → Task 1/6; §6 i18n → Task 2/8; §7 техника → все; §8 тесты → Task 9. Пробелов нет.
- Placeholders: единственный условный путь — fallback ProductShots (Task 6/8), оформлен явным правилом, не TODO-заглушкой кода.
- Type consistency: `LandingButton(variant: "white"|"ink"|"glass"|"ghost", withArrow)`, `FadeIn(delay?, className?)` — использование в Task 4–7 совпадает с определением Task 1.
