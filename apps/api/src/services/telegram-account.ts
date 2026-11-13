import { db, schema } from "@replyra/db"
import type { TelegramAccount } from "@replyra/db/schema"
import { producerConnection } from "@replyra/queues"
import { decryptSecret, encryptSecret } from "@replyra/shared"
import { and, eq } from "drizzle-orm"
import type { TelegramClient } from "telegram"

/**
 * Connecting a customer's PERSONAL Telegram account over MTProto.
 *
 * Telegram's login is a conversation, not a request: phone → code → (2FA
 * password) → session. Each step needs the same connected client and the
 * `phoneCodeHash` from the previous one, so the half-finished login is parked
 * in Redis between HTTP calls, keyed by an opaque id.
 *
 * What is deliberately NOT done here:
 *
 * - The 2FA cloud password is never written anywhere. It arrives, completes
 *   `checkPassword`, and dies with the request. A stored session can be killed
 *   by the account owner from Settings → Devices; a stored password cannot —
 *   it IS the account.
 * - Neither the password nor the session string is ever logged, including in
 *   error paths. Errors are reduced to Telegram's own error code.
 */

const API_ID = Number(process.env.TELEGRAM_API_ID ?? 0)
const API_HASH = process.env.TELEGRAM_API_HASH ?? ""

export class TelegramAccountError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "TelegramAccountError"
  }
}

export function isMtprotoConfigured(): boolean {
  return API_ID > 0 && API_HASH.length > 0
}

/* ── Pending login state (Redis, short-lived) ──────── */

type PendingLogin = {
  workspaceId: string
  agentId: string | null
  phone: string
  phoneCodeHash: string
  /** Session string from the client that requested the code — the same
   *  connection has to finish the login, so its auth key travels with it. */
  session: string
}

/** A login the user has to finish by hand; 10 minutes is generous. */
const PENDING_TTL_SECONDS = 600
const pendingKey = (id: string) => `tg:login:${id}`

// Незавершённый вход содержит StringSession — полный auth key аккаунта, тот же
// секрет, что при записи в БД шифруется AES-256-GCM. В Redis он лежал открытым
// текстом десять минут: дамп памяти, бэкап или лишний доступ к Redis отдавал
// полный доступ к личному Telegram владельца. Шифруем так же.
async function putPending(data: PendingLogin): Promise<string> {
  const id = crypto.randomUUID()
  await producerConnection.set(
    pendingKey(id),
    encryptSecret(JSON.stringify(data)),
    "EX",
    PENDING_TTL_SECONDS,
  )
  return id
}

async function takePending(id: string): Promise<PendingLogin | null> {
  if (!id) return null
  const raw = await producerConnection.get(pendingKey(id))
  if (!raw) return null
  try {
    return JSON.parse(decryptSecret(raw)) as PendingLogin
  } catch {
    // Запись из прошлой версии (открытым текстом) или повреждённая — считаем
    // вход несостоявшимся, человек начнёт заново.
    return null
  }
}

async function dropPending(id: string): Promise<void> {
  await producerConnection.del(pendingKey(id))
}

/**
 * Nudge the queue process to reconcile its live MTProto connections now.
 *
 * The worker also re-reads the account list on a timer, so this is an
 * optimisation, not a requirement — a lost notification costs at most one sync
 * interval, never a connection. Failure is therefore swallowed: a Redis blip
 * must not fail a login the user just completed successfully.
 */
const ACCOUNTS_EVENT_CHANNEL = "replyra:tg-accounts"
async function announceAccountsChanged(): Promise<void> {
  await producerConnection.publish(ACCOUNTS_EVENT_CHANNEL, "changed").catch(() => {})
}

/* ── Login steps ───────────────────────────────────── */

/**
 * GramJS is imported lazily, not at module load. Its `websocket` dependency
 * drags in optional native modules whose mere resolution has crashed the API
 * at boot on Linux/Bun — and this channel is dormant until a workspace
 * actually connects a personal account, so the API must not pay (or risk)
 * anything for it on the startup path.
 */
async function gramjs() {
  const [{ Api, TelegramClient }, { StringSession }] = await Promise.all([
    import("telegram"),
    import("telegram/sessions"),
  ])
  return { Api, TelegramClient, StringSession }
}

async function newClient(session: string): Promise<TelegramClient> {
  const { TelegramClient, StringSession } = await gramjs()
  return new TelegramClient(new StringSession(session), API_ID, API_HASH, {
    connectionRetries: 3,
    // The account owner sees this in Settings → Devices. Name it after us so a
    // session they did not expect is identifiable rather than mysterious.
    deviceModel: "Replyra",
    appVersion: "1.0",
  })
}

/** Telegram's own error string is safe to surface; anything else is not. */
function telegramErrorCode(e: unknown): string {
  const msg = e instanceof Error ? e.message : ""
  if (/PHONE_NUMBER_INVALID/.test(msg)) return "phone_invalid"
  if (/PHONE_NUMBER_BANNED/.test(msg)) return "phone_banned"
  if (/PHONE_CODE_INVALID|PHONE_CODE_EMPTY/.test(msg)) return "code_invalid"
  if (/PHONE_CODE_EXPIRED/.test(msg)) return "code_expired"
  if (/PASSWORD_HASH_INVALID/.test(msg)) return "password_invalid"
  // GramJS не оставляет строку FLOOD_WAIT в message: он превращает ошибку в
  // FloodWaitError с текстом «A wait of N seconds is required» и полем
  // seconds. Матч по тексту не срабатывал никогда — человек видел общую
  // ошибку вместо «Telegram просит подождать N секунд».
  if (typeof (e as { seconds?: unknown }).seconds === "number") return "flood_wait"
  if (/FLOOD_WAIT|A wait of \d+ seconds/i.test(msg)) return "flood_wait"
  return "login_failed"
}

/** Step 1 — ask Telegram to send the login code to `phone`. */
export async function startLogin(
  workspaceId: string,
  agentId: string | null,
  phone: string,
): Promise<{ pendingId: string }> {
  if (!isMtprotoConfigured()) throw new TelegramAccountError("mtproto_not_configured")

  const { Api } = await gramjs()
  const client = await newClient("")
  try {
    await client.connect()
    const sent = await client.invoke(
      new Api.auth.SendCode({
        phoneNumber: phone,
        apiId: API_ID,
        apiHash: API_HASH,
        settings: new Api.CodeSettings({}),
      }),
    )
    const phoneCodeHash = (sent as { phoneCodeHash?: string }).phoneCodeHash
    if (!phoneCodeHash) throw new TelegramAccountError("login_failed")

    const pendingId = await putPending({
      workspaceId,
      agentId,
      phone,
      phoneCodeHash,
      session: String(client.session.save()),
    })
    return { pendingId }
  } catch (e) {
    if (e instanceof TelegramAccountError) throw e
    throw new TelegramAccountError(telegramErrorCode(e))
  } finally {
    await client.disconnect().catch(() => {})
  }
}

/**
 * Step 2 — submit the code, and the 2FA password if the account has one.
 *
 * `password` is used and discarded: it completes checkPassword and is never
 * persisted, echoed, or logged. Returns `needsPassword` so the UI can ask for
 * it only when Telegram actually demands it.
 */
export async function completeLogin(
  workspaceId: string,
  pendingId: string,
  code: string,
  password?: string,
): Promise<{ needsPassword: true } | { account: TelegramAccount }> {
  if (!isMtprotoConfigured()) throw new TelegramAccountError("mtproto_not_configured")

  const pending = await takePending(pendingId)
  if (!pending) throw new TelegramAccountError("login_expired")
  // A pending login can only be completed from the workspace that started it.
  // Same error as an expired id — existence must not leak across workspaces.
  if (pending.workspaceId !== workspaceId) throw new TelegramAccountError("login_expired")

  const { Api } = await gramjs()
  const client = await newClient(pending.session)
  try {
    await client.connect()

    try {
      await client.invoke(
        new Api.auth.SignIn({
          phoneNumber: pending.phone,
          phoneCodeHash: pending.phoneCodeHash,
          phoneCode: code,
        }),
      )
    } catch (e) {
      const msg = e instanceof Error ? e.message : ""
      if (!/SESSION_PASSWORD_NEEDED/.test(msg)) throw e
      // 2FA is on. Without the cloud password the login stops here — exactly
      // what Telegram's "incomplete login" notice describes.
      if (!password) return { needsPassword: true }
      await client.signInWithPassword(
        { apiId: API_ID, apiHash: API_HASH },
        {
          password: async () => password,
          onError: (err) => {
            throw err
          },
        },
      )
    }

    const me = (await client.getMe()) as { id?: unknown; username?: string }
    const sessionString = String(client.session.save())

    const values = {
      workspaceId: pending.workspaceId,
      agentId: pending.agentId,
      phone: pending.phone,
      tgUserId: me?.id ? String(me.id) : null,
      tgUsername: me?.username ?? null,
      sessionEncrypted: encryptSecret(sessionString),
      status: "active",
      lastError: null,
    }
    // Reconnecting the same number replaces the old session rather than
    // colliding on (workspaceId, phone).
    const [row] = await db
      .insert(schema.telegramAccounts)
      .values(values)
      .onConflictDoUpdate({
        target: [schema.telegramAccounts.workspaceId, schema.telegramAccounts.phone],
        set: values,
      })
      .returning()

    await dropPending(pendingId)
    await announceAccountsChanged()
    return { account: row }
  } catch (e) {
    if (e instanceof TelegramAccountError) throw e
    throw new TelegramAccountError(telegramErrorCode(e))
  } finally {
    await client.disconnect().catch(() => {})
  }
}

/* ── CRUD ──────────────────────────────────────────── */

export async function listAccounts(workspaceId: string): Promise<TelegramAccount[]> {
  return db
    .select()
    .from(schema.telegramAccounts)
    .where(eq(schema.telegramAccounts.workspaceId, workspaceId))
}

/**
 * Переключатель «отвечать контактам» для подключённого аккаунта.
 *
 * Воркспейс в условии — граница арендатора: чужой аккаунт не меняется, а
 * вызывающий получает false и отвечает 404. Воркер подхватывает значение по
 * событию сразу, а при потерянном событии — на ближайшей сверке.
 */
export async function setReplyToContacts(
  workspaceId: string,
  accountId: string,
  replyToContacts: boolean,
): Promise<boolean> {
  const updated = await db
    .update(schema.telegramAccounts)
    .set({ replyToContacts })
    .where(
      and(
        eq(schema.telegramAccounts.id, accountId),
        eq(schema.telegramAccounts.workspaceId, workspaceId),
      ),
    )
    .returning({ id: schema.telegramAccounts.id })
  if (updated.length === 0) return false
  await announceAccountsChanged()
  return true
}

/**
 * Disconnect and forget. Best-effort `auth.logOut` kills the session on
 * Telegram's side too — dropping our row alone would leave a live session the
 * owner can only find under Settings → Devices.
 */
export async function deleteAccount(workspaceId: string, accountId: string): Promise<void> {
  const [row] = await db
    .select()
    .from(schema.telegramAccounts)
    .where(
      and(
        eq(schema.telegramAccounts.id, accountId),
        eq(schema.telegramAccounts.workspaceId, workspaceId),
      ),
    )
    .limit(1)
  if (!row) return

  if (isMtprotoConfigured()) {
    const { decryptSecret } = await import("@replyra/shared")
    const { Api } = await gramjs()
    const client = await newClient(decryptSecret(row.sessionEncrypted))
    try {
      await client.connect()
      await client.invoke(new Api.auth.LogOut())
    } catch {
      // Session may already be dead; never log — the message can carry session data.
      console.error("[telegram-account] logOut failed for account", accountId)
    } finally {
      await client.disconnect().catch(() => {})
    }
  }

  await db
    .delete(schema.telegramAccounts)
    .where(
      and(
        eq(schema.telegramAccounts.id, accountId),
        eq(schema.telegramAccounts.workspaceId, workspaceId),
      ),
    )
  await announceAccountsChanged()
}
