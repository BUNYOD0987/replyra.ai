/**
 * Прежний адрес прода, с которого нужно уводить на домен.
 *
 * После переезда на replyra.flexart.app старый `replyra-app.vercel.app`
 * остался живым: Vercel держит его системным алиасом проекта. Лендинг там
 * открывается как ни в чём не бывало, а вот кабинет — нет: сессионная кука
 * теперь принадлежит домену `.replyra.flexart.app`, и CORS API пускает только
 * его. Человек со старой закладкой попадал на страницу входа, вводил верный
 * пароль и возвращался на неё же, без единого слова почему.
 *
 * Поэтому уводим постоянным редиректом, сохраняя путь и параметры: закладки и
 * ссылки из старых писем продолжают работать, а поисковик переносит вес на
 * новый адрес (одного canonical для этого мало).
 */
const LEGACY_HOSTS = new Set(["replyra-app.vercel.app"])

/**
 * Куда увести запрос, или null — если хост нормальный.
 *
 * Превью-деплои (`replyra-<хеш>-flex27853…vercel.app`) НЕ трогаем: там свой
 * адрес по замыслу, и редирект сделал бы их бессмысленными. Поэтому список
 * точный, а не «всё, что кончается на vercel.app».
 */
export function legacyRedirectTarget(host: string | null, url: URL): string | null {
  if (!host || !LEGACY_HOSTS.has(host.toLowerCase())) return null
  const target = new URL(url.toString())
  target.protocol = "https:"
  target.host = "replyra.flexart.app"
  target.port = ""
  return target.toString()
}
