import { expect, test, beforeAll, afterAll } from "bun:test";
import { db, schema } from "@replyra/db";
import { eq } from "drizzle-orm";

const API_URL = process.env.API_URL ?? "http://localhost:3011";

/** Unique email generator to avoid collisions between test runs. */
function testEmail() {
  return `test-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
}

/** Register a new user via the public auth API and return auth cookies. */
async function register(email: string, password = "Test1234!") {
  const res = await fetch(`${API_URL}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test User", email, password }),
  });
  const cookie = res.headers.get("set-cookie") ?? "";
  return { status: res.status, cookie, body: await res.json().catch(() => null) };
}

/** Extract the session cookie value from a set-cookie header. */
function cookieValue(setCookie: string): string {
  // better-auth cookie name uses a dot: "replyra.session_token"
  const match = setCookie.match(/(replyra\.session_token=[^;]+)/);
  return match ? match[1] : "";
}

/** Clean up: delete the user and cascade (workspaces, agents, etc.). */
async function cleanupByEmail(email: string) {
  const users = await db.select().from(schema.user).where(eq(schema.user.email, email));
  for (const u of users) {
    await db.delete(schema.user).where(eq(schema.user.id, u.id));
  }
}

export { API_URL, testEmail, register, cookieValue, cleanupByEmail };
export { expect, test, beforeAll, afterAll };
