/**
 * Bitrix24 REST helpers — shared between the API (connection CRUD) and the
 * queue worker (lead sync). Lives in @replyra/shared so both apps can import it
 * without a cross-app dependency.
 *
 * Auth model: Bitrix24 inbound webhooks embed a secret code in the URL path
 * (https://portal/rest/USER_ID/CODE/). No OAuth, no App Review. The full URL
 * IS the credential, so callers must keep it encrypted at rest.
 */

import { safeFetch } from "./net"

export type B24LeadFields = {
  name: string
  phone?: string
  comment?: string
  title?: string
  source?: string // channel: telegram | instagram | whatsapp | web
}

export type B24Lead = {
  id: string
  title: string
  name: string
  phone: string | null
  statusId: string
  status: string | null
  source: string | null
}

/** Normalize the webhook URL to always end with a trailing slash. */
function normalizeUrl(url: string): string {
  return url.endsWith("/") ? url : `${url}/`
}

/** Low-level Bitrix24 REST call. Returns the `result` field or throws. */
async function b24Call<T>(
  webhookUrl: string,
  method: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const base = normalizeUrl(webhookUrl)
  const url = `${base}${method}.json`
  // safeFetch, not fetch. This URL is typed in by the customer, so a bare
  // fetch pointed our own servers at whatever they chose — including
  // 169.254.169.254 and anything on the internal network — and followed
  // redirects without re-checking a single hop. safeFetch validates the
  // RESOLVED address, pins it against DNS rebinding, and re-validates every
  // redirect. It was already used for knowledge ingestion and workflow HTTP
  // nodes; this was the one user-supplied URL that slipped past it.
  const bytes = await safeFetch(url, 3, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: params ? JSON.stringify(params) : undefined,
  })
  let json: { result?: T; error?: string; error_description?: string }
  try {
    json = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    // Never echo the body: it is whatever the customer's URL returned, and it
    // used to travel back to them verbatim inside the error message.
    throw new Error(`bitrix24 ${method} failed: invalid response`)
  }
  if (json.error) {
    throw new Error(`bitrix24 ${method} error: ${json.error} — ${json.error_description ?? ""}`)
  }
  return json.result as T
}

/** Validate a webhook URL by listing one lead id. Throws on invalid/failed. */
export async function validateWebhook(webhookUrl: string): Promise<void> {
  await b24Call<unknown>(webhookUrl, "crm.lead.list", {
    select: ["ID"],
    start: 0,
  })
}

/** Create a lead in Bitrix24. Returns the new lead id as a string. */
/** Канал Replyra → встроенный источник Bitrix24. */
/**
 * Название канала для карточки лида.
 *
 * В заголовок подставлялся сырой идентификатор из базы, и менеджер в CRM видел
 * «widget — suhbat»: половина по-английски, половина по-узбекски. Названия
 * держим по-русски — CRM у наших клиентов ведётся на русском, и лид читает
 * человек, а не программа.
 */
export const B24_CHANNEL_LABEL: Record<string, string> = {
  telegram: "Telegram",
  widget: "Чат на сайте",
  web: "Playground",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
}

/** Заголовок лида: канал и имя, если клиент представился. */
export function b24LeadTitle(channel: string, contactName?: string | null): string {
  const label = B24_CHANNEL_LABEL[channel] ?? channel
  return contactName ? `${label} — ${contactName}` : `${label} — новый клиент`
}

const B24_SOURCE: Record<string, string> = {
  telegram: "TELEGRAM",
  instagram: "INSTAGRAM",
  whatsapp: "WHATSAPP",
  widget: "WEB",
  web: "WEB",
}

export async function createLead(webhookUrl: string, fields: B24LeadFields): Promise<string> {
  const phone = fields.phone ? [{ VALUE: fields.phone, VALUE_TYPE: "MOBILE" }] : []
  // crm.lead.add answers `{"result": 3, ...}` — the new lead id is the value of
  // `result` directly (a number), NOT `result.id`. b24Call already unwraps
  // `result`, so `raw` IS the id. Reading `.id` off it returned undefined and
  // threw "returned no id" on every real portal — the same shape mistake that
  // broke listLeads (`.fetch`), and, like it, invisible until a live test.
  const raw = await b24Call<number | string>(webhookUrl, "crm.lead.add", {
    fields: {
      TITLE: fields.title ?? `Lead from ${fields.source ?? "chat"}`,
      // Клиент из чата на сайте не представляется. Здесь стояло «Unknown» —
      // и в CRM владельца все анонимные лиды выглядели одинаково, английским
      // словом посреди русских карточек. Пустое поле честнее: канал и время
      // уже есть в заголовке лида, а имя менеджер впишет сам, когда спросит.
      NAME: fields.name || "",
      PHONE: phone,
      COMMENTS: fields.comment ?? "",
      // Источник по каналу, а не жёсткий «WEB». В канбане все лиды выглядели
      // одинаково — «WEB», — и владелец не мог понять, откуда к нему приходят
      // клиенты: из Telegram, с сайта или из Instagram. Значения — встроенные
      // справочники Bitrix24; неизвестный канал остаётся WEB.
      SOURCE_ID: B24_SOURCE[fields.source ?? ""] ?? "WEB",
      UF_CRM_CHANNEL: fields.source, // custom field — ignored if not defined
    },
    params: { REGISTER_SONET_EVENT: "N" },
  })
  const id = leadIdFromAddResult(raw)
  if (!id) throw new Error("bitrix24 lead.add returned no id")
  return id
}

/**
 * The new lead id out of a crm.lead.add result. Split out so the shape — the
 * id is the `result` value itself, not `result.id` — is pinned by a test
 * without a live portal. This is exactly where createLead was wrong on every
 * real Bitrix24 (found by a live test against a real portal, not by the mocks).
 */
export function leadIdFromAddResult(raw: unknown): string {
  if (typeof raw === "number" || typeof raw === "string") return String(raw)
  // Some Bitrix builds wrap it; accept that too rather than break on a variant.
  if (raw && typeof raw === "object" && "id" in raw) return String((raw as { id: unknown }).id)
  return ""
}

/**
 * List recent leads (for the CRM Kanban page).
 *
 * `crm.lead.list` answers `{"result": [ …leads… ], "total": N}` and `b24Call`
 * already unwraps `result` — so the rows ARE the array. Reading a `.fetch`
 * property off it (there is no such key) made `rows` undefined and threw on
 * `.slice`, which the module turned into a 502 and the page rendered as an
 * empty board. The CRM looked empty for every connected portal.
 */
export async function listLeads(webhookUrl: string, limit = 50): Promise<B24Lead[]> {
  const result = await b24Call<unknown>(webhookUrl, "crm.lead.list", {
    select: ["ID", "TITLE", "NAME", "PHONE", "STATUS_ID", "SOURCE_ID"],
    order: { DATE_MODIFY: "DESC" },
    start: 0,
  })
  return parseLeads(result, limit)
}

/**
 * Shape Bitrix24's answer into our lead type. Split out from the network call
 * so it can be tested directly: the request now goes through `safeFetch`, which
 * deliberately refuses loopback addresses, so a test server is not reachable —
 * and stubbing the guard away in a shared test process would weaken the very
 * thing it protects. The transport is covered by net.test.ts; this is the part
 * that was actually broken.
 */
export function parseLeads(result: unknown, limit = 50): B24Lead[] {
  const rows = (Array.isArray(result) ? result : []) as Array<Record<string, unknown>>
  return rows.slice(0, limit).map((r) => ({
    id: String(r.ID ?? ""),
    title: String(r.TITLE ?? ""),
    name: String(r.NAME ?? ""),
    phone: extractPhone(r.PHONE),
    statusId: String(r.STATUS_ID ?? "NEW"),
    status: null,
    source: String(r.SOURCE_ID ?? ""),
  }))
}

function extractPhone(phoneField: unknown): string | null {
  if (!Array.isArray(phoneField) || phoneField.length === 0) return null
  const first = phoneField[0] as { VALUE?: string }
  return first?.VALUE ?? null
}
