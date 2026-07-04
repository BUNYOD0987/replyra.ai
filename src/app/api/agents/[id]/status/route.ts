import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { requireUserWorkspace } from "@/lib/services/workspace";
import { getAgent, updateAgentStatus } from "@/lib/services/agents";

const body = z.object({
  status: z.enum(["draft", "active", "paused"]),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const ws = await requireUserWorkspace(user.id);
  const existing = await getAgent(ws.id, id);
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const agent = await updateAgentStatus(ws.id, id, parsed.data.status);
  return NextResponse.json({ agent });
}
