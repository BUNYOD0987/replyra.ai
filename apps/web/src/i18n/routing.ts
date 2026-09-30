import { createNavigation } from "next-intl/navigation"
import { defineRouting } from "next-intl/routing"
import { LOCALES } from "./locales"

// Кука выбранного языка: имя — по умолчанию next-intl, его же пишет
// switchLocale. Год, а не сессия (next-intl 4 по умолчанию ставит
// сессионную): выбор языка терялся при каждом закрытии браузера.
export const LOCALE_COOKIE = { name: "NEXT_LOCALE", maxAge: 60 * 60 * 24 * 365 } as const

export const routing = defineRouting({
  locales: LOCALES,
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
  // Заголовок Link с hreflang от middleware выключен. Он был третьим
  // источником языковых версий и спорил с двумя другими: x-default в нём —
  // адрес без локали (/about), который отвечает 307, а в <head> и карте
  // сайта — /uz/about. К тому же middleware ставил его вслепую, на любой
  // ответ: 404, кабинет, вход. Языковые версии страницы объявляют только
  // <head> (buildPageMetadata) и sitemap.xml — из одного hreflangAlternates.
  alternateLinks: false,
  localeCookie: LOCALE_COOKIE,
})

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing)
