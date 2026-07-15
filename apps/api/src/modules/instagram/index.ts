import { Elysia, t } from "elysia";
import { getQueue, QUEUE, type InstagramInboundPayload } from "@replyra/queues";
import { authPlugin } from "../auth/plugin";
import { requireUserWorkspace } from "../../services/workspace";
import {
  buildOAuthUrl,
  connectAccount,
  deleteAccount,
  exchangeCodeForToken,
  getAccountByIgUserId,
  listAccounts,
  listPagesWithInstagram,
  InstagramError,
} from "../../services/instagram";
import { verifyMetaSignature } from "../../services/meta";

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

  // GET: Meta's subscription verification handshake.
  .get(
    "/webhook",
    ({ query, set }) => {
      const q = query as Record<string, string>;
      if (q["hub.mode"] === "subscribe" && q["hub.verify_token"]) {
        return q["hub.challenge"];
      }
      set.status = 403;
      return { error: "verification_failed" };
    },
    {
      query: t.Any(),
      detail: { summary: "Meta webhook verification handshake" },
    },
  )

  // POST: incoming events from Meta. Signature checked before any parsing.
  .post(
    "/webhook",
    async ({ request, set, body }) => {
      const sig = request.headers.get("x-hub-signature-256") ?? "";
      const rawBody = JSON.stringify(body);
      if (!verifyMetaSignature(rawBody, sig)) {
        set.status = 401;
        return { error: "bad_signature" };
      }

      const payload = body as {
        entry?: Array<{ messaging?: Array<MetaMessagingEvent> }>;
      };
      const entries = payload.entry ?? [];
      for (const entry of entries) {
        const messages = entry.messaging ?? [];
        for (const ev of messages) {
          const text = ev.message?.text;
          const recipientId = ev.recipient?.id;
          const senderId = ev.sender?.id;
          if (!text || !recipientId || !senderId) continue;

          const account = await getAccountByIgUserId(recipientId);
          if (!account || !account.agentId) continue;

          const inbound: InstagramInboundPayload = {
            accountId: account.id,
            workspaceId: account.workspaceId,
            agentId: account.agentId,
            senderId,
            text,
            senderName: undefined,
          };
          await getQueue(QUEUE.instagramInbound).add("inbound", inbound);
        }
      }
      return { received: true };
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
      const ws = await requireUserWorkspace(user.id);
      return listAccounts(ws.id);
    },
    { auth: true },
  )

  // Step 1 of OAuth: return the authorize URL for the browser to redirect to.
  .post(
    "/accounts",
    async ({ user, body }) => {
      const ws = await requireUserWorkspace(user.id);
      // state embeds workspaceId so the callback can scope the account.
      const state = `${ws.id}:${crypto.randomUUID()}`;
      const url = buildOAuthUrl(ws.id, state);
      return { url };
    },
    { auth: true, body: t.Object({ agentId: t.Optional(t.String()) }) },
  )

  // Step 2 of OAuth: Meta redirects here with ?code=...&state=...
  // We exchange the code, fetch Pages+IG accounts, and connect the first
  // IG business account found. (UI can later offer a picker for multi-Page.)
  .get(
    "/oauth/callback",
    async ({ query, set }) => {
      const code = query.code;
      const state = query.state ?? "";
      const workspaceId = state.split(":")[0];
      if (!code || !workspaceId) {
        set.status = 400;
        return { error: "missing_code_or_state" };
      }
      try {
        const { accessToken } = await exchangeCodeForToken(code);
        const pages = await listPagesWithInstagram(accessToken);
        if (pages.length === 0) {
          set.status = 400;
          return { error: "no_instagram_business_account" };
        }
        const p = pages[0];
        await connectAccount(
          workspaceId,
          null,
          p.pageAccessToken,
          p.pageId,
          p.igUserId,
          p.igUsername,
        );
        // Redirect back to the web integrations page on success.
        const webUrl = process.env.WEB_URL ?? "http://localhost:3000";
        set.redirect = `${webUrl}/uz/app/integrations?ig=connected`;
        return;
      } catch (e) {
        set.status = 400;
        return {
          error: e instanceof InstagramError ? e.code : "oauth_failed",
        };
      }
    },
    {
      query: t.Object({
        code: t.Optional(t.String()),
        state: t.Optional(t.String()),
        error: t.Optional(t.String()), // user may deny the consent
      }),
      detail: { summary: "OAuth callback — exchange code for token" },
    },
  )

  .delete(
    "/accounts/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id);
      await deleteAccount(ws.id, params.id);
      set.status = 204;
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  );

/* ── Types ──────────────────────────────────────────────────────── */

type MetaMessagingEvent = {
  sender?: { id: string };
  recipient?: { id: string };
  message?: { text?: string };
};
