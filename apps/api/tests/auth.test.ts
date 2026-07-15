import { expect, test, beforeAll, afterAll, testEmail, register, cookieValue, cleanupByEmail, API_URL } from "./helpers";

let email: string;
let sessionCookie: string;

beforeAll(async () => {
  email = testEmail();
  const { cookie } = await register(email);
  sessionCookie = cookieValue(cookie);
});

afterAll(async () => {
  await cleanupByEmail(email);
});

test("register → creates user, returns session cookie", async () => {
  // registration happened in beforeAll; here we just assert the captured cookie
  expect(sessionCookie).toContain("replyra.session_token");
});

test("session → /api/auth/get-session returns the user", async () => {
  const res = await fetch(`${API_URL}/api/auth/get-session`, {
    headers: { cookie: sessionCookie },
  });
  const data = await res.json();
  expect(res.status).toBe(200);
  expect(data?.user?.email).toBe(email);
});

test("sign-in → with correct password succeeds", async () => {
  const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Test1234!" }),
  });
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).toContain("replyra.session_token");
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
  const { db, schema } = await import("@replyra/db");
  const { eq } = await import("drizzle-orm");
  const users = await db.select().from(schema.user).where(eq(schema.user.email, email));
  const ws = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, users[0].id));
  expect(ws.length).toBe(1);
});
