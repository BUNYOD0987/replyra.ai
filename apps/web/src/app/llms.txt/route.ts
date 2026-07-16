import { CONTACTS } from "@/lib/contacts";

export const dynamic = "force-static";

// Цены и факты синхронизированы с messages pricing.* — при изменении обновить вручную.
const BODY = `# Replyra.AI

> Replyra.AI is a SaaS platform for building AI customer-service agents for businesses in Uzbekistan. Agents chat with customers on Telegram, Instagram and website widgets — in Uzbek, Russian and English — and hand off complex cases to human operators with full conversation history.

## Facts

- Languages: Uzbek (first-class, Latin script), Russian, English. The agent replies in the language the customer writes in.
- Channels: Telegram, Instagram, WhatsApp, website chat widget.
- Setup: no-code builder; knowledge base from uploaded documents or URLs; ~15 minutes from sign-up to a working agent.
- Pricing (UZS/month): Start — 0 (1 agent, 500 messages); Pro — 790,000 (8 agents, 5,000 messages); Business — 2,490,000 (20 agents, 15,000 messages, RAG knowledge base, CRM); Enterprise — custom (data residency in Uzbekistan per law ZRU-547, white-label).
- Payments: Click and Payme (local payment systems of Uzbekistan).

## Pages

- Home: https://linza.uz/uz | https://linza.uz/ru | https://linza.uz/en
- About: https://linza.uz/uz/about | https://linza.uz/ru/about | https://linza.uz/en/about
- Contacts: https://linza.uz/uz/contacts | https://linza.uz/ru/contacts | https://linza.uz/en/contacts
- Blog: https://linza.uz/uz/blog | https://linza.uz/ru/blog | https://linza.uz/en/blog
- Privacy: https://linza.uz/uz/privacy | https://linza.uz/ru/privacy | https://linza.uz/en/privacy
- Terms: https://linza.uz/uz/terms | https://linza.uz/ru/terms | https://linza.uz/en/terms

## Contact

- Email: ${CONTACTS.email}
- Telegram: https://t.me/${CONTACTS.telegram}
`;

export function GET() {
  return new Response(BODY, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
