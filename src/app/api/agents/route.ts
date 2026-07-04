import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { requireUserWorkspace } from "@/lib/services/workspace";
import { listAgents, createAgent } from "@/lib/services/agents";

const createBody = z.object({
  name: z.string().trim().min(2).max(80),
  language: z.string().optional(),
  voice: z.string().optional(),
  tone: z.enum(["friendly", "formal", "neutral"]).optional(),
  systemPrompt: z.string().max(5000).optional(),
  temperature: z.number().min(0).max(100).optional(),
});

export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const ws = await requireUserWorkspace(user.id);
  const agents = await listAgents(ws.id);
  return NextResponse.json({ agents });
}

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = createBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input", issues: parsed.error.flatten() }, { status: 400 });
  }

  const ws = await requireUserWorkspace(user.id);
  const agent = await createAgent(ws.id, parsed.data);
  return NextResponse.json({ agent }, { status: 201 });
}
