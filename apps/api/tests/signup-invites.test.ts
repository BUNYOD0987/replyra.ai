import { afterAll, afterEach, expect, test } from "bun:test"
import { db, schema } from "@replyra/db"
import { eq, like } from "drizzle-orm"
import { auth } from "../src/lib/auth"
import { INVITE_HEADER, createInvite, isInviteValid } from "../src/services/signup-invites"

// Регистрация закрыта (SIGNUPS_CLOSED) — пускает только одноразовое
// приглашение. Флаг читается на каждом запросе, поэтому тест включает его
// у себя в процессе и зовёт better-auth напрямую, со всеми его хуками.

const PREFIX = "invite-test-"
const mail = (tag: string) => `${PREFIX}${tag}-${Date.now()}@example.com`
const prevClosed = process.env.SIGNUPS_CLOSED

async function signUp(email: string, invite?: string) {
  return auth.api
    .signUpEmail({
      body: { name: "Invite Test", email, password: "invite-test-pass" },
      headers: new Headers(invite ? { [INVITE_HEADER]: invite } : {}),
    })
    .then(() => "ok" as const)
    .catch((e: { body?: { code?: string } }) => e.body?.code ?? "error")
}

afterEach(() => {
  process.env.SIGNUPS_CLOSED = prevClosed
})

afterAll(async () => {
  await db.delete(schema.user).where(like(schema.user.email, `${PREFIX}%`))
  await db.delete(schema.signupInvites).where(eq(schema.signupInvites.createdBy, "invite-test"))
})

test("закрыто и без приглашения — отказ тем же кодом, что раньше", async () => {
  process.env.SIGNUPS_CLOSED = "1"
  expect(await signUp(mail("none"))).toBe("EMAIL_PASSWORD_SIGN_UP_DISABLED")
})

test("приглашение пускает ровно одну регистрацию", async () => {
  process.env.SIGNUPS_CLOSED = "1"
  const inv = await createInvite({ createdBy: "invite-test", note: "Barakat" })
  expect(await signUp(mail("first"), inv.code)).toBe("ok")
  expect(await isInviteValid(inv.code, undefined)).toBe(false)
  expect(await signUp(mail("second"), inv.code)).toBe("EMAIL_PASSWORD_SIGN_UP_DISABLED")
})

test("приглашение на email не пускает другой адрес", async () => {
  process.env.SIGNUPS_CLOSED = "1"
  const owner = mail("bound")
  const inv = await createInvite({ createdBy: "invite-test", email: owner.toUpperCase() })
  expect(await signUp(mail("stranger"), inv.code)).toBe("EMAIL_PASSWORD_SIGN_UP_DISABLED")
  expect(await signUp(owner, inv.code)).toBe("ok")
})

test("просроченное приглашение не действует", async () => {
  const inv = await createInvite({ createdBy: "invite-test" })
  await db
    .update(schema.signupInvites)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(schema.signupInvites.code, inv.code))
  expect(await isInviteValid(inv.code, undefined)).toBe(false)
})

test("открытая регистрация работает без приглашения", async () => {
  process.env.SIGNUPS_CLOSED = ""
  expect(await signUp(mail("open"))).toBe("ok")
})
