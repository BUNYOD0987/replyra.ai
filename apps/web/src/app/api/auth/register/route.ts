import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@linza/db";
import {
  hashPassword,
  normalizeEmail,
  createSession,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/auth";

const body = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8).max(100),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_input", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { name, password } = parsed.data;
  const email = normalizeEmail(parsed.data.email);

  // Check for existing user
  const existing = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1);
  if (existing.length > 0) {
    return NextResponse.json({ error: "email_taken" }, { status: 409 });
  }

  const passwordHash = await hashPassword(password);

  // Create user + workspace (owner) in a transaction
  const user = await db.transaction(async (tx) => {
    const [u] = await tx
      .insert(schema.users)
      .values({ name, email, passwordHash })
      .returning();

    const [ws] = await tx
      .insert(schema.workspaces)
      .values({ name: `${name}'s workspace`, ownerId: u.id })
      .returning();

    await tx.insert(schema.workspaceMembers).values({
      workspaceId: ws.id,
      userId: u.id,
      role: "owner",
    });

    return u;
  });

  const token = await createSession(user.id);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
