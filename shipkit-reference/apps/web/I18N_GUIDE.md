# 🌐 Internationalization (i18n) Guide

Этот проект использует **next-intl v4.5+** с экспериментальной функцией `useExtracted` и форматом `.po` (gettext) для профессиональной локализации.

## 📋 Оглавление

- [Поддерживаемые языки](#поддерживаемые-языки)
- [Архитектура](#архитектура)
- [Использование useExtracted](#использование-useextracted)
- [Навигация](#навигация)
- [Переключение языков](#переключение-языков)
- [Работа с .po файлами](#работа-с-po-файлами)
- [Тестирование](#тестирование)

## 🌍 Поддерживаемые языки

- **Русский (ru)** - язык по умолчанию
- **English (en)**
- **O'zbekcha (uz)**

## 🏗️ Архитектура

### Структура проекта

```
apps/web/
├── app/
│   └── [locale]/              # Все роуты внутри динамического сегмента
│       ├── layout.tsx         # Layout с NextIntlClientProvider
│       ├── page.tsx           # Главная страница
│       ├── i18n-demo/         # Демо страница i18n
│       └── auth-test/         # Страница теста аутентификации
├── i18n/
│   ├── request.ts             # Конфигурация запросов
│   ├── routing.ts             # Настройки роутинга
│   └── navigation.ts          # Утилиты навигации
├── messages/
│   ├── ru.po                  # Русские переводы (source)
│   ├── en.po                  # Английские переводы
│   └── uz.po                  # Узбекские переводы
├── proxy.ts                   # Proxy для обработки локалей (Next.js 16)
└── next.config.ts             # Конфигурация с next-intl плагином
```

### Ключевые файлы

#### proxy.ts (Next.js 16)
```typescript
import createMiddleware from "next-intl/middleware"
import { routing } from "./i18n/routing"

export default createMiddleware(routing)
```

> 📝 **Примечание**: В Next.js 16 `middleware.ts` переименован в `proxy.ts`

#### i18n/routing.ts
```typescript
import { defineRouting } from "next-intl/routing"

export const routing = defineRouting({
  locales: ["ru", "en", "uz"],
  defaultLocale: "ru",
  localePrefix: "always",
})
```

#### next.config.ts
```typescript
const withNextIntl = createNextIntlPlugin("./i18n/request.ts", {
  experimental: {
    extract: {
      sourceLocale: "ru",
    },
    messages: {
      path: "./messages",
      format: "po",
      locales: "infer",
    },
  },
})
```

## 🎨 Использование useExtracted

### В Client Components

```typescript
"use client"

import { useExtracted } from "next-intl"

export function MyComponent() {
  const t = useExtracted()

  return (
    <div>
      <h1>{t("Добро пожаловать!")}</h1>
      <p>{t("Это автоматически извлекается в .po файлы")}</p>

      {/* С интерполяцией */}
      <p>{t("Привет, {name}!", { name: "Иван" })}</p>

      {/* С rich text */}
      <p>
        {t.rich("Посетите <link>документацию</link>", {
          link: (chunks) => <a href="/docs">{chunks}</a>,
        })}
      </p>
    </div>
  )
}
```

### В Server Components

```typescript
import { getExtracted } from "next-intl/server"
import { setRequestLocale } from "next-intl/server"

type Props = {
  params: Promise<{ locale: string }>
}

export default async function Page({ params }: Props) {
  const { locale } = await params
  setRequestLocale(locale) // Для статической генерации

  const t = await getExtracted()

  return <h1>{t("Заголовок страницы")}</h1>
}
```

## 🧭 Навигация

Используйте локализованные утилиты навигации из `@/i18n/navigation`:

```typescript
import { Link, useRouter, usePathname } from "@/i18n/navigation"

// Link автоматически добавляет префикс локали
<Link href="/about">О нас</Link>
// Результат: /ru/about, /en/about, /uz/about

// Программная навигация
const router = useRouter()
router.push("/contact")

// Получить pathname без локали
const pathname = usePathname()
```

## 🔄 Переключение языков

Используйте компонент `LanguageSwitcher`:

```typescript
import { LanguageSwitcher } from "@/components/language-switcher"

export function Header() {
  return (
    <header>
      <LanguageSwitcher />
    </header>
  )
}
```

Или создайте собственный переключатель:

```typescript
"use client"

import { useLocale } from "next-intl"
import { useRouter, usePathname } from "@/i18n/navigation"

export function CustomSwitcher() {
  const locale = useLocale()
  const router = useRouter()
  const pathname = usePathname()

  const switchLocale = (newLocale: string) => {
    router.replace(pathname, { locale: newLocale })
  }

  return (
    <select value={locale} onChange={(e) => switchLocale(e.target.value)}>
      <option value="ru">Русский</option>
      <option value="en">English</option>
      <option value="uz">O'zbekcha</option>
    </select>
  )
}
```

## 📝 Работа с .po файлами

### Формат .po файла

```po
# Заголовок файла
msgid ""
msgstr ""
"Project-Id-Version: 1.0.0\n"
"Language: ru\n"
"Content-Type: text/plain; charset=UTF-8\n"

# Комментарий переводчика
#. Description for translator
#: src/components/demo.tsx:15
msgid "5VpL9Z"
msgstr "Добро пожаловать!"

# С интерполяцией
#: src/components/greeting.tsx:10
msgid "Nk7X2P"
msgstr "Привет, {name}!"
```

### Как работает автоэкстракция

1. Вы пишете код с `useExtracted()`:
   ```typescript
   const t = useExtracted()
   return <h1>{t("Привет, мир!")}</h1>
   ```

2. При запуске `bun run dev` или `bun run build`:
   - next-intl автоматически извлекает сообщения
   - Генерирует уникальные ключи (например, `"5VpL9Z"`)
   - Добавляет в `messages/ru.po` (source locale)
   - Синхронизирует другие локали (en.po, uz.po)

3. Переводчики получают .po файлы с:
   - Контекстом (комментарии)
   - Ссылками на файлы исходного кода
   - Исходными сообщениями на русском

### Преимущества .po формата

✅ **Профессиональный стандарт** - совместим с CAT-tools (Poedit, Crowdin, Weblate)
✅ **Контекст для переводчиков** - комментарии и ссылки на файлы
✅ **Плюрализация** - встроенная поддержка множественных форм
✅ **Метаданные** - версия, авторы, дата создания

## 🧪 Тестирование

### Запуск dev сервера

```bash
bun run dev
```

Приложение доступно по адресам:
- http://localhost:3002/ru - Русская версия
- http://localhost:3002/en - English version
- http://localhost:3002/uz - O'zbek versiyasi

### Демо страница

Посетите http://localhost:3002/ru/i18n-demo для демонстрации возможностей i18n.

### Проверка автоэкстракции

1. Измените текст в компоненте с `useExtracted()`
2. Сохраните файл (HMR обновит страницу)
3. Проверьте `messages/ru.po` - новые сообщения добавятся автоматически

## 🚀 Рекомендации

### DO ✅

- Используйте `useExtracted()` для нового кода
- Вызывайте `setRequestLocale()` в Server Components
- Используйте навигацию из `@/i18n/navigation`
- Добавляйте комментарии для переводчиков с помощью `.description()`

### DON'T ❌

- Не используйте `useRouter` из `next/navigation` - только из `@/i18n/navigation`
- Не хардкодьте пути с локалями - используйте `Link` компонент
- Не забывайте `generateStaticParams()` для SSG
- Не используйте `middleware.ts` - в Next.js 16 это `proxy.ts`

## 📚 Дополнительные ресурсы

- [next-intl документация](https://next-intl.dev/)
- [useExtracted руководство](https://next-intl.dev/docs/usage/extraction)
- [Gettext .po формат](https://www.gnu.org/software/gettext/manual/html_node/PO-Files.html)
- [Next.js 16 proxy.ts](https://nextjs.org/docs/app/api-reference/file-conventions/proxy)

---

**Создано с ❤️ используя next-intl v4.5+ и Next.js 16**
