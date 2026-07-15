import {
  getQueue,
  QUEUE,
  type TelegramInboundPayload,
} from "@replyra/queues";
import { decryptSecret } from "@replyra/shared";
import { Bot, webhookCallback } from "grammy";
import type { UserFromGetMe } from "grammy/types";
import { Elysia, t } from "elysia";
import {
  connectBot,
  deleteBot,
  getBotRecord,
  listBots,
  TelegramError,
} from "../../services/telegram";
import { requireUserWorkspace } from "../../services/workspace";
import { authPlugin } from "../auth/plugin";

export const telegramModule = new Elysia({ prefix: "/telegram", tags: ["telegram"] })
  .use(authPlugin)
  .get(
    "/bots",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id);
      return listBots(ws.id);
    },
    { auth: true },
  )
  .post(
    "/bots",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id);
      try {
        const row = await connectBot(ws.id, body.agentId ?? null, body.token);
        set.status = 201;
        return { id: row.id, botUsername: row.botUsername, status: row.status };
      } catch (e) {
        set.status = 400;
        return { error: e instanceof TelegramError ? e.code : "connect_failed" };
      }
    },
    {
      auth: true,
      body: t.Object({
        token: t.String(),
        agentId: t.Optional(t.Union([t.String(), t.Null()])),
      }),
    },
  )
  .delete(
    "/bots/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id);
      await deleteBot(ws.id, params.id);
      set.status = 204;
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  // Public webhook — NO auth macro; validated by Telegram secret token.
  .post(
    "/webhook/:botId",
    async ({ params, request, set }) => {
      const rec = await getBotRecord(params.botId);
      if (!rec || !rec.agentId) return new Response(null, { status: 404 });

      // Secret-token check BEFORE decrypt — reject unauthorized callers before
      // any AES work or token exposure.
      const provided = request.headers.get("x-telegram-bot-api-secret-token");
      if (provided !== rec.webhookSecret) {
        set.status = 401;
        return { error: "bad_secret" };
      }

      const token = decryptSecret(rec.botTokenEncrypted);
      const agentId = rec.agentId;
      // Webhook mode REQUIRES botInfo (grammy throws "Bot information
      // unavailable" otherwise) and we must not call getMe per request. Only
      // id/username matter for dispatch — synthesize and cast.
      const botInfo = {
        id: Number(token.split(":")[0]),
        is_bot: true,
        first_name: rec.botUsername ?? "bot",
        username: rec.botUsername ?? "bot",
      } as unknown as UserFromGetMe;
      const bot = new Bot(token, { botInfo });

      bot.on("message:text", async (ctx) => {
        const payload: TelegramInboundPayload = {
          botId: rec.id,
          workspaceId: rec.workspaceId,
          agentId,
          chatId: String(ctx.chat.id),
          text: ctx.message.text,
          contactName: ctx.from?.first_name,
        };
        await getQueue(QUEUE.telegramInbound).add("inbound", payload);
      });

      return webhookCallback(bot, "std/http", {
        secretToken: rec.webhookSecret,
      })(request);
    },
    { params: t.Object({ botId: t.String() }) },
  );
