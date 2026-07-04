import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { requireUserWorkspace } from "@/lib/services/workspace";
import { getAgent } from "@/lib/services/agents";
import { isAIEnabled, mockReply } from "@/lib/ai";

const body = z.object({
  agentId: z.string().min(1),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(10000),
      })
    )
    .min(1)
    .max(50),
});

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const ws = await requireUserWorkspace(user.id);
  const agent = await getAgent(ws.id, parsed.data.agentId);
  if (!agent) return NextResponse.json({ error: "agent_not_found" }, { status: 404 });

  const lastMessage = parsed.data.messages[parsed.data.messages.length - 1];

  // ── Mock mode (no AI key configured) ──────────────────
  if (!isAIEnabled()) {
    const reply = mockReply(lastMessage.content, agent.name);
    // Simulate streaming via a simple JSON response; client handles it
    return NextResponse.json({
      role: "assistant",
      content: reply,
      mock: true,
    });
  }

  // ── Real AI mode ──────────────────────────────────────
  // Lazy-import to avoid loading SDK when no key
  const { generateText } = await import("ai");
  const { createOpenAI } = await import("@ai-sdk/openai");

  const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

  const systemPrompt =
    agent.systemPrompt ||
    `Sen — ${agent.name} nomli yordamchi botsan. ${agent.tone === "formal" ? "Rasmiy" : agent.tone === "neutral" ? "Neytral" : "Do'stona"} tarzda, foydalanuvchining tilida javob ber.`;

  try {
    const result = await generateText({
      model: openai("gpt-4o-mini"),
      system: systemPrompt,
      messages: parsed.data.messages,
      temperature: (agent.temperature ?? 70) / 100,
      maxOutputTokens: 500,
    });

    return NextResponse.json({
      role: "assistant",
      content: result.text,
    });
  } catch (err) {
    // Graceful: if AI call fails, fall back to mock so the UI never breaks
    console.error("AI error, falling back to mock:", err);
    return NextResponse.json({
      role: "assistant",
      content: mockReply(lastMessage.content, agent.name),
      mock: true,
      aiError: true,
    });
  }
}
