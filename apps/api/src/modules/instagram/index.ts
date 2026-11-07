import { type InstagramInboundPayload, QUEUE, getQueue } from "@replyra/queues"
import { Elysia, t } from "elysia"
import { getAgent } from "../../services/agents"
import {
  InstagramError,
  buildOAuthUrl,
  connectAccount,
  connectInstagramLoginAccount,
  deleteAccount,
  exchangeCodeForToken,
  getAccountByIgUserId,
  listAccounts,
  listPagesWithInstagram,
  purgeAccountsByIgUserId,
  revokeAccountsByIgUserId,
} from "../../services/instagram"
import { igLoginEnabled } from "../../services/instagram-login"
import {
  type MetaCommentChange,
  type MetaMessagingEvent,
  parseInstagramComment,
  parseInstagramMessage,
} from "../../services/instagram-webhook"
import { verifyMetaSignature } from "../../services/meta"
import { deletionConfirmationCode, parseSignedRequest } from "../../services/meta-signed-request"
import { consumeOAuthState, createOAuthState } from "../../services/oauth-state"
import { checkChannelLimit } from "../../services/plan-limits"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * Instagram channel — Meta Graph API (v21.0).
 *
 * Unlike Telegram, Meta delivers ALL account events to ONE global webhook
 * (`/instagram/webhook`), and routing is done by the recipient IG user id
 * inside the payload. Signature is verified via X-Hub-Signature-256
 * (HMAC-SHA256 of the raw body with the app secret), not a shared header.
 */
// Секреты, которыми Meta могла подписать запрос: приложения Instagram и общего.
const metaSecrets = () =>
  [process.env.INSTAGRAM_APP_SECRET ?? "", process.env.FB_APP_SECRET ?? ""].filter(Boolean)

export const instagramModule = new Elysia({
  prefix: "/instagram",
  tags: ["instagram"],
})
  /* ── Public webhook (NO auth) — must be registered BEFORE authPlugin,
       whose .mount(better-auth) installs a sub-handler. ──────────── */

  // GET: Meta's subscription verification handshake. Meta sends the app-level
  // verify token configured in the FB dashboard — we must compare it, not just
  // check it's truthy, or any caller could complete the subscription.
  .get(
    "/webhook",
    ({ query, set }) => {
      const q = query as Record<string, string>
      const expected = process.env.META_VERIFY_TOKEN
      if (q["hub.mode"] === "subscribe" && expected && q["hub.verify_token"] === expected) {
        return q["hub.challenge"]
      }
      set.status = 403
      return { error: "verification_failed" }
    },
    {
      query: t.Any(),
      detail: { summary: "Meta webhook verification handshake" },
    },
  )

  // POST: incoming events from Meta. Signature checked against the RAW request
  // body (exact bytes Meta signed) — NOT a re-serialized JSON string, which
  // can differ in key order/whitespace and fail HMAC verification.
  .post(
    "/webhook",
    async ({ request, set }) => {
      const sig = request.headers.get("x-hub-signature-256") ?? ""
      const rawBody = await request.text()
      if (!verifyMetaSignature(rawBody, sig)) {
        // Без этой строки неверный секрет неотличим от «Meta ничего не шлёт».
        console.warn(`[instagram] webhook: подпись не сошлась (${sig ? "есть" : "нет"} заголовка)`)
        set.status = 401
        return { error: "bad_signature" }
      }

      const payload = JSON.parse(rawBody) as {
        entry?: Array<{
          id?: string
          messaging?: Array<MetaMessagingEvent>
          changes?: Array<MetaCommentChange>
        }>
      }
      const entries = payload.entry ?? []
      // Только счётчики и поля, без текста и id: видно, доходят ли события вообще.
      console.info(
        `[instagram] webhook: ${entries.length} entry, ${entries.reduce((n, e) => n + (e.messaging?.length ?? 0), 0)} messaging, changes=${
          entries.flatMap((e) => e.changes?.map((c) => c.field ?? "?") ?? []).join(",") || "-"
        }`,
      )
      for (const entry of entries) {
        // Комментарии под постами: entry.id — сам аккаунт, которому пишут.
        for (const change of entry.changes ?? []) {
          if (!entry.id) continue
          const comment = parseInstagramComment(change, entry.id)
          if (!comment) continue
          const account = await getAccountByIgUserId(entry.id)
          if (!account?.agentId) continue
          const inbound: InstagramInboundPayload = {
            accountId: account.id,
            workspaceId: account.workspaceId,
            agentId: account.agentId,
            senderId: comment.senderId,
            senderName: comment.senderName,
            text: comment.text,
            commentId: comment.commentId,
          }
          // Повторная доставка того же комментария не даст второго ответа.
          await getQueue(QUEUE.instagramInbound).add("inbound", inbound, {
            jobId: `ig:${account.id}:c:${comment.commentId}`,
          })
        }

        const messages = entry.messaging ?? []
        for (const ev of messages) {
          const recipientId = ev.recipient?.id
          const senderId = ev.sender?.id
          if (!recipientId || !senderId) continue
          // Текст, вложение или ответ на историю; эхо, удалённые и пустые — null.
          const parsed = parseInstagramMessage(ev)
          if (!parsed) continue
          if (ev.message?.attachments?.length) {
            // Только типы, без ссылок и текста: формат стикеров и рилсов Meta
            // документирует скупо — по этим строкам правим разбор.
            const types = ev.message.attachments.map((a) => a.type ?? "?").join(",")
            console.info(
              `[instagram] вложение: ${types} → ${parsed.attachment?.kind}${parsed.attachment?.url ? "" : " (без ссылки)"}`,
            )
          }

          const account = await getAccountByIgUserId(recipientId)
          if (!account || !account.agentId) {
            console.warn(
              `[instagram] webhook: ${account ? "у аккаунта нет агента" : "аккаунт получателя не подключён"}`,
            )
            continue
          }

          const inbound: InstagramInboundPayload = {
            accountId: account.id,
            workspaceId: account.workspaceId,
            agentId: account.agentId,
            senderId,
            senderName: undefined,
            ...parsed,
          }
          // `mid` is Meta's per-message id. Meta retries a delivery on any
          // non-200 or timeout; keying the job on mid makes BullMQ drop the
          // duplicate, so a retry can't produce a second reply or second bill.
          // Falling back to an add without a jobId (mid absent) preserves
          // at-least-once delivery rather than dropping the message.
          const mid = ev.message?.mid
          await getQueue(QUEUE.instagramInbound).add(
            "inbound",
            inbound,
            mid ? { jobId: `ig:${account.id}:${mid}` } : undefined,
          )
        }
      }
      return { received: true }
    },
    {
      detail: { summary: "Instagram inbound webhook (Meta Graph API)" },
    },
  )

  /* ── Meta: отзыв доступа и удаление данных (без auth) ──────────────
       Оба адреса указываются в «Настройках входа» приложения Meta и
       обязательны для проверки. Meta шлёт form-urlencoded `signed_request`,
       подписанный секретом приложения; неверная подпись — 400, иначе любой
       мог бы отключить чужой аккаунт. */
  .post(
    "/deauthorize",
    async ({ body, set }) => {
      const parsed = parseSignedRequest(body.signed_request, metaSecrets())
      if (!parsed) {
        set.status = 400
        return { error: "bad_signed_request" as const }
      }
      const revoked = await revokeAccountsByIgUserId(parsed.userId)
      console.log(`[instagram] deauthorize ${parsed.userId}: ${revoked} accounts → reauth`)
      return { ok: true as const }
    },
    {
      body: t.Object({ signed_request: t.String() }),
      detail: { summary: "Meta deauthorize callback (signed_request)" },
    },
  )
  .post(
    "/data-deletion",
    async ({ body, set }) => {
      const parsed = parseSignedRequest(body.signed_request, metaSecrets())
      if (!parsed) {
        set.status = 400
        return { error: "bad_signed_request" as const }
      }
      const removed = await purgeAccountsByIgUserId(parsed.userId)
      const code = deletionConfirmationCode(parsed.userId, parsed.issuedAt)
      console.log(`[instagram] data deletion ${parsed.userId}: ${removed} accounts, code ${code}`)
      // Формат ответа задан Meta: адрес, где пользователь увидит статус, и код.
      return {
        url: `${process.env.WEB_URL ?? "http://localhost:3000"}/data-deletion?code=${code}`,
        confirmation_code: code,
      }
    },
    {
      body: t.Object({ signed_request: t.String() }),
      detail: { summary: "Meta data deletion request callback (signed_request)" },
    },
  )

  /* ── Session-auth routes (mounted with authPlugin + auth macro) ── */

  .use(authPlugin)

  .get(
    "/accounts",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return listAccounts(ws.id)
    },
    { auth: true },
  )

  // Step 1 of OAuth: return the authorize URL for the browser to redirect to.
  .post(
    "/accounts",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // Агент должен быть из ЭТОГО воркспейса (как у Bitrix24 и amoCRM). Без
      // проверки чужой или несуществующий id уезжал в state и в строку
      // подключения: канал «работал», а воркер молча выбрасывал сообщения —
      // агента с таким id в воркспейсе нет.
      if (body.agentId && !(await getAgent(ws.id, body.agentId))) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      const limitCheck = await checkChannelLimit(ws.id, "instagram")
      if (!limitCheck.allowed) {
        set.status = 403
        return {
          error: limitCheck.reason ?? "channel_limit_reached",
          limit: limitCheck.limit,
        }
      }
      // state is an opaque one-time nonce; the workspace/agent binding lives
      // server-side. Never encode workspaceId in the URL — the callback would
      // have no way to tell a real binding from an attacker-supplied one.
      const state = await createOAuthState({
        workspaceId: ws.id,
        agentId: body.agentId ?? null,
      })
      const url = buildOAuthUrl(ws.id, state)
      return { url }
    },
    { auth: true, body: t.Object({ agentId: t.Optional(t.String()) }) },
  )

  // Step 2 of OAuth: Meta redirects here with ?code=...&state=...
  // We exchange the code, fetch Pages+IG accounts, and connect the first
  // IG business account found. (UI can later offer a picker for multi-Page.)
  .get(
    "/oauth/callback",
    async ({ query, redirect }) => {
      // Любой исход возвращает человека в кабинет с понятной причиной — раньше
      // отказ от входа или просроченная ссылка показывали голый JSON
      // {"error":"invalid_state"} на пустой странице API.
      const webUrl = process.env.WEB_URL ?? "http://localhost:3000"
      // redirect(), а не set.redirect: в Elysia 1.4 присваивание молча
      // ничего не делало — человек после входа оставался на пустой странице.
      const back = (result: string) => redirect(`${webUrl}/app/integrations?ig=${result}`, 302)
      const code = query.code
      const state = query.state ?? ""
      if (query.error || !code || !state) {
        return back(query.error ? "error&reason=denied" : "error&reason=missing_code")
      }
      // Resolve the binding from the server-side store. A forged or replayed
      // state resolves to null and is rejected before any token exchange.
      const bound = await consumeOAuthState(state)
      if (!bound) {
        return back("error&reason=expired")
      }
      const { workspaceId, agentId } = bound
      try {
        if (igLoginEnabled()) {
          await connectInstagramLoginAccount(workspaceId, agentId, code)
          return back("connected")
        }
        const { accessToken } = await exchangeCodeForToken(code)
        const pages = await listPagesWithInstagram(accessToken)
        if (pages.length === 0) {
          return back("error&reason=no_instagram_business_account")
        }
        const p = pages[0]
        await connectAccount(
          workspaceId,
          agentId,
          p.pageAccessToken,
          p.pageId,
          p.igUserId,
          p.igUsername,
        )
        return back("connected")
      } catch (e) {
        return back(`error&reason=${e instanceof InstagramError ? e.code : "oauth_failed"}`)
      }
    },
    {
      query: t.Object({
        code: t.Optional(t.String()),
        state: t.Optional(t.String()),
        // Отказ от входа: Instagram/Facebook присылают error и пояснения.
        error: t.Optional(t.String()),
        error_reason: t.Optional(t.String()),
        error_description: t.Optional(t.String()),
      }),
      detail: { summary: "OAuth callback — exchange code for token" },
    },
  )

  .delete(
    "/accounts/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await deleteAccount(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
