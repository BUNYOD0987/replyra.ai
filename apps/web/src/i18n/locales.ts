/**
 * Языки сайта — отдельно от routing.ts, без импортов next-intl.
 *
 * next.config.ts строит по ним правила rewrites (см. lib/blog.ts), а
 * routing.ts тянет next-intl/navigation — в загрузчике конфига его не
 * разрешить, и сборка падала. Источник правды один: routing.ts берёт
 * список отсюда.
 */
export const LOCALES = ["uz", "ru", "en"] as const
