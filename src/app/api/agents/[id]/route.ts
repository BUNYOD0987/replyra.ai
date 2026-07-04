import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { requireUserWorkspace } from "@/lib/services/workspace";
import {
  updateAgent,
  deleteAgent,
  getAgent,
} from "@/lib/services/agents";

const updateBody = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  language: z.string().optional(),
  voice: z.string().optional(),
  tone: z.enum(["friendly", "formal", "neutral"]).optional(),
  systemPrompt: z.string().max(5000).optional(),
  temperature: z.number().min(0).max(100).optional(),
});

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const parsed = updateBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const ws = await requireUserWorkspace(user.id);
  // Verify ownership
  const existing = await getAgent(ws.id, id);
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const agent = await updateAgent(ws.id, id, parsed.data);
  return NextResponse.json({ agent });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const ws = await requireUserWorkspace(user.id);
  const existing = await getAgent(ws.id, id);
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await deleteAgent(ws.id, id);
  return NextResponse.json({ ok: true });
}
