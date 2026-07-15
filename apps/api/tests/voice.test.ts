import { and, eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import {
  afterAll,
  API_URL,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers";

/**
 * The API under test must run with VAPI_WEBHOOK_SECRET set to this value
 * (see the test runner setup). Fail-closed: with no secret configured the
 * webhook rejects everything.
 */
const WEBHOOK_SECRET = process.env.VAPI_WEBHOOK_SECRET ?? "test-vapi-secret";

const ASSISTANT_ID = `test-assistant-${Date.now()}`;
const CALL_ID = `test-call-${Date.now()}`;

let email: string;
let cookie: string;
let workspaceId: string;
let agentId: string;
let voiceAgentId: string;

function postWebhook(body: unknown, secret?: string) {
  return fetch(`${API_URL}/voice/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "x-vapi-secret": secret } : {}),
    },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  email = testEmail();
  cookie = cookieValue((await register(email)).cookie);

  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Voice Agent", language: "uz" }),
  });
  const agent = await res.json();
  agentId = agent.id;
  workspaceId = agent.workspaceId;

  const [row] = await db
    .insert(schema.voiceAgents)
    .values({
      workspaceId,
      agentId,
      vapiAssistantId: ASSISTANT_ID,
      enabled: true,
    })
    .returning();
  voiceAgentId = row.id;
});

afterAll(async () => {
  await db
    .delete(schema.voiceCalls)
    .where(eq(schema.voiceCalls.workspaceId, workspaceId));
  await db
    .delete(schema.voiceAgents)
    .where(eq(schema.voiceAgents.id, voiceAgentId));
  await cleanupByEmail(email);
});

test("GET /voice/calls without auth → 401", async () => {
  const res = await fetch(`${API_URL}/voice/calls`);
  expect(res.status).toBe(401);
});

test("webhook without secret header → 401", async () => {
  const res = await postWebhook({
    type: "call-started",
    call: { id: CALL_ID, assistantId: ASSISTANT_ID },
  });
  expect(res.status).toBe(401);
});

test("webhook with wrong secret → 401", async () => {
  const res = await postWebhook(
    { type: "call-started", call: { id: CALL_ID, assistantId: ASSISTANT_ID } },
    "wrong-secret",
  );
  expect(res.status).toBe(401);
});

test("webhook with valid secret but no type → 400", async () => {
  const res = await postWebhook({ call: { id: CALL_ID } }, WEBHOOK_SECRET);
  expect(res.status).toBe(400);
});

test("call-started creates a call row scoped to the assistant's workspace", async () => {
  const res = await postWebhook(
    { type: "call-started", call: { id: CALL_ID, assistantId: ASSISTANT_ID } },
    WEBHOOK_SECRET,
  );
  expect(res.status).toBe(200);

  const rows = await db
    .select()
    .from(schema.voiceCalls)
    .where(eq(schema.voiceCalls.vapiCallId, CALL_ID));
  expect(rows).toHaveLength(1);
  expect(rows[0].workspaceId).toBe(workspaceId);
  expect(rows[0].agentId).toBe(agentId);
  expect(rows[0].status).toBe("in-progress");
});

test("duplicate call-started does not create a second row", async () => {
  const res = await postWebhook(
    { type: "call-started", call: { id: CALL_ID, assistantId: ASSISTANT_ID } },
    WEBHOOK_SECRET,
  );
  expect(res.status).toBe(200);

  const rows = await db
    .select()
    .from(schema.voiceCalls)
    .where(eq(schema.voiceCalls.vapiCallId, CALL_ID));
  expect(rows).toHaveLength(1);
});

test("call-ended stores transcript; a later end event does not overwrite it", async () => {
  const first = await postWebhook(
    {
      type: "end-call",
      call: { id: CALL_ID, assistantId: ASSISTANT_ID },
      transcript: "first transcript",
      durationSeconds: 42.4,
    },
    WEBHOOK_SECRET,
  );
  expect(first.status).toBe(200);

  const second = await postWebhook(
    {
      type: "end-call",
      call: { id: CALL_ID, assistantId: ASSISTANT_ID },
      transcript: "forged overwrite",
    },
    WEBHOOK_SECRET,
  );
  expect(second.status).toBe(200);

  const [row] = await db
    .select()
    .from(schema.voiceCalls)
    .where(eq(schema.voiceCalls.vapiCallId, CALL_ID));
  expect(row.status).toBe("ended");
  expect(row.transcript).toBe("first transcript");
  expect(row.durationSec).toBe(42);
});

test("webhook with unknown assistantId is ignored (no row created)", async () => {
  const strayCallId = `${CALL_ID}-stray`;
  const res = await postWebhook(
    {
      type: "call-started",
      call: { id: strayCallId, assistantId: "unknown-assistant" },
    },
    WEBHOOK_SECRET,
  );
  expect(res.status).toBe(200);

  const rows = await db
    .select()
    .from(schema.voiceCalls)
    .where(eq(schema.voiceCalls.vapiCallId, strayCallId));
  expect(rows).toHaveLength(0);
});

test("webhook accepts Vapi's nested { message: {...} } envelope", async () => {
  const nestedCallId = `${CALL_ID}-nested`;
  const res = await postWebhook(
    {
      message: {
        type: "call-started",
        call: { id: nestedCallId, assistantId: ASSISTANT_ID },
      },
    },
    WEBHOOK_SECRET,
  );
  expect(res.status).toBe(200);

  const rows = await db
    .select()
    .from(schema.voiceCalls)
    .where(
      and(
        eq(schema.voiceCalls.vapiCallId, nestedCallId),
        eq(schema.voiceCalls.workspaceId, workspaceId),
      ),
    );
  expect(rows).toHaveLength(1);
});
