import { LOCALES } from "@/i18n/locales"
import { LOCALE_COOKIE } from "@/i18n/routing"

/**
 * Корневой манифест: раньше /manifest.webmanifest отвечал 404, потому что
 * манифест живёт только в локалях (/{locale}/manifest.webmanifest, см.
 * lib/web-manifest.ts). Ссылку в <head> это не касалось — страницы всегда
 * указывают на свою локаль. Но Lighthouse и PWA-валидаторы проверяют корень
 * и честно писали «manifest 404». Отдаём редирект на манифест выбранного
 * языка: кука NEXT_LOCALE (её ставит переключатель, см. i18n/routing.ts),
 * без куки — узбекский, он defaultLocale для гостя без выбора.
 */
export function GET(request: Request): Response {
  const cookie = request.headers.get("cookie") ?? ""
  const match = cookie.match(new RegExp(`${LOCALE_COOKIE.name}=(${LOCALES.join("|")})(?:;|$)`))
  const locale = match?.[1] ?? "uz"
  return new Response(null, {
    status: 307,
    headers: { Location: `/${locale}/manifest.webmanifest` },
  })
}
