import { createAgentUIStreamResponse, validateUIMessages } from "ai";
import { buildAgent } from "@replyra/ai";
import type { Agent } from "@replyra/db/schema";
import { Elysia, t } from "elysia";
import { getAgent } from "../../services/agents";
import {
  loadOrCreateConversation,
  persistMessage,
  recordUsage,
} from "../../services/chat";
import { hasKnowledge } from "../../services/knowledge";
import { checkQuota } from "../../services/quota";
import { requireUserWorkspace } from "../../services/workspace";
import { syncLeadIfNew } from "../../services/crm-sync";
import { authPlugin } from "../auth/plugin";

/** Fallback Uzbek system prompt when an agent has none configured. */
function defaultPrompt(agent: Agent): string {
  return [
    `Siz "${agent.name}" — O'zbekistondagi biznes uchun mijozlarga xizmat ko'rsatuvchi AI-yordamchisiz.`,
    "Mijozlarga o'zbek tilida, samimiy, aniq va qisqa javob bering.",
    "Agar javobni bilmasangiz, buni tan oling va mijozni jonli operatorga ulanishni taklif qiling.",
  ].join(" ");
}

export const chatModule = new Elysia({ prefix: "/chat", tags: ["chat"] })
  .use(authPlugin)
  .post(
    "/",
    async ({ user, body, request, set }) => {
      const ws = await requireUserWorkspace(user.id);
      const agent = await getAgent(ws.id, body.agentId);
      if (!agent) {
        set.status = 404;
        return { error: "agent_not_found" };
      }

      // Quota gate (read-only): block when the workspace exceeded its monthly
      // message allowance. Usage itself is written on the reply path.
      const quota = await checkQuota(ws.id);
      if (!quota.allowed) {
        set.status = 402; // Payment Required
        return {
          error: "quota_exceeded",
          used: quota.used,
          quota: quota.quota,
          planId: quota.planId,
        };
      }

      const uiMessages = await validateUIMessages({ messages: body.messages });
      const conversation = await loadOrCreateConversation(ws.id, agent.id, "web");

      // Persist the newest user message before streaming — durable if the
      // stream is aborted or the model errors.
      const lastUser = [...uiMessages].reverse().find((m) => m.role === "user");
      if (lastUser) {
        await persistMessage(conversation.id, "user", lastUser.parts);
      }

      // Best-effort CRM sync: create a Bitrix24 lead on the first message of
      // this conversation (idempotent — guarded by crmLeadId). Fire-and-forget
      // so the chat stream isn't delayed by the external REST call.
      const firstText =
        lastUser?.parts
          ?.filter((p) => p.type === "text")
          .map((p) => ("text" in p ? p.text : ""))
          .join(" ") ?? "";
      void syncLeadIfNew(conversation, firstText);

      // AI SDK v7 `onFinish` carries no usage; accumulate it from step results.
      let tokensIn = 0;
      let tokensOut = 0;

      return createAgentUIStreamResponse({
        agent: buildAgent({
          model: agent.model ?? undefined,
          systemPrompt: agent.systemPrompt ?? defaultPrompt(agent),
          temperature: agent.temperature / 100, // DB stores 0..100
          workspaceId: ws.id,
          agentId: agent.id,
          ragEnabled: await hasKnowledge(ws.id), // KB tool only if sources are ready
        }),
        uiMessages,
        abortSignal: request.signal,
        onStepEnd: ({ usage }) => {
          tokensIn += usage.inputTokens ?? 0;
          tokensOut += usage.outputTokens ?? 0;
        },
        onFinish: async ({ responseMessage }) => {
          await persistMessage(conversation.id, "assistant", responseMessage.parts, {
            tokensIn,
            tokensOut,
          });
          await recordUsage(ws.id, "message", tokensIn + tokensOut);
        },
      });
    },
    {
      auth: true,
      body: t.Object({
        agentId: t.String(),
        messages: t.Array(t.Any()),
      }),
    },
  );
