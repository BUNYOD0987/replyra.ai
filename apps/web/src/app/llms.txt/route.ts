import { CONTACTS } from "@/lib/contacts"
import { SITE_URL } from "@/lib/seo"

export const dynamic = "force-static"

const pages = (path: string) => ["uz", "ru", "en"].map((l) => `${SITE_URL}/${l}${path}`).join(" | ")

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

- Home: ${pages("")}
- About: ${pages("/about")}
- Contacts: ${pages("/contacts")}
- Blog: ${pages("/blog")}
- Privacy: ${pages("/privacy")}
- Terms: ${pages("/terms")}

## Contact

- Email: ${CONTACTS.email}
- Telegram: https://t.me/${CONTACTS.telegram}
`

export function GET() {
  return new Response(BODY, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
}
