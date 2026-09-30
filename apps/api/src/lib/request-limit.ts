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
 * Зачем: clientIpOf верит адресу, который заявил сервер сайта с верным
 * секретом. Если секрет когда-нибудь утечёт, заявлять можно будет что угодно —
 * и этот потолок останется: собеседника заголовком не объявишь. Он заведомо
 * щедрый, потому что за одним egress-адресом Vercel идут серверные запросы
 * многих посетителей (браузеры, виджет и вебхуки приходят напрямую, каждый со
 * своего адреса, и в общую корзину не попадают).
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

/**
 * Отрицательный кэш: «бота с таким id у нас нет».
 *
 * Промахи с адресов самого Telegram в счётчик выше не идут — адреса у него
 * общие для всех ботов, и блокировка задела бы наших (см. 6f79e64). Но тогда
 * чужой бот, чей вебхук направлен на /telegram/webhook/<выдуманный UUID>,
 * получал бесплатный канал нагрузки: каждое его сообщение (и каждый повтор
 * Telegram после 404) стоило запроса в Postgres. Теперь первый промах с
 * адреса Telegram запоминается по botId, следующие отбиваются одной командой
 * в Redis. Промахи с прочих адресов не запоминаются — их режет счётчик выше,
 * а ключ на каждый выдуманный UUID раздувал бы Redis, общий с очередями.
 *
 * Ложных отказов нет: id ботов — crypto.randomUUID, выдаётся при вставке
 * строки, так что id, которого не было в базе, в ней уже не появится.
 * Найденные записи не кэшируем — секрет и агент у них меняются.
 */
export const MISSING_BOT_TTL_SEC = 10 * 60

const missingBotKey = (botId: string) => `tgbot:missing:${botId}`

export async function isMissingBot(botId: string): Promise<boolean> {
  try {
    return (await producerConnection.exists(missingBotKey(botId))) === 1
  } catch {
    // Redis недоступен — идём в базу, как раньше.
    return false
  }
}

export async function rememberMissingBot(botId: string): Promise<void> {
  try {
    await producerConnection.set(missingBotKey(botId), "1", "EX", MISSING_BOT_TTL_SEC)
  } catch {
    // см. выше
  }
}
