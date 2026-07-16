# Dark Theme «True Ink» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Тёмная тема «True Ink» для всего сайта, дефолт — system, Vercel-style переключатель (система/свет/тьма) в футере.

**Architecture:** next-themes ставит `.dark` на `<html>`; вся тёмная тема лендинга — CSS-переменные в `.dark .landing` (globals.css); компоненты чистятся от raw hex до токенов `--lp-*`. Дашборд уже темизирован (shadcn-токены) — меняется только дефолт провайдера.

**Tech Stack:** next-themes (установлен), Tailwind 4, lucide-react (установлен).

**Prerequisite:** План SEO+GEO (2026-07-16-seo-geo.md) выполнен — корневой layout уже в `src/app/[locale]/layout.tsx`.

## Global Constraints

- Палитра True Ink (выбрана на мокапе): paper `#0C0B09`, ink `#EDEAE3`, muted `#948C80`, line `#242019`, glass `rgba(16,13,10,0.66)`, card `#161310`, band-bg `#161310`, band-line `rgba(237,234,227,0.1)`. Акцент `#FF9E5E` не меняется.
- Метрик-бэнд в тёмной теме НЕ инвертируется в крем: тёмная панель + hairline сверху/снизу.
- Элементы НА фото (nav-пилюля, glass-чат hero, чипы Industries, белые CTA на hero, auth-рамка) в обеих темах одинаковы — их НЕ токенизировать.
- Логика форм auth не меняется — только классы.
- Гейт: `cd apps/web && bun run build` (не tsc). Пути относительны `apps/web/`.
- Коммит-трейлер: `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

---

### Task 1: Провайдер system + токены + band/strip/steps

**Files:**
- Modify: `src/components/layout/ThemeProvider.tsx`, `src/app/globals.css`, `src/components/landing/MetricsBand.tsx`, `src/components/landing/TrustStrip.tsx`, `src/components/landing/HowSteps.tsx`

**Interfaces:**
- Produces: токены `--lp-card`, `--lp-mark`, `--lp-faint`, `--lp-band-bg/fg/line`, `--lp-success(/-bg)`, `--lp-error(/-border/-bg)`, `--lp-focus` — используются Task 2–3.

- [ ] **Step 1: ThemeProvider — system-дефолт**

В `src/components/layout/ThemeProvider.tsx` заменить пропсы:

```tsx
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="replyra-theme"
    >
```

- [ ] **Step 2: Токены в globals.css**

В существующий блок `.landing` (строка ~271) добавить после `--ring: var(--lp-ink);`:

```css
  --lp-card: #FFFFFF;
  --lp-mark: #7A7166;
  --lp-faint: #D9CFC2;
  --lp-band-bg: var(--lp-ink);
  --lp-band-fg: var(--lp-paper);
  --lp-band-line: rgba(253, 252, 250, 0.12);
  --lp-success: #3E7C4F;
  --lp-success-bg: rgba(62, 124, 79, 0.1);
  --lp-error: #A93226;
  --lp-error-border: rgba(196, 69, 58, 0.3);
  --lp-error-bg: rgba(196, 69, 58, 0.07);
  --lp-focus: rgba(24, 21, 18, 0.08);
```

Сразу после закрытия блока `.landing { ... }` добавить:

```css
/* ── Тёмная тема «True Ink» ── */
.dark .landing {
  --lp-paper: #0C0B09;
  --lp-ink: #EDEAE3;
  --lp-muted: #948C80;
  --lp-line: #242019;
  --lp-glass: rgba(16, 13, 10, 0.66);
  --lp-card: #161310;
  --lp-mark: #7E766B;
  --lp-faint: #3A342C;
  --lp-band-bg: #161310;
  --lp-band-fg: #EDEAE3;
  --lp-band-line: rgba(237, 234, 227, 0.1);
  --lp-success: #7ED09B;
  --lp-success-bg: rgba(126, 208, 155, 0.12);
  --lp-error: #E0716A;
  --lp-error-border: rgba(224, 113, 106, 0.35);
  --lp-error-bg: rgba(224, 113, 106, 0.1);
  --lp-focus: rgba(237, 234, 227, 0.12);
}
.dark .landing .metrics-band {
  border-top: 1px solid var(--lp-line);
  border-bottom: 1px solid var(--lp-line);
}
/* Усиленный скрим hero в тёмной теме (утверждено мокапом B) */
.dark .landing .hero-scrim {
  background: linear-gradient(
    to top,
    rgba(10, 7, 4, 0.92) 0%,
    rgba(10, 7, 4, 0.34) 48%,
    rgba(10, 7, 4, 0.46) 100%
  );
}
```

В `src/components/landing/Hero.tsx` (строка ~32) градиентному div добавить
класс-крючок `hero-scrim` (сам Tailwind-градиент остаётся — светлая тема):

```tsx
<div className="hero-scrim absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(20,14,8,0.8)_0%,rgba(20,14,8,0.22)_48%,rgba(20,14,8,0.38)_100%)]" />
```

И в блоке `.legal-draft` заменить цвета на токены:

```css
.legal-draft {
  margin-bottom: 2rem; border: 1px solid var(--lp-error-border); border-radius: 14px;
  background: var(--lp-error-bg); padding: 12px 18px;
  font-weight: 700; font-size: .92rem; color: var(--lp-error);
}
```

- [ ] **Step 3: MetricsBand на band-токены**

В `src/components/landing/MetricsBand.tsx`:

- `<section className="bg-[var(--lp-ink)] py-24 text-[var(--lp-paper)]">` → `<section className="metrics-band bg-[var(--lp-band-bg)] py-24 text-[var(--lp-band-fg)]">`
- `md:border-white/12` → `md:border-[var(--lp-band-line)]`
- `text-[color:rgba(253,252,250,0.6)]` → `text-[var(--lp-band-fg)] opacity-60`

- [ ] **Step 4: TrustStrip и HowSteps**

- `TrustStrip.tsx`: `text-[#7A7166]` → `text-[var(--lp-mark)]`
- `HowSteps.tsx`: `text-[#D9CFC2]` → `text-[var(--lp-faint)]`

- [ ] **Step 5: Build + визуальная проверка**

Run: `bun run build` — зелёный.
chrome-attach: на `/ru` выполнить `document.documentElement.classList.add('dark')` (эмуляция темы), скриншоты hero/metrics/pricing: фон `#0C0B09`, метрик-бэнд — тёмная панель с hairline. Убрать класс — светлая как раньше (ни пиксельного отличия от текущего прода).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/layout/ThemeProvider.tsx apps/web/src/app/globals.css apps/web/src/components/landing
git commit -m "feat(web): system-default theming and True Ink dark tokens for landing"
```

---

### Task 2: Зачистка hex — карточки лендинга и маркетинг-страниц

**Files:**
- Modify: `src/components/landing/PricingSection.tsx`, `src/components/landing/ProductShots.tsx`, `src/app/[locale]/(marketing)/contacts/page.tsx`, `src/app/[locale]/(marketing)/blog/page.tsx`

**Interfaces:**
- Consumes: `--lp-card` из Task 1.

- [ ] **Step 1: PricingSection**

- Небольшая карточка: `border-[var(--lp-line)] bg-white` → `border-[var(--lp-line)] bg-[var(--lp-card)]`
- Галочка: `stroke={popular ? "#FF9E5E" : "#181512"}` → `stroke={popular ? "#FF9E5E" : "var(--lp-ink)"}`
- Popular-карточка (`bg-[var(--lp-ink)] text-[var(--lp-paper)]`) не трогать: в тёмной теме она автоматически становится светлой на тёмном — зеркало светлой, так задумано. Проверить визуально её `text-white/55`/`text-white/70` подписи: в тёмной теме карточка светлая, белый текст на ней нечитаем → заменить `text-white/55` → `text-[var(--lp-paper)]/55` и `text-white/70` → `text-[var(--lp-paper)]/70` (в светлой theme paper ≈ белый — визуально без изменений).

- [ ] **Step 2: Карточки contacts/blog/ProductShots**

Во всех трёх файлах: `bg-white` → `bg-[var(--lp-card)]` (по одному вхождению в contacts и blog, одно в ProductShots).

- [ ] **Step 3: Grep-аудит остатков**

```bash
grep -rn "bg-white\|#[0-9A-Fa-f]\{6\}\|rgba(" src/components/landing 'src/app/[locale]/(marketing)' --include="*.tsx" | grep -v "var(--" | grep -vE "white/|bg-white |hover:bg-white|#FF9E5E|#7ED09B|rgba\(255,255,255|rgba\(2?0?[0-9],1?[0-9]?[0-9]?,[0-9]+,0?\.[0-9]+\)_?[0-9]*%?\)|linear-gradient|text-shadow|shadow-\["
```

Expected: пусто либо только элементы «на фото» (hero-скримы/оверлеи, чипы Industries, LandingButton white). Каждый остаток обосновать или затокенить.

- [ ] **Step 4: Build + визуальная проверка**

`bun run build` зелёный. chrome-attach с принудительным `.dark`: /ru#pricing (карточки `#161310`, галочки светлые, popular светлая с тёмным текстом), /ru/contacts, /ru/blog (карточки тёмные). В светлой теме — без изменений.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/landing 'apps/web/src/app/[locale]/(marketing)'
git commit -m "feat(web): tokenize card surfaces for dark theme"
```

---

### Task 3: Auth в токены

**Files:**
- Modify: `src/components/auth/LoginForm.tsx`, `src/components/auth/SignupForm.tsx`, `src/app/[locale]/(auth)/login/page.tsx`, `src/app/[locale]/(auth)/signup/page.tsx`

**Interfaces:**
- Consumes: `--lp-card`, `--lp-focus`, `--lp-error(-border/-bg)`, `--lp-success(-bg)`, `--lp-muted`.

- [ ] **Step 1: Инпуты LoginForm/SignupForm**

Во всех `FormField className` (2 в LoginForm, 3 в SignupForm) заменить:
- `bg-white` → `bg-[var(--lp-card)]`
- `focus:bg-white` → `focus:bg-[var(--lp-card)]`
- `focus:ring-[rgba(24,21,18,0.08)]` → `focus:ring-[var(--lp-focus)]`

- [ ] **Step 2: Error-блоки**

В обоих файлах:

```
border-[#C4453A]/30 bg-[#C4453A]/[0.07] ... text-[#A93226]
```
→
```
border-[var(--lp-error-border)] bg-[var(--lp-error-bg)] ... text-[var(--lp-error)]
```

- [ ] **Step 3: Зелёные чипы login/signup + мелочи**

В `login/page.tsx` и `signup/page.tsx`:
- `bg-[rgba(62,124,79,0.1)]` → `bg-[var(--lp-success-bg)]`
- `text-[#3E7C4F]` → `text-[var(--lp-success)]`
- `bg-[#3E7C4F]` (точка) → `bg-[var(--lp-success)]`

В `SignupForm.tsx`: `text-muted-foreground` (утечка app-токена) → `text-[var(--lp-muted)]`.

- [ ] **Step 4: Build + визуальная проверка**

`bun run build` зелёный. chrome-attach `.dark` на /ru/login и /ru/signup: инпуты `#161310`, чип зелёный читаемый, ошибок с логикой нет (submit-кнопка как была). Светлая — байт-в-байт как раньше визуально.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/auth 'apps/web/src/app/[locale]/(auth)'
git commit -m "feat(web): tokenize auth forms for dark theme"
```

---

### Task 4: ThemeSwitch (Vercel-style) + футер + theme-color

**Files:**
- Create: `src/components/landing/ThemeSwitch.tsx`
- Modify: `src/components/landing/LandingFooter.tsx`, `src/app/[locale]/layout.tsx`, `apps/web/messages/{ru,uz,en}.json`

**Interfaces:**
- Consumes: next-themes `useTheme`; messages `footer.themeSystem/themeLight/themeDark` (новые).

- [ ] **Step 1: messages-ключи (в `footer`, все 3 локали)**

- ru: `"themeLabel": "Тема"`, `"themeSystem": "Системная"`, `"themeLight": "Светлая"`, `"themeDark": "Тёмная"`
- uz: `"themeLabel": "Mavzu"`, `"themeSystem": "Tizim"`, `"themeLight": "Yorug'"`, `"themeDark": "Qorong'i"`
- en: `"themeLabel": "Theme"`, `"themeSystem": "System"`, `"themeLight": "Light"`, `"themeDark": "Dark"`

- [ ] **Step 2: Создать `src/components/landing/ThemeSwitch.tsx`**

```tsx
"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { Monitor, Sun, Moon } from "lucide-react";

const MODES = [
  { value: "system", icon: Monitor, key: "themeSystem" },
  { value: "light", icon: Sun, key: "themeLight" },
  { value: "dark", icon: Moon, key: "themeDark" },
] as const;

export default function ThemeSwitch() {
  const t = useTranslations("footer");
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div
      role="radiogroup"
      aria-label={t("themeLabel")}
      className="inline-flex items-center rounded-full border border-[var(--lp-line)] p-0.5"
    >
      {MODES.map(({ value, icon: Icon, key }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={t(key)}
            onClick={() => setTheme(value)}
            className={
              "flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-300 ease-[var(--lp-ease)] " +
              (active
                ? "bg-[var(--lp-ink)]/8 text-[var(--lp-ink)] shadow-[inset_0_0_0_1px_var(--lp-line)]"
                : "text-[var(--lp-muted)] hover:text-[var(--lp-ink)]")
            }
          >
            <Icon className="h-4 w-4" strokeWidth={1.8} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 3: Встроить в LandingFooter**

В `src/components/landing/LandingFooter.tsx` нижнюю строку заменить на:

```tsx
import ThemeSwitch from "./ThemeSwitch";

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--lp-line)] pt-6 text-[0.85rem] text-[var(--lp-muted)]">
          <span>© 2026 Replyra.AI</span>
          <ThemeSwitch />
          <span>{t("tagline")}</span>
        </div>
```

- [ ] **Step 4: theme-color в layout**

В `src/app/[locale]/layout.tsx` добавить:

```tsx
import type { Viewport } from "next";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FDFCFA" },
    { media: "(prefers-color-scheme: dark)", color: "#0C0B09" },
  ],
};
```

- [ ] **Step 5: Build + проверка переключателя**

`bun run build` зелёный. chrome-attach на /ru: скролл к футеру, клики light→dark→system реально меняют тему; после reload выбор сохраняется (`localStorage["replyra-theme"]`); при `system` тема следует эмуляции prefers-color-scheme в devtools; нет hydration-варнингов в консоли; нет FOUC (перезагрузка в dark — сразу тёмная).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/landing apps/web/messages 'apps/web/src/app/[locale]/layout.tsx'
git commit -m "feat(web): Vercel-style theme switcher in footer with system default"
```

---

### Task 5: Контраст-аудит и полная визуальная проходка

**Files:** фиксы по результатам (ожидаемо: точечные правки токенов в globals.css).

- [ ] **Step 1: Расчёт контраста**

```bash
bun -e '
const L=h=>{const[r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
const cr=(a,b)=>{const[x,y]=[L(a),L(b)].sort((p,q)=>q-p);return((x+.05)/(y+.05)).toFixed(2)};
console.log("muted/paper", cr("#948C80","#0C0B09"));
console.log("ink/card", cr("#EDEAE3","#161310"));
console.log("bandfg/bandbg", cr("#EDEAE3","#161310"));
console.log("error/paper", cr("#E0716A","#0C0B09"));
console.log("success/card", cr("#7ED09B","#161310"));
console.log("mark/paper", cr("#7E766B","#0C0B09"));'
```

Expected: muted/paper ≥ 4.5; ink/card, bandfg/bandbg ≥ 7; error, success ≥ 4.5; mark ≥ 3 (декоративные монограммы, large-text порог). Ниже порога — осветлить токен в `.dark .landing` до прохождения и перезапустить расчёт.

- [ ] **Step 2: Полная chrome-attach проходка**

Обе темы (переключателем в футере) × 1440 и 390: лендинг посекционно (hero, trust, industries, how, metrics, pricing, faq, cta, footer), /about, /contacts, /blog, /blog/rutina-podderzhki, /privacy, /login, /signup. Критерий: ни одного светлого «пятна» незатокененной поверхности в dark; светлая тема неотличима от прода до этой работы.

- [ ] **Step 3: Смоук дашборда**

Залогиниться на dev (или открыть /ru/app/dashboard с сессией), проверить: system-дефолт применяет тёмную тему при тёмной OS, существующий переключатель topbar работает, ничего не разъехалось.

- [ ] **Step 4: Итоговый build + commit фиксов**

`bun run build` зелёный. Фиксы (если были):

```bash
git add -A apps/web
git commit -m "fix(web): dark theme contrast and visual polish"
```
