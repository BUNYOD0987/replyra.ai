import { CONTACTS } from "@/lib/contacts"
import { SITE_URL } from "@/lib/seo"
import { signupsOpen } from "@/lib/signups"
import { ASSIGNABLE_PLANS, PLANS } from "@replyra/shared/plans"

// Не force-static: строка о регистрации зависит от SIGNUPS_CLOSED на API
// (lib/signups.ts). Файл пересобирается раз в минуту — как и ответ API.
export const revalidate = 60

// Ссылки именно markdown-ссылками, а не голыми URL. llms.txt — это markdown по
// спецификации, и разборщики (в том числе аудит Lighthouse) ищут `[текст](url)`;
// на голом списке адресов файл читался как «ссылок не содержит».
const pages = (path: string) =>
  ["uz", "ru", "en"].map((l) => `[${l}](${SITE_URL}/${l}${path})`).join(" | ")

// Строка цен выводится из plans.ts — единого источника цен. Ручной список
// пережил добавление тарифа Lite, и файл, по которому ИИ-ассистенты
// рассказывают о продукте, продолжал отвечать, что самый дешёвый платный
// тариф — 790 000. Enterprise без цены дописан отдельно.
const num = (v: number) => v.toLocaleString("en-US")
const PRICING = ASSIGNABLE_PLANS.filter((id) => id !== "enterprise")
  .map((id) => {
    const p = PLANS[id]
    const agents = `${p.agentLimit} agent${p.agentLimit === 1 ? "" : "s"}`
    return `${p.name.en} — ${num(p.priceUZS)} (${agents}, ${num(p.messageQuota)} messages)`
  })
  .join("; ")

// Факты синхронизированы с messages pricing.* — при изменении обновить вручную.
//
// Доступность каналов и оплаты формулируем ровно так же, как на лендинге и в
// FAQ. Здесь стояло «Channels: Telegram, Instagram, WhatsApp» и «Payments:
// Click and Payme» без оговорок — а сайт в тех же местах честно пишет «скоро»
// и «в подключении». Этот файл читают ИИ-ассистенты, чтобы рассказывать о
// продукте: на вопрос «а WhatsApp у них есть?» они отвечали «да», и человек
// приходил регистрироваться за тем, чего пока нет.
//
// 08.09.2026 оплата картой убрана отсюда совсем: приём платежей отложен
// (PAYMENTS_READY), и ассистент, обещающий оплату Click/Payme, приводил бы
// человека к кнопке, которой нет.
//
// 30.09.2026: регистрация закрыта (SIGNUPS_CLOSED), а файл обещал «~15 minutes
// from sign-up» — ассистенты отправляли людей на форму, которая им откажет.
// Строка о старте теперь следует флагу. Enterprise описан без «per law
// ZRU-547»: закон не требует хранить такие данные в Узбекистане (privacy §3),
// локальный сервер — выбор клиента, а не обязанность.
const ACCESS_OPEN =
  "- Getting started: self-serve sign-up on the site; the Start plan is free with no time limit and no card."
const ACCESS_BY_REQUEST = `- Getting started: new accounts are opened by request right now — message us on Telegram ([@${CONTACTS.telegram}](https://t.me/${CONTACTS.telegram})) and we open access and help launch the first agent. The Start plan is free with no time limit.`

const body = (open: boolean) => `# Replyra.AI

> Replyra.AI is a SaaS platform for building AI customer-service agents for businesses in Uzbekistan. Agents chat with customers on Telegram and website chat widgets — in Uzbek, Russian and English — and hand off complex cases to human operators with full conversation history.

## Facts

- Languages: Uzbek (first-class, Latin script), Russian, English. The agent replies in the language the customer writes in.
- Channels available today: Telegram (bot or the owner's personal number) and the website chat widget. Instagram Direct and WhatsApp Business are built but not yet live — they open once Meta approves access.
- Setup: no-code builder; knowledge base from uploaded documents or URLs; ~15 minutes from first sign-in to a working agent.
${open ? ACCESS_OPEN : ACCESS_BY_REQUEST}
- Pricing (UZS/month): ${PRICING}; Enterprise — custom (optional dedicated server in Uzbekistan, white-label).
- Payments: online card payment is not available. Paid plans are switched on manually — the customer asks in the official Telegram channel and the plan is activated the same day.

## Pages

- Home: ${pages("")}
- About: ${pages("/about")}
- Contacts: ${pages("/contacts")}
- Blog: ${pages("/blog")}
- Privacy: ${pages("/privacy")}
- Terms: ${pages("/terms")}

## Contact

${CONTACTS.email ? `- Email: ${CONTACTS.email}\n` : ""}- Telegram: [@${CONTACTS.telegram}](https://t.me/${CONTACTS.telegram})
`

export async function GET() {
  return new Response(body(await signupsOpen()), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
}
