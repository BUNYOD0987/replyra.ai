/**
 * Вход через Instagram (Instagram API with Instagram Login).
 *
 * Прежний путь — вход через Facebook — требовал, чтобы Instagram клиента был
 * привязан к странице Facebook, а у магазинов в Узбекистане её чаще всего нет:
 * подключение обрывалось на «нет бизнес-аккаунта». Здесь человек входит прямо
 * в Instagram, страница не нужна, а в заявку Meta идут два разрешения вместо
 * пяти.
 *
 * Включается, когда на сервере заданы ключи Instagram-приложения
 * (INSTAGRAM_APP_ID / INSTAGRAM_APP_SECRET — со страницы «Настройка API для
 * входа в Instagram», это НЕ ключи Facebook-приложения). Без них остаётся
 * вход через Facebook — откат одной переменной.
 *
 * Токен живёт ~60 дней; продлевает его воркер (apps/queue → instagram-tokens).
 */

export const IG_GRAPH = "https://graph.instagram.com/v25.0"
const IG_AUTHORIZE = "https://www.instagram.com/oauth/authorize"
const IG_TOKEN = "https://api.instagram.com/oauth/access_token"
const IG_LONG_LIVED = "https://graph.instagram.com/access_token"

/** Только то, что нужно для директа: меньше разрешений — проще проверка Meta. */
export const IG_LOGIN_SCOPES = [
  "instagram_business_basic",
  "instagram_business_manage_messages",
  "instagram_business_manage_comments",
]

export const igLoginConfig = () => ({
  appId: process.env.INSTAGRAM_APP_ID ?? "",
  appSecret: process.env.INSTAGRAM_APP_SECRET ?? "",
})

export const igLoginEnabled = () => {
  const c = igLoginConfig()
  return Boolean(c.appId && c.appSecret)
}

export class InstagramLoginError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "InstagramLoginError"
  }
}

export function buildInstagramLoginUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: igLoginConfig().appId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: IG_LOGIN_SCOPES.join(","),
    state,
  })
  return `${IG_AUTHORIZE}?${params}`
}

type Fetch = typeof fetch

/**
 * Код из редиректа → долгий токен и профиль аккаунта.
 *
 * Три запроса: код → короткий токен (1 час) → долгий (~60 дней) → /me.
 * Идентификатор берём из /me (`user_id`), а не из ответа на обмен кода: там
 * app-scoped id, а вебхуки и Send API адресуют аккаунт его профессиональным
 * id — с чужим id входящие сообщения просто не находили бы аккаунт. App-scoped
 * id тоже сохраняем: под ним приходят deauthorize и запрос на удаление данных.
 */
export async function connectWithInstagramCode(
  rawCode: string,
  redirectUri: string,
  f: Fetch = fetch,
): Promise<{
  accessToken: string
  expiresAt: Date
  igUserId: string
  igAppUserId: string | null
  igUsername: string | null
}> {
  const { appId, appSecret } = igLoginConfig()
  // Instagram дописывает к коду «#_» — это не часть кода.
  const code = rawCode.replace(/#_$/, "")

  const short = await f(IG_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code,
    }),
  })
    .then((r) => r.json() as Promise<{ access_token?: string; user_id?: string | number }>)
    .catch(() => ({}) as { access_token?: string; user_id?: string | number })
  if (!short.access_token) throw new InstagramLoginError("token_exchange_failed")

  const long = await f(
    `${IG_LONG_LIVED}?${new URLSearchParams({
      grant_type: "ig_exchange_token",
      client_secret: appSecret,
      access_token: short.access_token,
    })}`,
  )
    .then((r) => r.json() as Promise<{ access_token?: string; expires_in?: number }>)
    .catch(() => ({}) as { access_token?: string; expires_in?: number })
  if (!long.access_token) throw new InstagramLoginError("token_exchange_failed")

  const me = await f(`${IG_GRAPH}/me?fields=user_id,username`, {
    headers: { authorization: `Bearer ${long.access_token}` },
  })
    .then((r) => r.json() as Promise<{ user_id?: string | number; username?: string }>)
    .catch(() => ({}) as { user_id?: string | number; username?: string })
  // Личный (не профессиональный) аккаунт писать в директ через API не может.
  if (!me.user_id) throw new InstagramLoginError("no_instagram_business_account")

  return {
    accessToken: long.access_token,
    expiresAt: new Date(Date.now() + (long.expires_in ?? 60 * 24 * 3600) * 1000),
    igUserId: String(me.user_id),
    igAppUserId: short.user_id ? String(short.user_id) : null,
    igUsername: me.username ?? null,
  }
}

/** Подписать аккаунт на входящие сообщения — без этого вебхуки не придут. */
export async function subscribeInstagramMessages(accessToken: string, f: Fetch = fetch) {
  const res = await f(`${IG_GRAPH}/me/subscribed_apps?subscribed_fields=messages,comments`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}` },
  })
    .then((r) => r.json() as Promise<{ success?: boolean }>)
    .catch(() => ({}) as { success?: boolean })
  if (!res.success) throw new InstagramLoginError("subscribe_failed")
}

export async function unsubscribeInstagramMessages(accessToken: string, f: Fetch = fetch) {
  await f(`${IG_GRAPH}/me/subscribed_apps`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${accessToken}` },
  }).catch(() => {})
}
