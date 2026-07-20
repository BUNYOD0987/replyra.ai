/**
 * Bitrix24 REST helpers — shared between the API (connection CRUD) and the
 * queue worker (lead sync). Lives in @replyra/shared so both apps can import it
 * without a cross-app dependency.
 *
 * Auth model: Bitrix24 inbound webhooks embed a secret code in the URL path
 * (https://portal/rest/USER_ID/CODE/). No OAuth, no App Review. The full URL
 * IS the credential, so callers must keep it encrypted at rest.
 */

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
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: params ? JSON.stringify(params) : undefined,
  })
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new Error(`bitrix24 ${method} failed (${res.status}): ${body}`)
  }
  const json = (await res.json()) as { result?: T; error?: string; error_description?: string }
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
export async function createLead(webhookUrl: string, fields: B24LeadFields): Promise<string> {
  const phone = fields.phone ? [{ VALUE: fields.phone, VALUE_TYPE: "MOBILE" }] : []
  const result = await b24Call<{ id?: string }>(webhookUrl, "crm.lead.add", {
    fields: {
      TITLE: fields.title ?? `Lead from ${fields.source ?? "chat"}`,
      NAME: fields.name || "Unknown",
      PHONE: phone,
      COMMENTS: fields.comment ?? "",
      SOURCE_ID: "WEB" as const, // B24's built-in "Web" source id
      UF_CRM_CHANNEL: fields.source, // custom field — ignored if not defined
    },
    params: { REGISTER_SONET_EVENT: "N" },
  })
  if (!result.id) throw new Error("bitrix24 lead.add returned no id")
  return result.id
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
