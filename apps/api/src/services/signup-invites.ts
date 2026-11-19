import { randomBytes } from "node:crypto"
import { db, schema } from "@replyra/db"
import { and, desc, eq, gt, isNull } from "drizzle-orm"

/**
 * Одноразовые приглашения на регистрацию, пока она закрыта (SIGNUPS_CLOSED).
 *
 * Закрытая регистрация была тупиком: даже клиент, с которым договорились в
 * Telegram, не мог создать аккаунт. Ссылка /signup?invite=<code> пропускает
 * одну регистрацию; код уходит в заголовке INVITE_HEADER.
 */

export const INVITE_HEADER = "x-signup-invite"
/** Неделя: договорились сегодня — человек может зарегистрироваться и завтра. */
const TTL_DAYS = 7

export const signupsClosed = () => process.env.SIGNUPS_CLOSED === "1"

export async function createInvite(args: {
  createdBy: string
  note?: string | null
  email?: string | null
}) {
  const [row] = await db
    .insert(schema.signupInvites)
    .values({
      code: randomBytes(12).toString("base64url"),
      createdBy: args.createdBy,
      note: args.note?.trim() || null,
      email: args.email?.trim().toLowerCase() || null,
      expiresAt: new Date(Date.now() + TTL_DAYS * 24 * 60 * 60 * 1000),
    })
    .returning()
  return row
}

/** Годится ли код для регистрации на этот email: есть, не использован, не истёк. */
export async function isInviteValid(code: string | null | undefined, email: unknown) {
  if (!code) return false
  const [row] = await db
    .select()
    .from(schema.signupInvites)
    .where(
      and(
        eq(schema.signupInvites.code, code),
        isNull(schema.signupInvites.usedAt),
        gt(schema.signupInvites.expiresAt, new Date()),
      ),
    )
    .limit(1)
  if (!row) return false
  if (row.email && (typeof email !== "string" || email.trim().toLowerCase() !== row.email)) {
    return false
  }
  return true
}

/** Погасить код после создания аккаунта. Условие usedAt IS NULL — один раз. */
export async function consumeInvite(code: string, userId: string) {
  await db
    .update(schema.signupInvites)
    .set({ usedAt: new Date(), usedByUserId: userId })
    .where(and(eq(schema.signupInvites.code, code), isNull(schema.signupInvites.usedAt)))
}

export function listInvites() {
  return db
    .select()
    .from(schema.signupInvites)
    .orderBy(desc(schema.signupInvites.createdAt))
    .limit(50)
}

/** Email, на который выписан действующий код (null — нет кода или он общий). */
export async function inviteEmail(code: string): Promise<string | null> {
  const [row] = await db
    .select({ email: schema.signupInvites.email })
    .from(schema.signupInvites)
    .where(
      and(
        eq(schema.signupInvites.code, code),
        isNull(schema.signupInvites.usedAt),
        gt(schema.signupInvites.expiresAt, new Date()),
      ),
    )
    .limit(1)
  return row?.email ?? null
}
