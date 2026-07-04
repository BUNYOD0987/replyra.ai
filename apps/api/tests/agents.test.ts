import { expect, test, beforeAll, afterAll, testEmail, register, cookieValue, cleanupByEmail, API_URL } from "./helpers";

let emailA: string;
let emailB: string;
let cookieA: string;
let cookieB: string;
let agentAId: string;

beforeAll(async () => {
  emailA = testEmail();
  emailB = testEmail();
  const regA = await register(emailA);
  cookieA = cookieValue(regA.cookie);
  const regB = await register(emailB);
  cookieB = cookieValue(regB.cookie);
});

afterAll(async () => {
  await cleanupByEmail(emailA);
  await cleanupByEmail(emailB);
});

test("user A creates an agent", async () => {
  const res = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: cookieA },
    body: JSON.stringify({ name: "Agent Alpha", language: "uz" }),
  });
  const data = await res.json();
  expect(res.status).toBe(201);
  expect(data.name).toBe("Agent Alpha");
  agentAId = data.id;
});

test("user A sees their own agent in the list", async () => {
  const res = await fetch(`${API_URL}/agents`, { headers: { cookie: cookieA } });
  const data = await res.json();
  expect(res.status).toBe(200);
  expect(data.some((a: { id: string }) => a.id === agentAId)).toBe(true);
});

test("user B does NOT see user A's agent (workspace isolation)", async () => {
  const res = await fetch(`${API_URL}/agents`, { headers: { cookie: cookieB } });
  const data = await res.json();
  expect(res.status).toBe(200);
  expect(data.some((a: { id: string }) => a.id === agentAId)).toBe(false);
});

test("user B cannot fetch user A's agent by id (404)", async () => {
  const res = await fetch(`${API_URL}/agents/${agentAId}`, { headers: { cookie: cookieB } });
  expect(res.status).toBe(404);
});

test("user B cannot delete user A's agent", async () => {
  const res = await fetch(`${API_URL}/agents/${agentAId}`, {
    method: "DELETE",
    headers: { cookie: cookieB },
  });
  // Should be 404 (agent not in B's workspace) — not 204.
  expect([403, 404]).toContain(res.status);
});

test("unauthenticated request → 401", async () => {
  const res = await fetch(`${API_URL}/agents`);
  expect(res.status).toBe(401);
});
