/**
 * Vapi.ai service — Voice AI orchestration.
 *
 * Vapi handles: turn-taking, STT/TTS, LLM, telephony, recording.
 * We manage: creating assistants from our agent configs, receiving webhooks
 * for call lifecycle, and storing call records.
 *
 * Env: VAPI_API_KEY — from https://dashboard.vapi.ai/api-keys
 * When the key is not set, all functions return a stub (voice disabled).
 * This allows the codebase to run without Vapi during development.
 *
 * Env: VAPI_WEBHOOK_SECRET — shared secret for the /voice/webhook endpoint.
 * Set the same value as the "server URL secret" in the Vapi dashboard (sent
 * back as the `x-vapi-secret` header). Fail-closed: while unset, all
 * webhooks are rejected.
 */

import { timingSafeEqual } from "node:crypto";

const VAPI_BASE = "https://api.vapi.ai";
const VAPI_KEY = process.env.VAPI_API_KEY;
const VAPI_WEBHOOK_SECRET = process.env.VAPI_WEBHOOK_SECRET;

export function isVoiceEnabled(): boolean {
  return Boolean(VAPI_KEY);
}

/** Constant-time check of the `x-vapi-secret` webhook header. */
export function verifyVapiWebhookSecret(header: string | undefined): boolean {
  if (!VAPI_WEBHOOK_SECRET || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(VAPI_WEBHOOK_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}

function vapiHeaders(): HeadersInit {
  if (!VAPI_KEY) throw new Error("VAPI_API_KEY not set");
  return {
    Authorization: `Bearer ${VAPI_KEY}`,
    "Content-Type": "application/json",
  };
}

/**
 * Create a Vapi Assistant from a Replyra agent config.
 * The assistant is the "brain" — model, system prompt, voice config.
 */
export async function createVapiAssistant(args: {
  name: string;
  systemPrompt: string;
  model: string;
  language: string;
  voiceModel?: string;
  ttsProvider?: string;
}): Promise<{ id: string }> {
  if (!VAPI_KEY) {
    // Stub mode — return fake ID so the UI flow works without a key.
    return { id: `stub-assistant-${Date.now()}` };
  }

  // Map our model IDs to Vapi's model format.
  // Vapi uses "openai/gpt-4o-mini" style; we pass through.
  const vapiModel = args.model.includes("/")
    ? args.model
    : `openai/${args.model}`;

  const body = {
    name: args.name,
    model: {
      provider: vapiModel.split("/")[0] === "google" ? "google" : "openai",
      model: vapiModel.split("/")[1] ?? "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            args.systemPrompt ||
            `You are ${args.name}, a helpful AI assistant. Respond in ${args.language}. Be concise, friendly, and helpful.`,
        },
      ],
      temperature: 0.7,
    },
    transcriber: {
      provider: args.language === "uz" ? "deepgram" : "deepgram",
      model: "nova-2",
      language: args.language === "uz" ? "ru" : args.language,
    },
    voice: {
      provider: args.ttsProvider ?? "11labs",
      voiceId: args.voiceModel ?? (args.language === "uz" ? "Antoni" : "Rachel"),
    },
  };

  const res = await fetch(`${VAPI_BASE}/assistant`, {
    method: "POST",
    headers: vapiHeaders(),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Vapi assistant creation failed: ${res.status} ${text}`);
  }

  const data = await res.json();
  return { id: data.id };
}

/**
 * Start a web call (browser widget). Returns a Vapi call URL/token
 * that the frontend SDK uses to connect.
 */
export async function startWebCall(args: {
  assistantId: string;
}): Promise<{ callId: string; serverUrl: string }> {
  if (!VAPI_KEY) {
    return { callId: `stub-call-${Date.now()}`, serverUrl: "" };
  }

  const res = await fetch(`${VAPI_BASE}/call/web`, {
    method: "POST",
    headers: vapiHeaders(),
    body: JSON.stringify({
      assistantId: args.assistantId,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Vapi web call failed: ${res.status} ${text}`);
  }

  const data = await res.json();
  return { callId: data.id, serverUrl: data.webCallUrl ?? "" };
}

/**
 * Get call details (transcript, recording) from Vapi.
 */
export async function getVapiCall(
  callId: string,
): Promise<{
  status: string;
  transcript?: string;
  recordingUrl?: string;
  durationSec?: number;
  summary?: string;
} | null> {
  if (!VAPI_KEY) return null;

  const res = await fetch(`${VAPI_BASE}/call/${callId}`, {
    headers: vapiHeaders(),
  });

  if (!res.ok) return null;

  const data = await res.json();
  return {
    status: data.status ?? "ended",
    transcript: data.transcript,
    recordingUrl: data.recordingUrl,
    durationSec: data.durationSeconds
      ? Math.round(data.durationSeconds)
      : undefined,
    summary: data.summary,
  };
}

/**
 * Delete a Vapi assistant (when voice is disabled for an agent).
 */
export async function deleteVapiAssistant(
  assistantId: string,
): Promise<void> {
  if (!VAPI_KEY) return;

  const res = await fetch(`${VAPI_BASE}/assistant/${assistantId}`, {
    method: "DELETE",
    headers: vapiHeaders(),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Vapi assistant deletion failed: ${res.status} ${text}`);
  }
}
