import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@linza/db";
import type { Workspace } from "@linza/db/schema";

/** Get the workspace owned by a user (or where they're owner). */
export async function getUserWorkspace(userId: string): Promise<Workspace | null> {
  const rows = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, userId))
    .limit(1);
  return rows[0] ?? null;
}

/** Require a workspace for a user — throws if none. */
export async function requireUserWorkspace(userId: string): Promise<Workspace> {
  const ws = await getUserWorkspace(userId);
  if (!ws) {
    throw new Error("NO_WORKSPACE");
  }
  return ws;
}
