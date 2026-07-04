import "server-only";

/**
 * Whether a real LLM provider is configured.
 * If false, the playground returns a mock response instead of failing.
 */
export function isAIEnabled(): boolean {
  return Boolean(
    process.env.OPENAI_API_KEY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
      process.env.AI_GATEWAY_API_KEY
  );
}

/**
 * Mock assistant reply used when no AI key is configured.
 * Keeps the playground functional for demos.
 */
export function mockReply(userMessage: string, agentName: string): string {
  const m = userMessage.toLowerCase();
  if (m.includes("salom") || m.includes("привет") || m.includes("hello") || m.includes("assalom")) {
    return `Assalomu alaykum! Men ${agentName}man. Sizga qanday yordam bera olaman?`;
  }
  if (m.includes("rahmat") || m.includes("спасибо") || m.includes("thanks")) {
    return "Arzimaydi! Yana savollaringiz bo'lsa, bemalol murojaat qiling.";
  }
  if (m.includes("narx") || m.includes("цена") || m.includes("price") || m.includes("сколько")) {
    return "Hozircha bu demo rejim — AI kaliti ulangandan keyin to'liq javob beraman. Mahsulot narxlari uchun katalogga qarang.";
  }
  return `[Demo] AI kaliti ulanmagan. Bu «${agentName}» agentining namunaviy javobi. REAL javoblar uchun .env fayliga OPENAI_API_KEY qo'shing — men avtomatik haqiqiy LLM ga ulanaman.\n\nSizning xabaringiz: "${userMessage.slice(0, 80)}"`;
}
