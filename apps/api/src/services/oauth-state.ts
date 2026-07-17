import { producerConnection } from "@replyra/queues"

/**
 * One-time OAuth `state` store, shared by Instagram and WhatsApp.
 *
 * The state parameter is an OPAQUE nonce. Everything the callback needs
 * (workspaceId, agentId) is stored server-side under that nonce and read back
 * from Redis — never parsed out of the callback URL. This is what makes the
 * flow CSRF-safe: an attacker can obtain a valid nonce for their OWN workspace,
 * but cannot make a nonce resolve to someone else's workspaceId.
 *
 * Consumption is atomic (GETDEL), so a replayed callback binds nothing.
 */

export type OAuthStateData = {
  workspaceId: string
  agentId: string | null
}

/** OAuth round-trips are user-interactive; 10 minutes is ample. */
const TTL_SECONDS = 600

const key = (nonce: string) => `oauth:state:${nonce}`

/** Mint a nonce and store the binding it stands for. Returns the nonce to put
 *  in the authorize URL's `state` param. Called from an authenticated route,
 *  so `workspaceId` here is trusted. */
export async function createOAuthState(data: OAuthStateData): Promise<string> {
  const nonce = crypto.randomUUID()
  await producerConnection.set(key(nonce), JSON.stringify(data), "EX", TTL_SECONDS)
  return nonce
}

/** Atomically read-and-delete the binding for `nonce`. Returns null if the
 *  nonce is unknown, already used, or expired — all of which must abort the
 *  callback. GETDEL makes replay impossible without a second round-trip race. */
export async function consumeOAuthState(nonce: string): Promise<OAuthStateData | null> {
  if (!nonce) return null
  const raw = await producerConnection.getdel(key(nonce))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as OAuthStateData
    if (!parsed.workspaceId) return null
    return { workspaceId: parsed.workspaceId, agentId: parsed.agentId ?? null }
  } catch {
    return null
  }
}
