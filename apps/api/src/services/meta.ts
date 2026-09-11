import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * Shared helpers for Meta platform integrations (Instagram + WhatsApp).
 *
 * Both use the same Graph API, the same Facebook OAuth app, and the same
 * webhook signature scheme (X-Hub-Signature-256 = HMAC-SHA256 of the raw body
 * with the app secret). Centralizing these avoids drift between channels.
 */

export const META_GRAPH = "https://graph.facebook.com/v21.0"

export const META_APP_ID = process.env.FB_APP_ID ?? ""
export const META_APP_SECRET = process.env.FB_APP_SECRET ?? ""
export const META_OAUTH_REDIRECT_URL =
  process.env.IG_OAUTH_REDIRECT_URL ??
  `${process.env.API_URL ?? "http://localhost:3002"}/instagram/oauth/callback`

/** Verify Meta's HMAC-SHA256 signature of the raw request body.
 *  `signature` is the full X-Hub-Signature-256 header, e.g. "sha256=<hex>".
 *  Decodes the hex digests to bytes so the timing-safe compare is over the
 *  actual HMAC bytes (not the UTF-8 of the hex string). */
export function verifyMetaSignature(rawBody: string, signature: string): boolean {
  // Вебхуки входа через Instagram Meta подписывает секретом приложения; по
  // документации — общим (FB_APP_SECRET), но на практике встречается и секрет
  // Instagram-приложения. Принимаем подпись любым из двух — оба наши.
  const secrets = [META_APP_SECRET, process.env.INSTAGRAM_APP_SECRET ?? ""].filter(Boolean)
  const expected = signature.startsWith("sha256=") ? signature.slice(7) : signature
  const a = Buffer.from(expected, "hex")
  return secrets.some((secret) => {
    const b = Buffer.from(createHmac("sha256", secret).update(rawBody).digest("hex"), "hex")
    // Different lengths means at least one is malformed hex — never equal.
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
  })
}

/**
 * Идентификатор конфигурации «Входа через Facebook для компаний». Meta перевела
 * бизнес-сценарии (Instagram DM, WhatsApp) на этот вход: права там заданы в
 * самой конфигурации, а не в параметре `scope`, и приложение с настроенным
 * бизнес-входом на классический запрос отвечает отказом. Один и тот же
 * идентификатор годится обоим каналам — конфигурация покрывает оба набора прав.
 * Пусто = классический флоу (так работает до перевода приложения на бизнес-вход).
 */
export const META_LOGIN_CONFIG_ID = process.env.META_LOGIN_CONFIG_ID ?? ""

/** Build the Facebook OAuth authorize URL. `scopes` differ per channel. */
export function buildMetaOAuthUrl(scopes: string, redirectUrl: string, state: string): string {
  const params = new URLSearchParams({
    client_id: META_APP_ID,
    redirect_uri: redirectUrl,
    response_type: "code",
    state,
  })
  if (META_LOGIN_CONFIG_ID) {
    // Права берутся из конфигурации; `scope` рядом с config_id Meta игнорирует,
    // а с ним запрос ещё и отвергается как противоречивый.
    params.set("config_id", META_LOGIN_CONFIG_ID)
  } else {
    params.set("scope", scopes)
  }
  return `https://www.facebook.com/v21.0/dialog/oauth?${params}`
}

/** Exchange an OAuth code for a short-lived user access token (~1 hour). */
export async function exchangeCodeForToken(
  code: string,
  redirectUrl: string,
): Promise<{
  accessToken: string
}> {
  const url = `${META_GRAPH}/oauth/access_token?${new URLSearchParams({
    client_id: META_APP_ID,
    client_secret: META_APP_SECRET,
    redirect_uri: redirectUrl,
    code,
  })}`
  const res = await fetch(url)
    .then((r) => r.json())
    .catch(() => ({ error: true }))
  if ("error" in res || !res.access_token) {
    throw new Error("token_exchange_failed")
  }
  return { accessToken: res.access_token }
}

/**
 * Exchange a short-lived user token for a long-lived one (~60 days, refreshable).
 * Called right after {@link exchangeCodeForToken} so the stored token doesn't
 * expire within an hour of the OAuth flow. Falls back to the short-lived token
 * if the app lacks the right permissions or the exchange fails — the caller
 * still gets a working token, just shorter-lived.
 *
 * Graph API: GET /oauth/access_token?grant_type=fb_exchange_token&...
 */
export async function exchangeForLongLivedToken(shortLivedToken: string): Promise<string> {
  const url = `${META_GRAPH}/oauth/access_token?${new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: META_APP_ID,
    client_secret: META_APP_SECRET,
    fb_exchange_token: shortLivedToken,
  })}`
  const res = await fetch(url)
    .then((r) => r.json())
    .catch(() => ({ error: true }))
  if ("error" in res || !res.access_token) {
    // Best-effort: return the short-lived token rather than failing the whole
    // connect flow. The account still works; it just needs reconnecting sooner.
    return shortLivedToken
  }
  return res.access_token as string
}
