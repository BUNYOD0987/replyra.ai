import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { requireUserWorkspace } from "@/lib/services/workspace";
import { getWorkflow, saveWorkflow } from "@/lib/services/workflows";
import { getAgent } from "@/lib/services/agents";

const body = z.object({
  agentId: z.string().min(1),
  nodesJson: z.string().max(500000),
  edgesJson: z.string().max(500000),
  name: z.string().max(120).optional(),
});

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const agentId = searchParams.get("agentId");
  if (!agentId) return NextResponse.json({ error: "agentId required" }, { status: 400 });

  const ws = await requireUserWorkspace(user.id);
  const wf = await getWorkflow(ws.id, agentId);
  return NextResponse.json({ workflow: wf });
}

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const ws = await requireUserWorkspace(user.id);
  // Verify agent belongs to this workspace
  const agent = await getAgent(ws.id, parsed.data.agentId);
  if (!agent) return NextResponse.json({ error: "agent_not_found" }, { status: 404 });

  const workflow = await saveWorkflow(ws.id, parsed.data.agentId, {
    nodesJson: parsed.data.nodesJson,
    edgesJson: parsed.data.edgesJson,
    name: parsed.data.name,
  });
  return NextResponse.json({ workflow });
}
