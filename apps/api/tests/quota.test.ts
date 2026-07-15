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

let email: string;
let cookie: string;
let wsId: string;
let agentId: string;

beforeAll(async () => {
  email = testEmail();
  cookie = cookieValue((await register(email)).cookie);
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ name: "Quota Agent", language: "uz" }),
  });
  const agent = await res.json();
  agentId = agent.id;
  wsId = agent.workspaceId;
});

afterAll(async () => {
  await cleanupByEmail(email);
});

async function postChat() {
  return fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({
      agentId,
      messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "Salom" }] }],
    }),
  });
}

test("chat is blocked with 402 once the free quota (500) is exceeded", async () => {
  // Burn the entire free-tier allowance in one usage event.
  await db.insert(schema.usageEvents).values({ workspaceId: wsId, kind: "message", qty: 600 });

  const res = await postChat();
  expect(res.status).toBe(402);
  const body = await res.json();
  expect(body.error).toBe("quota_exceeded");
  expect(body.planId).toBe("free");
});
