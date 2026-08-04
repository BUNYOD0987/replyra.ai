import { createNavigation } from "next-intl/navigation"
import { defineRouting } from "next-intl/routing"

export const routing = defineRouting({
  locales: ["uz", "ru", "en"],
  // Узбекский остаётся языком по умолчанию: сайт для Узбекистана, и гость,
  // о котором мы ничего не знаем, попадает на узбекскую версию.
  defaultLocale: "uz",
  localePrefix: "always",
  // Определение языка. Стояло `false` с самого первого коммита каркаса и
  // никем не пересматривалось, а следствие было такое: корень `/` уводил на
  // /uz ВСЕГДА — ни Accept-Language, ни кука NEXT_LOCALE не значили ничего.
  // Причём куку сайт ставит сам при каждом переключении языка, то есть
  // русскоязычный клиент выбирал русский, возвращался — и снова видел
  // узбекскую страницу. Теперь порядок такой: кука (осознанный выбор
  // человека) → Accept-Language → defaultLocale.
  localeDetection: true,
})

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing)
