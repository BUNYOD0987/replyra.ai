import { expect, test, beforeAll, afterAll, testEmail, register, cookieValue, cleanupByEmail, API_URL } from "./helpers";

let email: string;

beforeAll(() => {
  email = testEmail();
});

afterAll(async () => {
  await cleanupByEmail(email);
});

test("register → creates user, returns session cookie", async () => {
  const { status, cookie } = await register(email);
  expect(status).toBe(201);
  expect(cookie).toContain("linza_session_token");
});

test("session → /api/auth/get-session returns the user", async () => {
  const { cookie } = await register(email);
  const res = await fetch(`${API_URL}/api/auth/get-session`, {
    headers: { cookie: cookieValue(cookie) },
  });
  const data = await res.json();
  expect(res.status).toBe(200);
  expect(data.user.email).toBe(email);
});

test("sign-in → with correct password succeeds", async () => {
  const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Test1234!" }),
  });
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).toContain("linza_session_token");
});

test("sign-in → with wrong password fails (401)", async () => {
  const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "WrongPassword!" }),
  });
  expect(res.status).toBe(401);
});

test("auto-provision: workspace created on signup", async () => {
  // The databaseHook user.create.after should insert a workspace owned by the new user.
  const { db, schema } = await import("@linza/db");
  const { eq } = await import("drizzle-orm");
  const users = await db.select().from(schema.user).where(eq(schema.user.email, email));
  const ws = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, users[0].id));
  expect(ws.length).toBe(1);
});
