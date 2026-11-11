import { timingSafeEqual } from "node:crypto"
import { isIP } from "node:net"

/**
 * Заголовки, которыми сервер сайта сообщает API адрес посетителя.
 *
 * Серверные запросы Next (getUser, getPlatformRole, serverApi) уходят к API из
 * функций Vercel, то есть с его egress-адреса — одного на множество
 * посетителей. Без передачи настоящего адреса все они делят одну корзину:
 * потолок 600/мин (request-limit.ts) и лимит better-auth на /get-session (20/мин на адрес)
 * — и при росте трафика людей выкидывало бы на вход из-за чужих навигаций.
 *
 * Заявленному адресу верим ТОЛЬКО при верном общем секрете (WEB_FORWARD_SECRET
 * у веба и у API). Раньше здесь доверяли x-vercel-forwarded-for, но с переезда
 * на поддомен (08.09) браузер ходит к API напрямую, мимо Vercel, а серверные
 * запросы сайта этот заголовок сами не ставили: надёжного источника у него не
 * осталось, а подделать его мог любой — объявляя себя новым адресом на каждый
 * запрос.
 *
 * Пара имён продублирована в apps/web/src/lib/api-forward.ts.
 */
export const FORWARD_SECRET_HEADER = "x-replyra-forward-secret"
export const FORWARDED_CLIENT_IP_HEADER = "x-replyra-client-ip"

/**
 * Перед API может стоять ещё один наш прокси (Cloudflare, балансировщик) —
 * каждый дописывает себя в x-forwarded-for, и нужный адрес сдвигается на
 * столько же позиций от правого конца. Сейчас перед API только Caddy: 0.
 */
const TRUSTED_PROXY_HOPS = Number(process.env.TRUSTED_PROXY_HOPS ?? 0)

/** Пришёл ли запрос от нашего сервера сайта. Секрет не задан — не верим никому. */
export function hasValidForwardSecret(
  request: Request,
  secret = process.env.WEB_FORWARD_SECRET,
): boolean {
  const header = request.headers.get(FORWARD_SECRET_HEADER)
  if (!secret || !header) return false
  const a = Buffer.from(header)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Запрос пришёл от нашего сервера сайта по внутренней сети Docker, а не
 * снаружи.
 *
 * Снаружи в API можно попасть только через Caddy (порт контейнера наружу не
 * опубликован), а Caddy на каждый запрос пишет x-forwarded-for — убрать его
 * клиент не может. Значит, запрос без этого заголовка родился внутри сети, а
 * верный секрет говорит, что это именно сайт, а не кто-то ещё из контейнеров.
 * Одного секрета мало: утёкший секрет можно прислать и снаружи, но тогда
 * x-forwarded-for будет на месте.
 */
export function isInternalWebCall(
  request: Request,
  secret = process.env.WEB_FORWARD_SECRET,
): boolean {
  return !request.headers.get("x-forwarded-for") && hasValidForwardSecret(request, secret)
}

/**
 * Адрес клиента.
 *
 * 1. Адрес, заявленный сервером сайта, — если секрет верен и это правда IP.
 *    Неверный секрет запрос НЕ отклоняет: заявка просто игнорируется, и
 *    срабатывает п. 2. Иначе рассинхрон секрета при деплое валил бы кабинет.
 * 2. ПРАВЫЙ конец x-forwarded-for — его пишет Caddy адресом своего
 *    собеседника. Цепочку слева дописывает сам клиент, и если ключеваться
 *    левым, злоумышленник шлёт новый фальшивый адрес на каждый запрос.
 */
export function clientIpOf(request: Request, secret = process.env.WEB_FORWARD_SECRET): string {
  const claimed = request.headers.get(FORWARDED_CLIENT_IP_HEADER)?.trim()
  if (claimed && isIP(claimed) && hasValidForwardSecret(request, secret)) return claimed
  const fwd = request.headers.get("x-forwarded-for")
  if (fwd) {
    const chain = fwd
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean)
    const ip = chain[chain.length - 1 - TRUSTED_PROXY_HOPS]
    if (ip) return ip
  }
  return request.headers.get("x-real-ip") ?? "unknown"
}

/**
 * Копия запроса для better-auth, где FORWARDED_CLIENT_IP_HEADER — уже
 * проверенный адрес (auth.ts читает только его).
 *
 * better-auth берёт IP из заголовков по списку и проверить секрет не умеет.
 * Поэтому решение принимаем здесь: что бы ни прислал клиент в этом заголовке,
 * оно перезаписывается результатом clientIpOf, а сам секрет дальше не идёт.
 */
export function withResolvedClientIp(
  request: Request,
  secret = process.env.WEB_FORWARD_SECRET,
): Request {
  const ip = clientIpOf(request, secret)
  // Копия, и заголовки правим уже у неё. Не `new Request(request, { headers })`:
  // Bun, получив пустой объект заголовков, молча берёт заголовки оригинала, и
  // удаление не срабатывает. Тело при этом остаётся читаемым и в оригинале —
  // onAfterHandle в modules/auth/plugin.ts читает его после ответа.
  const copy = new Request(request)
  copy.headers.delete(FORWARD_SECRET_HEADER)
  if (isIP(ip)) copy.headers.set(FORWARDED_CLIENT_IP_HEADER, ip)
  else copy.headers.delete(FORWARDED_CLIENT_IP_HEADER)
  return copy
}
