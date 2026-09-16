import "server-only"
import { headers } from "next/headers"

/**
 * Пара имён продублирована в apps/api/src/lib/client-ip.ts — там же проверка.
 */
const FORWARD_SECRET_HEADER = "x-replyra-forward-secret"
const FORWARDED_CLIENT_IP_HEADER = "x-replyra-client-ip"

/**
 * Заголовки для серверного запроса к API: адрес посетителя под общим секретом.
 *
 * Серверные вызовы (getUser, getPlatformRole, serverApi) уходят к API из
 * функции Vercel, с её egress-адреса — одного на множество посетителей. Без
 * этих заголовков API видит только его, и все посетители делят одну корзину
 * лимитов: 600 запросов в минуту на адрес и 20 на /get-session у better-auth.
 *
 * Адрес берём из x-real-ip / x-forwarded-for входящего запроса: на Vercel их
 * перезаписывает сама платформа, клиент подставить свой не может. Нет секрета
 * (локальная разработка) или адреса — не шлём ничего, API останется при
 * адресе собеседника.
 */
export async function forwardHeaders(): Promise<Record<string, string>> {
  const secret = process.env.WEB_FORWARD_SECRET
  if (!secret) return {}
  const incoming = await headers()
  const ip =
    incoming.get("x-real-ip")?.trim() || incoming.get("x-forwarded-for")?.split(",")[0]?.trim()
  if (!ip) return {}
  return { [FORWARD_SECRET_HEADER]: secret, [FORWARDED_CLIENT_IP_HEADER]: ip }
}
