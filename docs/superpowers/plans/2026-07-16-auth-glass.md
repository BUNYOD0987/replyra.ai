# Auth «Glass-карточка на фото» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Перевести login/signup на композицию «полноэкранное фото + double-bezel стеклянная карточка» в языке лендинга (спека `docs/superpowers/specs/2026-07-16-auth-glass-redesign-design.md`).

**Architecture:** `(auth)/layout.tsx` переписывается на photo-based рамку с `.landing`-скоупом; motion-обёртка карточки — новый клиентский `AuthCard`; формы меняют только классы (логика better-auth нетронута). Страницы login/signup получают чип + заголовки в новой типографике.

**Tech Stack:** Next 16, Tailwind 4, framer-motion, next-intl, next/image, better-auth (не трогаем).

## Global Constraints

- Токены `--lp-*` из `.landing` (globals.css), шрифт Manrope через `.landing`.
- Easing: `cubic-bezier(0.32,0.72,0,1)`.
- Градиент фона: `radial-gradient(ellipse 90% 90% at 50% 45%, rgba(20,14,8,.55), rgba(20,14,8,.78))`.
- Чипы: без фейк-метрик — «Агент онлайн · 24/7» / «Агент готов к работе».
- Все анимации уважают `useReducedMotion` / `prefers-reduced-motion`.
- Негативные z-слои внутри relative-контейнера требуют `isolate` (правило из лендинга).
- Гейт: `cd apps/web && bun run build`; chrome-attach проверка на dev-сервере :3000.
- Коммиты с трейлером `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

---

### Task 1: i18n + AuthCard + новый (auth)/layout.tsx

**Files:**
- Modify: `apps/web/messages/{ru,uz,en}.json` (3 ключа в `auth`)
- Create: `apps/web/src/components/auth/AuthCard.tsx`
- Modify: `apps/web/src/app/[locale]/(auth)/layout.tsx` (полная замена)

**Interfaces:**
- Produces: `AuthCard({ children })` — клиентская motion-обёртка (glass shell + белая карточка); layout с `.landing`-скоупом, фото и подписью. Формы (Task 2) рендерятся как `children` страниц внутри AuthCard.

- [ ] **Step 1: i18n-ключи**

В `auth` каждой локали добавить:

ru: `"glassChip": "Агент онлайн · 24/7", "glassChipSignup": "Агент готов к работе", "footNote": "Replyra отвечает вашим клиентам, пока вы входите в аккаунт"`
uz: `"glassChip": "Agent onlayn · 24/7", "glassChipSignup": "Agent ishga tayyor", "footNote": "Siz kirayotganingizda Replyra mijozlaringizga javob beradi"`
en: `"glassChip": "Agent online · 24/7", "glassChipSignup": "Agent ready to work", "footNote": "Replyra answers your customers while you sign in"`

Валидация: `python3 -c "import json;[json.load(open(f'apps/web/messages/{l}.json')) for l in ('ru','uz','en')];print('ok')"`

- [ ] **Step 2: AuthCard**

`apps/web/src/components/auth/AuthCard.tsx`:

```tsx
"use client";

import { motion, useReducedMotion } from "framer-motion";

export default function AuthCard({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const shell = (
    <div className="rounded-[28px] border border-white/18 bg-white/10 p-2 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)] backdrop-blur-md">
      <div className="w-[min(420px,88vw)] rounded-[21px] bg-[var(--lp-paper)] px-10 py-9 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] max-sm:px-6">
        {children}
      </div>
    </div>
  );
  if (reduce) return shell;
  return (
    <motion.div
      initial={{ opacity: 0, y: 26, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 1.1, delay: 0.15, ease: [0.32, 0.72, 0, 1] }}
    >
      {shell}
    </motion.div>
  );
}
```

- [ ] **Step 3: layout.tsx — полная замена**

```tsx
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import LocaleSwitcher from "@/components/layout/LocaleSwitcher";
import AuthCard from "@/components/auth/AuthCard";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations("auth");
  return (
    <div className="landing relative isolate flex min-h-[100dvh] flex-col overflow-hidden">
      <Image
        src="/landing/hero.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        className="-z-20 object-cover object-[center_30%]"
      />
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_90%_90%_at_50%_45%,rgba(20,14,8,0.55),rgba(20,14,8,0.78))]" />

      <div className="flex items-center justify-between px-6 py-7 md:px-11">
        <Link href="/" className="flex items-center gap-2 text-[1.1rem] font-extrabold tracking-tight text-white no-underline">
          <span className="h-2 w-2 rounded-full bg-[var(--lp-accent)]" />
          Replyra
        </Link>
        <LocaleSwitcher />
      </div>

      <div className="flex flex-1 items-center justify-center px-5 pb-16 pt-4">
        <AuthCard>{children}</AuthCard>
      </div>

      <p className="pb-7 text-center text-[0.85rem] text-white/75 [text-shadow:0_1px_10px_rgba(0,0,0,0.4)]">
        {t("footNote")}
      </p>
    </div>
  );
}
```

(LocaleSwitcher без пропса = landing-вариант white-on-glass — уже готов после редизайна лендинга.)

- [ ] **Step 4: Build + визуальная проверка**

`cd apps/web && bun run build` — успех. chrome-attach: открыть http://localhost:3000/ru/login (1440×900) — фото+градиент видны (isolate на корне обязателен), карточка по центру (пока со старыми стилями формы — нормально), лого/RU-переключатель читаемы, подпись внизу.

- [ ] **Step 5: Commit**

```bash
git add apps/web/messages apps/web/src/components/auth/AuthCard.tsx "apps/web/src/app/[locale]/(auth)/layout.tsx"
git commit -m "feat(web): auth glass layout with landing photo frame"
```

---

### Task 2: Карточка изнутри — чипы, заголовки, поля, кнопки

**Files:**
- Modify: `apps/web/src/app/[locale]/(auth)/login/page.tsx`
- Modify: `apps/web/src/app/[locale]/(auth)/signup/page.tsx`
- Modify: `apps/web/src/components/auth/LoginForm.tsx` (только классы)
- Modify: `apps/web/src/components/auth/SignupForm.tsx` (только классы)

**Interfaces:**
- Consumes: `AuthCard` уже оборачивает `children` в layout; `FormField({ label, error?, className?, ...input })` — className попадает на `<input>`.
- Produces: страницы рендерят: чип → h1 → саб → форму → ссылку-переключатель.

- [ ] **Step 1: login/page.tsx — контент карточки**

Заменить JSX страницы (импорты `useTranslations`/`Link`/`LoginForm` сохранить, лишние удалить):

```tsx
return (
  <div>
    <span className="inline-flex items-center gap-2 rounded-full bg-[rgba(62,124,79,0.1)] px-3.5 py-1.5 text-[0.78rem] font-extrabold text-[#3E7C4F]">
      <span className="h-[7px] w-[7px] rounded-full bg-[#3E7C4F]" />
      {t("glassChip")}
    </span>
    <h1 className="mt-3.5 text-[1.9rem] font-extrabold tracking-[-0.03em]">{t("loginTitle")}</h1>
    <p className="mt-1.5 text-[0.95rem] text-[var(--lp-muted)]">{t("loginSubtitle")}</p>
    <div className="mt-6"><LoginForm /></div>
    <p className="mt-5 text-center text-[0.9rem] text-[var(--lp-muted)]">
      {t("noAccount")}{" "}
      <Link href="/signup" className="border-b-[1.5px] border-[var(--lp-accent)] font-bold text-[var(--lp-ink)] no-underline">
        {t("signupLink")}
      </Link>
    </p>
  </div>
);
```

- [ ] **Step 2: signup/page.tsx — то же с ключами signup**

Тот же каркас: чип `t("glassChipSignup")`, `t("signupTitle")`, `t("signupSubtitle")`, `<SignupForm />`, низ: `{t("haveAccount")} <Link href="/login">{t("loginLink")}</Link>` (те же классы, что в Step 1).

- [ ] **Step 3: Поля — className на FormField в обеих формах**

В LoginForm.tsx и SignupForm.tsx каждому `<FormField>` добавить:

```tsx
className="h-auto rounded-[13px] border-[var(--lp-line)] bg-white px-[17px] py-3.5 text-[0.96rem] hover:border-[var(--lp-line)] focus:border-[var(--lp-ink)] focus:ring-[3px] focus:ring-[rgba(24,21,18,0.08)] focus:bg-white"
```

- [ ] **Step 4: Кнопки — ink pill button-in-button (обе формы)**

Заменить className сабмит-кнопки в обеих формах на:

```tsx
className="group flex w-full items-center justify-between rounded-full bg-[var(--lp-ink)] py-2 pl-6 pr-2 text-[0.96rem] font-bold text-[var(--lp-paper)] transition-shadow duration-500 ease-[var(--lp-ease)] hover:shadow-[0_14px_40px_-10px_rgba(24,21,18,0.55)] active:scale-[0.98] disabled:opacity-60"
```

И обернуть иконку/спиннер в круг (заменить существующий children-блок кнопки):

```tsx
{loading ? (
  <>
    {t("loginBtn")}
    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/14"><Loader2 className="h-4 w-4 animate-spin" /></span>
  </>
) : (
  <>
    {t("loginBtn")}
    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/14 transition-transform duration-500 ease-[var(--lp-ease)] group-hover:-translate-y-px group-hover:translate-x-0.5 group-hover:scale-105"><ArrowRight className="h-4 w-4" /></span>
  </>
)}
```

(в SignupForm — `t("signupBtn")`.)

- [ ] **Step 5: Ошибка — палитра карточки**

В обеих формах блок ошибки:

```tsx
className="rounded-xl border border-[#C4453A]/30 bg-[#C4453A]/[0.07] px-3.5 py-2.5 text-sm font-semibold text-[#A93226]"
```

- [ ] **Step 6: Build + визуальная проверка (chrome-attach)**

`bun run build` — успех. На :3000 /ru/login и /ru/signup, 1440×900: чип зелёный, h1 Manrope 800, поля белые с lp-line, фокус — ink-рамка, кнопка pill со стрелкой в круге; неверный пароль → красный блок читаем; 390×844 — карточка 88vw, ничего не режется.

- [ ] **Step 7: Commit**

```bash
git add "apps/web/src/app/[locale]/(auth)" apps/web/src/components/auth
git commit -m "feat(web): auth card content in landing glass style"
```

---

### Task 3: Визуальная QA (контроллер)

**Files:** точечные правки по находкам.

- [ ] **Step 1:** chrome-attach: /ru/login, /ru/signup, /uz/login, /en/signup — 1440 и 390, скриншоты; фокус-обход Tab-ом (焦点 виден), сабмит с неверным паролем (ошибка), reduced-motion (контент виден сразу).
- [ ] **Step 2:** Проверить переход лендинг → «Войти» → login: визуальная непрерывность (то же фото, тот же язык).
- [ ] **Step 3:** Правки + commit `polish(web): auth glass QA fixes`.

## Self-Review

- Spec coverage: §2 рамка → Task 1; §3 карточка → Task 2; §4 поля/состояния → Task 2 (Step 3-5); §5 гейты → Task 1/2 Step-проверки + Task 3. Ключи footNote/glassChip* → Task 1 Step 1. Пробелов нет.
- Placeholders: нет.
- Types: `AuthCard({children})` согласован; FormField className — подтверждено чтением FormField.tsx (className мержится в input).
