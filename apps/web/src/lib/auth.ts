import "server-only";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db, schema } from "@linza/db";

const COOKIE_NAME =
  process.env.SESSION_COOKIE_NAME ?? "linza_session";
const MAX_AGE_DAYS = Number(process.env.SESSION_MAX_AGE_DAYS ?? 30);
const MAX_AGE_MS = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;

export const SESSION_COOKIE = COOKIE_NAME;

/** Cookie options for the session token. */
export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE_DAYS * 24 * 60 * 60,
};

/** Hash a password with bcrypt (cost 12). */
export async function hashPassword(password: string): Promise<string> {
  const bcrypt = await import("bcryptjs");
  return bcrypt.hash(password, 12);
}

/** Verify a password against a hash. */
export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  const bcrypt = await import("bcryptjs");
  return bcrypt.compare(password, hash);
}

/** Normalize email: lowercase + trim. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Create a session row + return the token. */
export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + MAX_AGE_MS);
  await db.insert(schema.sessions).values({ userId, token, expiresAt });
  return token;
}

/** Delete a session by token. */
export async function deleteSession(token: string): Promise<void> {
  await db.delete(schema.sessions).where(eq(schema.sessions.token, token));
}

/**
 * Get the current user from the session cookie.
 * Returns null if not authenticated or session expired.
 */
export async function getUser(): Promise<schema.User | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const rows = await db
    .select({
      user: schema.users,
      session: schema.sessions,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(eq(schema.sessions.token, token))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  if (new Date(row.session.expiresAt).getTime() < Date.now()) {
    await deleteSession(token);
    return null;
  }
  return row.user;
}

/** Require a user — throws redirect to /login if not authenticated. */
export async function requireUser(): Promise<schema.User> {
  const user = await getUser();
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}
