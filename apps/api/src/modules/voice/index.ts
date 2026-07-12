import { Elysia, t } from "elysia";
import { eq, and, desc } from "drizzle-orm";
import { db, schema } from "@linza/db";
import { requireUserWorkspace } from "../../services/workspace";
import {
  isVoiceEnabled,
  createVapiAssistant,
  deleteVapiAssistant,
} from "../../services/voice";
import { authPlugin } from "../auth/plugin";

export const voiceModule = new Elysia({ prefix: "/voice", tags: ["voice"] })
  .use(authPlugin)
  // GET /voice/status — is voice AI available?
  .get(
    "/status",
    () => ({ enabled: isVoiceEnabled() }),
    { detail: { summary: "Voice AI availability" } },
  )
  // GET /voice/agents — list voice-enabled agents for this workspace
  .get(
    "/agents",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id);
      return db
        .select()
        .from(schema.voiceAgents)
        .where(eq(schema.voiceAgents.workspaceId, ws.id))
        .orderBy(desc(schema.voiceAgents.createdAt));
    },
    { auth: true },
  )
  // POST /voice/enable — enable voice for an agent (creates Vapi assistant)
  .post(
    "/enable",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id);

      // Check if already enabled
      const existing = await db
        .select()
        .from(schema.voiceAgents)
        .where(
          and(
            eq(schema.voiceAgents.workspaceId, ws.id),
            eq(schema.voiceAgents.agentId, body.agentId),
          ),
        )
        .limit(1);

      if (existing.length > 0 && existing[0].enabled) {
        return existing[0];
      }

      // Fetch agent config
      const [agent] = await db
        .select()
        .from(schema.agents)
        .where(
          and(
            eq(schema.agents.workspaceId, ws.id),
            eq(schema.agents.id, body.agentId),
          ),
        )
        .limit(1);

      if (!agent) {
        set.status = 404;
        return { error: "agent_not_found" };
      }

      // Create or update Vapi assistant
      let vapiAssistantId = existing[0]?.vapiAssistantId;
      try {
        const result = await createVapiAssistant({
          name: agent.name,
          systemPrompt: agent.systemPrompt ?? "",
          model: agent.model ?? "google/gemini-2.5-flash",
          language: agent.language,
          voiceModel: body.voiceModel,
          ttsProvider: body.ttsProvider,
        });
        vapiAssistantId = result.id;
      } catch (err) {
        set.status = 502;
        return { error: "vapi_error", message: (err as Error).message };
      }

      // Upsert voice agent record
      if (existing.length > 0) {
        const [updated] = await db
          .update(schema.voiceAgents)
          .set({
            enabled: true,
            vapiAssistantId,
            sttProvider: body.sttProvider ?? "deepgram",
            ttsProvider: body.ttsProvider ?? "elevenlabs",
            voiceModel: body.voiceModel,
            updatedAt: new Date(),
          })
          .where(eq(schema.voiceAgents.id, existing[0].id))
          .returning();
        return updated;
      }

      const [created] = await db
        .insert(schema.voiceAgents)
        .values({
          workspaceId: ws.id,
          agentId: body.agentId,
          vapiAssistantId,
          enabled: true,
          sttProvider: body.sttProvider ?? "deepgram",
          ttsProvider: body.ttsProvider ?? "elevenlabs",
          voiceModel: body.voiceModel,
        })
        .returning();
      set.status = 201;
      return created;
    },
    {
      auth: true,
      body: t.Object({
        agentId: t.String(),
        sttProvider: t.Optional(t.String()),
        ttsProvider: t.Optional(t.String()),
        voiceModel: t.Optional(t.String()),
      }),
    },
  )
  // POST /voice/disable — disable voice for an agent
  .post(
    "/disable",
    async ({ user, body }) => {
      const ws = await requireUserWorkspace(user.id);
      const [row] = await db
        .update(schema.voiceAgents)
        .set({ enabled: false, updatedAt: new Date() })
        .where(
          and(
            eq(schema.voiceAgents.workspaceId, ws.id),
            eq(schema.voiceAgents.agentId, body.agentId),
          ),
        )
        .returning();

      // Clean up Vapi assistant
      if (row?.vapiAssistantId) {
        await deleteVapiAssistant(row.vapiAssistantId).catch(() => {});
      }
      return row;
    },
    {
      auth: true,
      body: t.Object({ agentId: t.String() }),
    },
  )
  // GET /voice/calls — list call history
  .get(
    "/calls",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id);
      return db
        .select()
        .from(schema.voiceCalls)
        .where(eq(schema.voiceCalls.workspaceId, ws.id))
        .orderBy(desc(schema.voiceCalls.createdAt))
        .limit(50);
    },
    { auth: true },
  )
  // POST /voice/webhook — Vapi call lifecycle webhook (public, no auth)
  // Vapi sends: call-initiation, call-start, call-end, transcript-ready
  .post(
    "/webhook",
    async ({ body, set }) => {
      // Type: VapiMessage
      const msg = body as {
        type?: string;
        call?: { id?: string };
        assistantId?: string;
        transcript?: string;
        recordingUrl?: string;
        durationSeconds?: number;
        summary?: string;
        status?: string;
      };

      if (!msg.type || !msg.call?.id) {
        set.status = 400;
        return { error: "invalid_webhook" };
      }

      // Match by vapiCallId — but we don't have workspaceId from Vapi.
      // In production, we'd encode it in the assistant's metadata or
      // the call's `customer.number`. For now, just log.
      console.log(
        `[voice] webhook: ${msg.type} call=${msg.call.id} status=${msg.status ?? "?"}`,
      );

      if (msg.type === "end-call" || msg.type === "call-ended") {
        // Update call record if exists
        await db
          .update(schema.voiceCalls)
          .set({
            status: "ended",
            transcript: msg.transcript,
            recordingUrl: msg.recordingUrl,
            durationSec: msg.durationSeconds
              ? Math.round(msg.durationSeconds)
              : undefined,
            summary: msg.summary,
            endedAt: new Date(),
          })
          .where(eq(schema.voiceCalls.vapiCallId, msg.call.id));
      }

      return { ok: true };
    },
    {
      // Accept any JSON from Vapi
      body: t.Any(),
    },
  );
