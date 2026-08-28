import { producerConnection } from "@replyra/queues"

/**
 * Глобальный потолок запросов на один адрес.
 *
 * Зачем: API торчит наружу напрямую по sslip-адресу, мимо защиты Vercel, а сам
 * адрес публичен — он попадает в логи Certificate Transparency вместе с
 * TLS-сертификатом. За ним двухъядерная машина. Прикладной флуд по любому
 * маршруту клал бы её раньше, чем сработали бы точечные лимиты (вход, демо,
 * виджет), потому что те стоят уже ПОСЛЕ разбора запроса и похода в базу.
 *
 * Это не защита от объёмной атаки — пакеты всё равно доедут до сетевой карты.
 * Настоящее лечение приезжает с доменом: Cloudflare перед API. Здесь только
 * отсечка прикладного уровня, максимально дешёвая: одна команда в Redis.
 */
export const REQUEST_LIMIT_PER_MINUTE = 600

/**
 * Адрес клиента.
 *
 * Сначала x-vercel-forwarded-for: его ставит сам Vercel, и через прокси его не
 * подделать. Иначе ПРАВЫЙ конец x-forwarded-for — цепочку слева дописывает сам
 * клиент, и если ключеваться левым, злоумышленник шлёт новый фальшивый адрес
 * на каждый запрос, и лимита для него не существует.
 *
 * Та же логика уже была в modules/demo и modules/widget; это третье место, где
 * она понадобилась, — поэтому вынесена сюда.
 */
export function clientIpOf(request: Request): string {
  const vercel = request.headers.get("x-vercel-forwarded-for")
  if (vercel) {
    const first = vercel.split(",")[0]?.trim()
    if (first) return first
  }
  const fwd = request.headers.get("x-forwarded-for")
  if (fwd) {
    const chain = fwd
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean)
    const last = chain[chain.length - 1]
    if (last) return last
  }
  return request.headers.get("x-real-ip") ?? "unknown"
}

/**
 * Адрес, с которого пришло TCP-соединение, — в отличие от clientIpOf его
 * нельзя объявить заголовком.
 *
 * Перед API стоит Caddy, и он ПЕРЕЗАПИСЫВАЕТ последний элемент
 * x-forwarded-for адресом своего собеседника. Всё, что клиент дописал слева,
 * остаётся слева; правый конец — факт, а не заявление.
 */
export function peerIpOf(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for")
  const chain = (fwd ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
  return chain[chain.length - 1] ?? request.headers.get("x-real-ip") ?? "unknown"
}

/**
 * Второй потолок — на РЕАЛЬНОГО собеседника, поверх потолка на заявленный
 * адрес.
 *
 * Зачем: clientIpOf доверяет x-vercel-forwarded-for, потому что через Vercel
 * его не подделать. Но API торчит наружу и напрямую по sslip-адресу, а Caddy
 * этот заголовок не срезает — значит, стуча в обход Vercel, можно объявлять
 * себя новым адресом на каждый запрос, и потолка для тебя не существует.
 * Срезать заголовок в Caddy нельзя: тогда ВСЕ пользователи, идущие через
 * прокси Vercel, схлопнутся в один адрес и начнут делить один лимит.
 *
 * Поэтому: заявленный адрес по-прежнему даёт точность обычному пользователю,
 * а этот потолок ограничивает суммарный поток с одного соединения. Он заведомо
 * щедрый — за ним живут все браузеры, идущие через Vercel (виджет и вебхуки
 * приходят напрямую, каждый со своего адреса, и в общую корзину не попадают).
 *
 * Это по-прежнему полумера: подделать подпись Vercel мы не проверяем. Честное
 * лечение приезжает с доменом — Cloudflare перед API либо общий секрет между
 * прокси Vercel и API.
 */
export const PEER_LIMIT_PER_MINUTE = 5_000

export async function allowPeer(ip: string): Promise<boolean> {
  try {
    const minute = Math.floor(Date.now() / 60_000)
    const key = `peer:${minute}:${ip}`
    const n = await producerConnection.incr(key)
    if (n === 1) await producerConnection.expire(key, 120)
    return n <= PEER_LIMIT_PER_MINUTE
  } catch {
    return true
  }
}

/**
 * Маршруты вне потолка.
 *
 * /health — иначе мониторинг и docker healthcheck забанят сами себя.
 *
 * Вебхуки — потому что внешние сервисы шлют их пачками со своих адресов:
 * Telegram при разгребании очереди обновлений легко превышает любой разумный
 * лимит на IP, и отбитый вебхук означает потерянное сообщение покупателя.
 * Каждый из них и так защищён собственной подписью (secret_token у Telegram,
 * HMAC у Meta, md5 у Click, Basic-auth у Payme), то есть посторонний не может
 * ими воспользоваться как бесплатным каналом нагрузки.
 */
const EXEMPT = [
  "/health",
  "/telegram/webhook",
  "/instagram/webhook",
  "/whatsapp/webhook",
  "/voice/webhook",
  "/billing/click/",
  "/billing/payme",
]

export function isExemptFromRequestLimit(path: string): boolean {
  return EXEMPT.some((p) => path.startsWith(p))
}

/**
 * Уложился ли адрес в минутное окно.
 *
 * INCR + EXPIRE: инкремент атомарен, поэтому параллельные запросы не проскочат,
 * подсмотрев одно старое значение. EXPIRE только на первом — иначе окно
 * продлевалось бы бесконечно и счётчик никогда не сбрасывался.
 *
 * Redis недоступен → пропускаем. Тот же осознанный выбор, что в
 * redis-limiter.ts: превращать сбой инфраструктуры в отказ обслуживать всех —
 * хуже, чем на время остаться без потолка.
 */
export async function allowRequest(ip: string): Promise<boolean> {
  try {
    const minute = Math.floor(Date.now() / 60_000)
    const key = `req:${minute}:${ip}`
    const n = await producerConnection.incr(key)
    if (n === 1) await producerConnection.expire(key, 120)
    return n <= REQUEST_LIMIT_PER_MINUTE
  } catch {
    return true
  }
}

/**
 * Потолок на ПРОМАХИ по вебхуку — неизвестный бот или неверный секрет.
 *
 * Вебхуки исключены из общего потолка ради всплесков Telegram (см. EXEMPT
 * выше), но секрет у Telegram лежит в самой записи бота: не прочитав базу, его
 * не проверить. Из-за этого маршрут /telegram/webhook/:botId был открытым
 * каналом нагрузки на базу — любой мог гнать запросы с чужими botId, и каждый
 * стоил запроса в Postgres на двухъядерной машине, без всякого лимита.
 *
 * Считаем ТОЛЬКО промахи. Настоящий Telegram шлёт корректный botId с
 * корректным секретом и промахов не даёт, поэтому его очередь обновлений
 * этого лимита не касается вовсе — а флудеру после первых же попыток отвечают
 * ещё до похода в базу.
 */
export const WEBHOOK_MISS_LIMIT_PER_MINUTE = 60

/** Исчерпал ли адрес лимит промахов. Только чтение — счётчик не двигает. */
export async function isWebhookMissBlocked(ip: string): Promise<boolean> {
  try {
    const minute = Math.floor(Date.now() / 60_000)
    const raw = await producerConnection.get(`whmiss:${minute}:${ip}`)
    return Number(raw ?? 0) >= WEBHOOK_MISS_LIMIT_PER_MINUTE
  } catch {
    // Redis недоступен — пропускаем, как и общий потолок: отказ обслуживать
    // всех хуже, чем временно остаться без этой отсечки.
    return false
  }
}

/** Засчитать промах. Вызывается только на 404/401 — успешный вебхук не считается. */
export async function recordWebhookMiss(ip: string): Promise<void> {
  try {
    const minute = Math.floor(Date.now() / 60_000)
    const key = `whmiss:${minute}:${ip}`
    const n = await producerConnection.incr(key)
    if (n === 1) await producerConnection.expire(key, 120)
  } catch {
    // см. выше
  }
}
