import { afterAll, describe, expect, test } from "bun:test"
import { producerConnection } from "@replyra/queues"
import { consumeOAuthState, createOAuthState } from "../src/services/oauth-state"

/**
 * These guard the Instagram/WhatsApp OAuth CSRF fix.
 *
 * The channels themselves can't be exercised end-to-end until Meta App Review,
 * so the state store is covered directly — it is the whole defense.
 */

afterAll(async () => {
  if (producerConnection.status !== "end") await producerConnection.quit()
})

describe("oauth state", () => {
  test("round-trips the binding it was created with", async () => {
    const state = await createOAuthState({ workspaceId: "ws-1", agentId: "agent-1" })
    expect(await consumeOAuthState(state)).toEqual({
      workspaceId: "ws-1",
      agentId: "agent-1",
    })
  })

  test("preserves a null agentId (connect without picking an agent)", async () => {
    const state = await createOAuthState({ workspaceId: "ws-2", agentId: null })
    expect(await consumeOAuthState(state)).toEqual({ workspaceId: "ws-2", agentId: null })
  })

  test("is single-use — a replayed state resolves to null", async () => {
    const state = await createOAuthState({ workspaceId: "ws-3", agentId: null })
    expect(await consumeOAuthState(state)).not.toBeNull()
    expect(await consumeOAuthState(state)).toBeNull()
  })

  test("rejects a state that was never issued", async () => {
    expect(await consumeOAuthState(crypto.randomUUID())).toBeNull()
  })

  test("rejects an empty state", async () => {
    expect(await consumeOAuthState("")).toBeNull()
  })

  test("issues a distinct nonce each time", async () => {
    const a = await createOAuthState({ workspaceId: "ws-4", agentId: null })
    const b = await createOAuthState({ workspaceId: "ws-4", agentId: null })
    expect(a).not.toBe(b)
  })

  test("the nonce leaks no workspace id", async () => {
    // The whole point of the fix: the callback must not be able to read a
    // workspace out of the URL, so the nonce must not carry one.
    const state = await createOAuthState({ workspaceId: "ws-secret-5", agentId: null })
    expect(state).not.toContain("ws-secret-5")
  })

  test("an attacker-chosen state cannot bind a victim workspace", async () => {
    // The old format was "<wsId>:<agentId>:<nonce>" and the callback trusted
    // the wsId it parsed out. Forging that shape must now resolve to nothing.
    const forged = `victim-workspace:victim-agent:${crypto.randomUUID()}`
    expect(await consumeOAuthState(forged)).toBeNull()
  })

  test("a valid nonce resolves only to its own workspace, not a swapped one", async () => {
    // An attacker can legitimately obtain a nonce for their own workspace.
    // It must stay bound to that workspace no matter what they put in the URL.
    const attacker = await createOAuthState({ workspaceId: "attacker-ws", agentId: null })
    const bound = await consumeOAuthState(attacker)
    expect(bound?.workspaceId).toBe("attacker-ws")
  })
})
