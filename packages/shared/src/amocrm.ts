/**
 * amoCRM REST helpers — shared between the API (connection CRUD) and the queue
 * worker (lead sync), same as the Bitrix24 pair.
 *
 * Auth model: a long-lived access token in an `Authorization: Bearer` header
 * against `https://{subdomain}.{domain}/api/v4/`. Unlike Bitrix24, where the
 * URL itself is the credential, here the address is public and only the token
 * is secret — so the token must never appear in a log line or an error message.
 */

import { safeFetch } from "./net"

export type AmoLeadFields = {
  name: string
  phone?: string
  comment?: string
  title?: string
  /** channel: telegram | instagram | whatsapp | web | widget */
  source?: string
}

export type AmoLead = {
  id: string
  name: string
  price: number | null
  statusId: string
  contactName: string | null
}

/** amoCRM is one host family; Kommo is the same product internationally. */
export const AMO_DOMAINS = ["amocrm.ru", "kommo.com"] as const
export type AmoDomain = (typeof AMO_DOMAINS)[number]

export class AmoError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "AmoError"
  }
}

/**
 * Accept what a customer will actually paste — "mycompany",
 * "mycompany.amocrm.ru", or the full "https://mycompany.amocrm.ru/leads" — and
 * reduce it to the two parts we need.
 *
 * The subdomain is then whitelisted to a strict character set and the host is
 * assembled by us. That is what makes this URL safe: the customer never
 * supplies a host, so there is nothing to point at an internal address.
 */
export function parseAccount(input: string): { subdomain: string; domain: AmoDomain } {
  let s = input.trim().toLowerCase()
  s = s.replace(/^https?:\/\//, "").replace(/\/.*$/, "")
  const domain = (AMO_DOMAINS.find((d) => s.endsWith(`.${d}`)) ?? "amocrm.ru") as AmoDomain
  const subdomain = s.replace(new RegExp(`\\.${domain.replace(".", "\\.")}$`), "")
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(subdomain)) throw new AmoError("invalid_subdomain")
  return { subdomain, domain }
}

export function baseUrl(subdomain: string, domain: string): string {
  return `https://${subdomain}.${domain}/api/v4`
}

async function amoCall<T>(
  subdomain: string,
  domain: string,
  path: string,
  token: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const url = `${baseUrl(subdomain, domain)}${path}`
  let bytes: Uint8Array
  try {
    bytes = await safeFetch(url, 3, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    })
  } catch (e) {
    // Never surface the raw error: it describes the request, and the request
    // carries the token in a header. safeFetch reports a bad status as
    // `fetch_failed_<code>` — note the underscore, which is a word character,
    // so a \b-anchored pattern would never match it.
    const msg = e instanceof Error ? e.message : ""
    const status = Number(msg.match(/fetch_failed_(\d+)/)?.[1] ?? 0)
    if (status === 401) throw new AmoError("unauthorized")
    if (status === 402) throw new AmoError("subscription_expired")
    if (status === 403) throw new AmoError("forbidden")
    if (status === 404) throw new AmoError("account_not_found")
    throw new AmoError("unreachable")
  }
  const text = new TextDecoder().decode(bytes)
  // 204 on an empty list is normal for amoCRM, not an error.
  if (!text.trim()) return {} as T
  try {
    return JSON.parse(text) as T
  } catch {
    throw new AmoError("bad_response")
  }
}

/** Confirm the token works before storing it. Throws on anything else. */
export async function validateAccount(
  subdomain: string,
  domain: string,
  token: string,
): Promise<{ name: string }> {
  const acc = await amoCall<{ name?: string }>(subdomain, domain, "/account", token)
  return { name: acc.name ?? subdomain }
}

/**
 * Create a lead together with its contact in ONE request.
 *
 * `/leads/complex` exists precisely for this and also runs amoCRM's duplicate
 * check — creating the lead and the contact separately would leave an orphaned
 * contact behind whenever the second call failed.
 */
export async function createAmoLead(
  subdomain: string,
  domain: string,
  token: string,
  fields: AmoLeadFields,
): Promise<string> {
  const contact: Record<string, unknown> = { first_name: fields.name || "Клиент" }
  if (fields.phone) {
    contact.custom_fields_values = [
      { field_code: "PHONE", values: [{ enum_code: "MOB", value: fields.phone }] },
    ]
  }

  const body = [
    {
      name: fields.title ?? `Заявка из ${fields.source ?? "чата"}`,
      _embedded: { contacts: [contact] },
    },
  ]

  const res = await amoCall<Array<{ id?: number }>>(subdomain, domain, "/leads/complex", token, {
    method: "POST",
    body,
  })
  const id = Array.isArray(res) ? res[0]?.id : undefined
  if (!id) throw new AmoError("lead_not_created")

  // The first customer message goes on as a note. Best-effort: the lead
  // already exists and losing the note must not lose the lead.
  if (fields.comment) {
    await amoCall(subdomain, domain, `/leads/${id}/notes`, token, {
      method: "POST",
      body: [{ note_type: "common", params: { text: fields.comment.slice(0, 1000) } }],
    }).catch(() => {})
  }

  return String(id)
}

type AmoLeadRaw = {
  id: number
  name: string
  price: number | null
  status_id: number
  _embedded?: { contacts?: Array<{ id: number; is_main?: boolean }> }
}

/** Recent leads, for the CRM board. */
export async function listAmoLeads(
  subdomain: string,
  domain: string,
  token: string,
  limit = 50,
): Promise<AmoLead[]> {
  const res = await amoCall<{ _embedded?: { leads?: AmoLeadRaw[] } }>(
    subdomain,
    domain,
    `/leads?with=contacts&limit=${Math.min(limit, 250)}`,
    token,
  )
  const leads = res._embedded?.leads ?? []

  // `with=contacts` embeds only `{id, is_main}` — there is no `name` in that
  // array (verified against a live account; reading `.name` off it left every
  // contact blank on the board). The names live in /contacts, one extra
  // request for the whole page. Best-effort: a failed name lookup must not
  // lose the board itself.
  const ids = [
    ...new Set(leads.map((l) => mainContactId(l)).filter((id): id is number => id !== null)),
  ]
  let names = new Map<number, string>()
  if (ids.length > 0) {
    try {
      const filter = ids.map((id, i) => `filter[id][${i}]=${id}`).join("&")
      const cRes = await amoCall<{
        _embedded?: { contacts?: Array<{ id: number; name?: string }> }
      }>(subdomain, domain, `/contacts?${filter}&limit=250`, token)
      names = new Map((cRes._embedded?.contacts ?? []).map((c) => [c.id, c.name ?? ""]))
    } catch {
      // board without names beats no board
    }
  }
  return mergeLeadContacts(leads, names)
}

/** The lead's main contact id, or the first one when none is flagged main. */
export function mainContactId(lead: AmoLeadRaw): number | null {
  const contacts = lead._embedded?.contacts ?? []
  return (contacts.find((c) => c.is_main) ?? contacts[0])?.id ?? null
}

/**
 * Join leads with separately-fetched contact names. Split out so the shape —
 * the embedded contacts carry no `name`, it must come from /contacts — is
 * pinned by a test without a live account, the same way parseLeads and
 * leadIdFromAddResult pin the Bitrix24 shapes.
 */
export function mergeLeadContacts(leads: AmoLeadRaw[], names: Map<number, string>): AmoLead[] {
  return leads.map((l) => {
    const contactId = mainContactId(l)
    return {
      id: String(l.id),
      name: l.name ?? "",
      price: l.price ?? null,
      statusId: String(l.status_id ?? ""),
      contactName: (contactId !== null && names.get(contactId)) || null,
    }
  })
}
