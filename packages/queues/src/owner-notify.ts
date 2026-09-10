import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * Ссылка «получать уведомления» для владельца бизнеса:
 * t.me/<его_бот>?start=notify_<срок>_<подпись>.
 *
 * Выдаёт её API (кнопка в кабинете), проверяет воркер, когда владелец нажал
 * Start в своём боте. Подпись — HMAC от id бота и срока: ссылка годится
 * только для этого бота и только 15 минут, а таблица под одноразовые коды не
 * нужна. Кто нажал Start по свежей ссылке — тот и получает уведомления,
 * поэтому срок короткий: ссылку открывают сразу после нажатия кнопки.
 *
 * Лимит Telegram на параметр /start — 64 символа [A-Za-z0-9_-]; здесь ~40.
 */

export const NOTIFY_LINK_TTL_MS = 15 * 60 * 1000
const PREFIX = "notify_"

function sign(botId: string, exp: number, secret: string): string {
  return createHmac("sha256", secret)
    .update(`owner-notify:${botId}:${exp}`)
    .digest("base64url")
    .slice(0, 22)
}

export function makeNotifyStartPayload(botId: string, secret: string, now = Date.now()): string {
  const exp = Math.floor((now + NOTIFY_LINK_TTL_MS) / 1000)
  return `${PREFIX}${exp.toString(36)}_${sign(botId, exp, secret)}`
}

export type NotifyLinkCheck = "ok" | "expired" | "invalid" | "not-notify"

export function checkNotifyStartPayload(
  payload: string,
  botId: string,
  secret: string,
  now = Date.now(),
): NotifyLinkCheck {
  if (!payload.startsWith(PREFIX)) return "not-notify"
  const rest = payload.slice(PREFIX.length)
  const cut = rest.indexOf("_")
  if (cut <= 0) return "invalid"
  const exp = Number.parseInt(rest.slice(0, cut), 36)
  const got = rest.slice(cut + 1)
  if (!Number.isFinite(exp) || !got) return "invalid"
  const want = sign(botId, exp, secret)
  const a = Buffer.from(got)
  const b = Buffer.from(want)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return "invalid"
  return exp * 1000 < now ? "expired" : "ok"
}

/** Секрет подписи: отдельный, если задан, иначе секрет сессий (он есть и у API, и у воркера). */
export function notifyLinkSecret(): string | null {
  return process.env.OWNER_NOTIFY_SECRET || process.env.BETTER_AUTH_SECRET || null
}
