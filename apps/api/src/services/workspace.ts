import { eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";

/** Get the workspace owned by a user. Returns null if none. */
export async function getUserWorkspace(userId: string) {
  const rows = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, userId))
    .limit(1);
  return rows[0] ?? null;
}

/** Resolve workspace for a user, throwing if none exists. */
export async function requireUserWorkspace(userId: string) {
  const ws = await getUserWorkspace(userId);
  if (!ws) {
    throw new WorkspaceError("NO_WORKSPACE", "User has no workspace");
  }
  return ws;
}

export class WorkspaceError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceError";
  }
}
