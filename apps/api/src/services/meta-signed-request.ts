import { createHash, createHmac, timingSafeEqual } from "node:crypto"

/**
 * `signed_request` Meta — то, что приходит на «URL обратного вызова при
 * отзыве доступа» и «URL запроса на удаление данных» (настройки входа через
 * Instagram / Facebook). Формат: `<base64url(HMAC-SHA256)>.<base64url(JSON)>`,
 * подпись — HMAC от закодированной второй части секретом приложения.
 *
 * Возвращает null на любую неувязку: без верной подписи такой запрос мог
 * отправить кто угодно и отключить чужой аккаунт.
 */
export function parseSignedRequest(
  raw: string,
  secrets: readonly string[],
): { userId: string; issuedAt: number } | null {
  const [sigPart, bodyPart, extra] = raw.split(".")
  if (!sigPart || !bodyPart || extra !== undefined) return null

  let sig: Buffer
  try {
    sig = Buffer.from(sigPart, "base64url")
  } catch {
    return null
  }
  const valid = secrets.filter(Boolean).some((secret) => {
    const expected = createHmac("sha256", secret).update(bodyPart).digest()
    return expected.length === sig.length && timingSafeEqual(expected, sig)
  })
  if (!valid) return null

  let payload: { algorithm?: unknown; user_id?: unknown; issued_at?: unknown }
  try {
    payload = JSON.parse(Buffer.from(bodyPart, "base64url").toString("utf8"))
  } catch {
    return null
  }
  if (payload.algorithm !== "HMAC-SHA256") return null
  const userId =
    typeof payload.user_id === "string" ? payload.user_id : String(payload.user_id ?? "")
  if (!userId || userId === "undefined" || userId === "null") return null
  const issuedAt = typeof payload.issued_at === "number" ? payload.issued_at : 0
  return { userId, issuedAt }
}

/**
 * Код подтверждения удаления, который Meta показывает пользователю и по
 * которому он может справиться на нашей странице. Производный от запроса,
 * чтобы повтор того же запроса давал тот же код; сам user_id не раскрывает.
 */
export function deletionConfirmationCode(userId: string, issuedAt: number): string {
  const hex = createHash("sha256").update(`${userId}:${issuedAt}`).digest("hex")
  return `ig-${hex.slice(0, 12)}`
}
