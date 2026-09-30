import { QUEUE, type WhatsappInboundPayload, getQueue } from "@replyra/queues"
import { Elysia, t } from "elysia"
import { getAgent } from "../../services/agents"
import { verifyMetaSignature } from "../../services/meta"
import { consumeOAuthState, createOAuthState } from "../../services/oauth-state"
import { checkChannelLimit } from "../../services/plan-limits"
import {
  WhatsappError,
  buildOAuthUrl,
  connectAccount,
  deleteAccount,
  exchangeCodeForToken,
  getAccountByPhoneNumberId,
  listAccounts,
  listPhoneNumbers,
} from "../../services/whatsapp"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * WhatsApp channel — Meta Cloud API (v21.0).
 *
 * Same global-webhook pattern as Instagram: one POST endpoint receives all
 * events, signature verified via X-Hub-Signature-256 (HMAC-SHA256). Routing
 * is by `metadata.phone_number_id` (the business number that received the DM).
 */
export const whatsappModule = new Elysia({
  prefix: "/whatsapp",
  tags: ["whatsapp"],
})
  /* ── Public webhook (NO auth) — before authPlugin ─────────────── */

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

      // WhatsApp payload shape:
      //   entry[].changes[].value.{ messages[], contacts[], metadata.phone_number_id }
      const payload = JSON.parse(rawBody) as {
        entry?: Array<{
          changes?: Array<{
            value?: {
              metadata?: { phone_number_id?: string }
              messages?: Array<{
                id?: string
                from?: string
                text?: { body?: string }
                type?: string
              }>
              contacts?: Array<{
                wa_id?: string
                profile?: { name?: string }
              }>
            }
          }>
        }>
      }

      for (const entry of payload.entry ?? []) {
        for (const change of entry.changes ?? []) {
          const value = change.value
          if (!value?.messages?.length) continue

          const phoneNumberId = value.metadata?.phone_number_id
          if (!phoneNumberId) continue

          const account = await getAccountByPhoneNumberId(phoneNumberId)
          if (!account || !account.agentId) continue

          // Contact name lookup by the sender's wa_id.
          const contacts = value.contacts ?? []
          const nameByWaId = new Map<string, string>()
          for (const c of contacts) {
            if (c.wa_id && c.profile?.name) nameByWaId.set(c.wa_id, c.profile.name)
          }

          for (const msg of value.messages) {
            // Only plain text; skip button/interactive/media for now.
            if (msg.type !== "text") continue
            const text = msg.text?.body
            const fromPhone = msg.from
            if (!text || !fromPhone) continue

            const inbound: WhatsappInboundPayload = {
              accountId: account.id,
              workspaceId: account.workspaceId,
              agentId: account.agentId,
              fromPhone,
              text,
              contactName: nameByWaId.get(fromPhone),
            }
            // `id` is Meta's per-message id. Meta retries a delivery on any
            // non-200 or timeout; keying the job on it makes BullMQ drop the
            // duplicate, so a retry can't produce a second reply or second
            // bill. Falling back to an add without a jobId (id absent)
            // preserves at-least-once delivery rather than dropping the
            // message.
            await getQueue(QUEUE.whatsappInbound).add(
              "inbound",
              inbound,
              msg.id ? { jobId: `wa:${account.id}:${msg.id}` } : undefined,
            )
          }
        }
      }
      return { received: true }
    },
    {
      detail: { summary: "WhatsApp inbound webhook (Meta Cloud API)" },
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
      // Агент — только из этого воркспейса (см. такую же проверку в Instagram).
      if (body.agentId && !(await getAgent(ws.id, body.agentId))) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      const limitCheck = await checkChannelLimit(ws.id, "whatsapp")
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
      const url = buildOAuthUrl(state)
      return { url }
    },
    { auth: true, body: t.Object({ agentId: t.Optional(t.String()) }) },
  )

  // Step 2 of OAuth: Meta redirects here with ?code=...&state=...
  .get(
    "/oauth/callback",
    async ({ query, redirect }) => {
      // Любой исход — назад в кабинет с причиной (как у Instagram). redirect(),
      // а не set.redirect: в Elysia 1.4 присваивание ничего не делало.
      const webUrl = process.env.WEB_URL ?? "http://localhost:3000"
      const back = (result: string) => redirect(`${webUrl}/app/integrations?wa=${result}`, 302)
      const code = query.code
      const state = query.state ?? ""
      if (query.error || !code || !state) {
        return back(query.error ? "error&reason=denied" : "error&reason=missing_code")
      }
      // Resolve the binding from the server-side store. A forged or replayed
      // state resolves to null and is rejected before any token exchange.
      const bound = await consumeOAuthState(state)
      if (!bound) return back("error&reason=expired")
      const { workspaceId, agentId } = bound
      try {
        const { accessToken } = await exchangeCodeForToken(code)
        const phones = await listPhoneNumbers(accessToken)
        if (phones.length === 0) return back("error&reason=no_whatsapp_number")
        // Connect the first available number. (UI picker for multi-number later.)
        const p = phones[0]
        await connectAccount(
          workspaceId,
          agentId,
          p.phoneNumberId,
          p.displayNumber,
          p.wabaId,
          accessToken,
        )
        return back("connected")
      } catch (e) {
        return back(`error&reason=${e instanceof WhatsappError ? e.code : "oauth_failed"}`)
      }
    },
    {
      query: t.Object({
        code: t.Optional(t.String()),
        state: t.Optional(t.String()),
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
