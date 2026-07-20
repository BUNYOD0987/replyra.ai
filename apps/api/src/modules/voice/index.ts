import { db, schema } from "@replyra/db"
import { and, desc, eq, ne } from "drizzle-orm"
import { Elysia, t } from "elysia"
import {
  createVapiAssistant,
  deleteVapiAssistant,
  isVoiceEnabled,
  verifyVapiWebhookSecret,
} from "../../services/voice"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

export const voiceModule = new Elysia({ prefix: "/voice", tags: ["voice"] })
  .use(authPlugin)
  // GET /voice/status — is voice AI available?
  .get("/status", () => ({ enabled: isVoiceEnabled() }), {
    detail: { summary: "Voice AI availability" },
  })
  // GET /voice/agents — list voice-enabled agents for this workspace
  .get(
    "/agents",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return db
        .select()
        .from(schema.voiceAgents)
        .where(eq(schema.voiceAgents.workspaceId, ws.id))
        .orderBy(desc(schema.voiceAgents.createdAt))
    },
    { auth: true },
  )
  // POST /voice/enable — enable voice for an agent (creates Vapi assistant)
  .post(
    "/enable",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)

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
        .limit(1)

      if (existing.length > 0 && existing[0].enabled) {
        return existing[0]
      }

      // Fetch agent config
      const [agent] = await db
        .select()
        .from(schema.agents)
        .where(and(eq(schema.agents.workspaceId, ws.id), eq(schema.agents.id, body.agentId)))
        .limit(1)

      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }

      // Create or update Vapi assistant
      let vapiAssistantId = existing[0]?.vapiAssistantId
      try {
        const result = await createVapiAssistant({
          name: agent.name,
          systemPrompt: agent.systemPrompt ?? "",
          model: agent.model ?? "google/gemini-2.5-flash",
          language: agent.language,
          voiceModel: body.voiceModel,
          ttsProvider: body.ttsProvider,
        })
        vapiAssistantId = result.id
      } catch (err) {
        set.status = 502
        return { error: "vapi_error", message: (err as Error).message }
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
          .returning()
        return updated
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
        .returning()
      set.status = 201
      return created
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
      const ws = await requireUserWorkspace(user.id)
      const [row] = await db
        .update(schema.voiceAgents)
        .set({ enabled: false, updatedAt: new Date() })
        .where(
          and(
            eq(schema.voiceAgents.workspaceId, ws.id),
            eq(schema.voiceAgents.agentId, body.agentId),
          ),
        )
        .returning()

      // Clean up Vapi assistant. Deletion failure is not fatal — the row is
      // already disabled — but must be visible for manual cleanup.
      if (row?.vapiAssistantId) {
        await deleteVapiAssistant(row.vapiAssistantId).catch((err) => {
          console.error(`[voice] failed to delete Vapi assistant ${row.vapiAssistantId}:`, err)
        })
      }
      return row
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
      const ws = await requireUserWorkspace(user.id)
      return db
        .select()
        .from(schema.voiceCalls)
        .where(eq(schema.voiceCalls.workspaceId, ws.id))
        .orderBy(desc(schema.voiceCalls.createdAt))
        .limit(50)
    },
    { auth: true },
  )
  // POST /voice/webhook — Vapi call lifecycle webhook.
  // Public route, authenticated via the shared `x-vapi-secret` header
  // (VAPI_WEBHOOK_SECRET env; fail-closed while unset). Vapi may send the
  // payload flat or wrapped in a `message` envelope — both are accepted.
  .post(
    "/webhook",
    async ({ body, headers, set }) => {
      if (!verifyVapiWebhookSecret(headers["x-vapi-secret"])) {
        set.status = 401
        return { error: "unauthorized" }
      }

      const raw = body as { message?: unknown } & Record<string, unknown>
      const msg = (raw.message ?? raw) as {
        type?: string
        call?: { id?: string; assistantId?: string }
        assistantId?: string
        transcript?: string
        recordingUrl?: string
        durationSeconds?: number
        summary?: string
        status?: string
      }

      if (!msg.type || !msg.call?.id) {
        set.status = 400
        return { error: "invalid_webhook" }
      }

      // Resolve the workspace through the assistant ID. Events for unknown
      // assistants are acknowledged but ignored (200 so Vapi stops retrying).
      const assistantId = msg.assistantId ?? msg.call.assistantId
      const [voiceAgent] = assistantId
        ? await db
            .select()
            .from(schema.voiceAgents)
            .where(eq(schema.voiceAgents.vapiAssistantId, assistantId))
            .limit(1)
        : []

      if (!voiceAgent) {
        console.warn(
          `[voice] webhook for unknown assistant: ${assistantId ?? "?"} call=${msg.call.id}`,
        )
        return { ok: true, ignored: true }
      }

      // Vapi шлёт по вебхуку десятки событий на один звонок (транскрипт,
      // статусы, речь). Строка на каждое — это лог, в котором не видно ничего
      // другого. Итог звонка и так сохраняется в voice_calls; трассировка
      // включается через API_VERBOSE=1.
      if (process.env.API_VERBOSE === "1") {
        console.log(`[voice] webhook: ${msg.type} call=${msg.call.id} status=${msg.status ?? "?"}`)
      }

      if (msg.type === "call-started" || msg.type === "call-start") {
        await db
          .insert(schema.voiceCalls)
          .values({
            workspaceId: voiceAgent.workspaceId,
            agentId: voiceAgent.agentId,
            vapiCallId: msg.call.id,
            status: "in-progress",
          })
          .onConflictDoNothing({ target: schema.voiceCalls.vapiCallId })
      }

      if (msg.type === "end-call" || msg.type === "call-ended") {
        // Scoped to the assistant's workspace; `status != 'ended'` makes the
        // update idempotent — a replayed end event cannot overwrite data.
        await db
          .update(schema.voiceCalls)
          .set({
            status: "ended",
            transcript: msg.transcript,
            recordingUrl: msg.recordingUrl,
            durationSec: msg.durationSeconds ? Math.round(msg.durationSeconds) : undefined,
            summary: msg.summary,
            endedAt: new Date(),
          })
          .where(
            and(
              eq(schema.voiceCalls.vapiCallId, msg.call.id),
              eq(schema.voiceCalls.workspaceId, voiceAgent.workspaceId),
              ne(schema.voiceCalls.status, "ended"),
            ),
          )
      }

      return { ok: true }
    },
    {
      // Envelope varies by event type; the handler validates what it needs.
      body: t.Any(),
    },
  )
