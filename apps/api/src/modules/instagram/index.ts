import { type InstagramInboundPayload, QUEUE, getQueue } from "@replyra/queues"
import { Elysia, t } from "elysia"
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
} from "../../services/instagram"
import { igLoginEnabled } from "../../services/instagram-login"
import { verifyMetaSignature } from "../../services/meta"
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
        set.status = 401
        return { error: "bad_signature" }
      }

      const payload = JSON.parse(rawBody) as {
        entry?: Array<{ messaging?: Array<MetaMessagingEvent> }>
      }
      const entries = payload.entry ?? []
      for (const entry of entries) {
        const messages = entry.messaging ?? []
        for (const ev of messages) {
          const text = ev.message?.text
          const recipientId = ev.recipient?.id
          const senderId = ev.sender?.id
          if (!text || !recipientId || !senderId) continue
          // Echoes are our own outbound messages coming back; replying to them
          // would loop the agent against itself.
          if (ev.message?.is_echo) continue

          const account = await getAccountByIgUserId(recipientId)
          if (!account || !account.agentId) continue

          const inbound: InstagramInboundPayload = {
            accountId: account.id,
            workspaceId: account.workspaceId,
            agentId: account.agentId,
            senderId,
            text,
            senderName: undefined,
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

/* ── Types ──────────────────────────────────────────────────────── */

type MetaMessagingEvent = {
  sender?: { id: string }
  recipient?: { id: string }
  message?: { text?: string; mid?: string; is_echo?: boolean }
}
