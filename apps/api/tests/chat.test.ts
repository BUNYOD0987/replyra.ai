import {
  API_URL,
  afterAll,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers";

let emailA: string;
let emailB: string;
let cookieA: string;
let cookieB: string;
let agentAId: string;

function userMessage(text: string) {
  return {
    id: `msg-${Date.now()}`,
    role: "user",
    parts: [{ type: "text", text }],
  };
}

beforeAll(async () => {
  emailA = testEmail();
  emailB = testEmail();
  cookieA = cookieValue((await register(emailA)).cookie);
  cookieB = cookieValue((await register(emailB)).cookie);

  // User A creates an agent to chat with.
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ name: "Chat Agent", language: "uz" }),
  });
  agentAId = (await res.json()).id;
});

afterAll(async () => {
  await cleanupByEmail(emailA);
  await cleanupByEmail(emailB);
});

test("POST /chat without auth → 401", async () => {
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agentId: agentAId, messages: [userMessage("Salom")] }),
  });
  expect(res.status).toBe(401);
});

test("POST /chat with a nonexistent agentId → 404", async () => {
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ agentId: "does-not-exist", messages: [userMessage("Salom")] }),
  });
  expect(res.status).toBe(404);
});

test("POST /chat with another workspace's agent → 404 (isolation)", async () => {
  // User B tries to chat with User A's agent.
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieB },
    body: JSON.stringify({ agentId: agentAId, messages: [userMessage("Salom")] }),
  });
  expect(res.status).toBe(404);
});

// Real model call — only runs when the AI Gateway key is configured.
test.skipIf(!process.env.AI_GATEWAY_API_KEY)(
  "POST /chat with own agent → SSE stream",
  async () => {
    const res = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookieA },
      body: JSON.stringify({ agentId: agentAId, messages: [userMessage("Salom, qisqa javob ber")] }),
    });
    expect(res.ok).toBe(true);
    expect(res.headers.get("content-type") ?? "").toContain("text/event-stream");

    const body = await res.text();
    expect(body).toContain("data:");
  },
);
