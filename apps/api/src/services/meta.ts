import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Shared helpers for Meta platform integrations (Instagram + WhatsApp).
 *
 * Both use the same Graph API, the same Facebook OAuth app, and the same
 * webhook signature scheme (X-Hub-Signature-256 = HMAC-SHA256 of the raw body
 * with the app secret). Centralizing these avoids drift between channels.
 */

export const META_GRAPH = "https://graph.facebook.com/v21.0";

export const META_APP_ID = process.env.FB_APP_ID ?? "";
export const META_APP_SECRET = process.env.FB_APP_SECRET ?? "";
export const META_OAUTH_REDIRECT_URL =
  process.env.IG_OAUTH_REDIRECT_URL ??
  "http://localhost:3002/instagram/oauth/callback";

/** Verify Meta's HMAC-SHA256 signature of the raw request body.
 *  `signature` is the full X-Hub-Signature-256 header, e.g. "sha256=<hex>". */
export function verifyMetaSignature(
  rawBody: string,
  signature: string,
): boolean {
  if (!META_APP_SECRET) return false;
  const expected = signature.startsWith("sha256=")
    ? signature.slice(7)
    : signature;
  const hmac = createHmac("sha256", META_APP_SECRET)
    .update(rawBody)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(hmac);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Build the Facebook OAuth authorize URL. `scopes` differ per channel. */
export function buildMetaOAuthUrl(
  scopes: string,
  redirectUrl: string,
  state: string,
): string {
  const params = new URLSearchParams({
    client_id: META_APP_ID,
    redirect_uri: redirectUrl,
    response_type: "code",
    scope: scopes,
    state,
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${params}`;
}

/** Exchange an OAuth code for a short-lived user access token. */
export async function exchangeCodeForToken(code: string, redirectUrl: string): Promise<{
  accessToken: string;
}> {
  const url = `${META_GRAPH}/oauth/access_token?${new URLSearchParams({
    client_id: META_APP_ID,
    client_secret: META_APP_SECRET,
    redirect_uri: redirectUrl,
    code,
  })}`;
  const res = await fetch(url).then((r) => r.json()).catch(() => ({ error: true }));
  if ("error" in res || !res.access_token) {
    throw new Error("token_exchange_failed");
  }
  return { accessToken: res.access_token };
}
