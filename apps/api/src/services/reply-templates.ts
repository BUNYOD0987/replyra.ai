import { db, schema } from "@replyra/db"
import { and, asc, count, eq } from "drizzle-orm"

/**
 * Шаблоны ответов оператора: готовые тексты, которые владелец вставляет в
 * диалог, когда отвечает клиенту сам. Хранение и изоляция по воркспейсу —
 * здесь; что считать допустимым названием и текстом — тоже здесь, чтобы
 * правило было одно для создания и правки.
 */

const { REPLY_TEMPLATE_LIMIT, REPLY_TEMPLATE_TEXT_MAX, REPLY_TEMPLATE_TITLE_MAX } = schema

export type ReplyTemplateInput = { title: string; text: string }

export type ReplyTemplateView = {
  id: string
  title: string
  text: string
  updatedAt: Date
}

/**
 * Привести ввод к тому, что ляжет в базу, или объяснить, что не так.
 *
 * Название обязано что-то называть — та же история, что с источниками базы
 * знаний: строки «.», «-», «1» в списке нельзя ни прочитать, ни выбрать.
 * Текст сохраняет переносы строк (адрес и часы пишут в две строки), но
 * теряет пробелы по краям и пустые строки подряд.
 */
export function cleanReplyTemplate(
  input: ReplyTemplateInput,
):
  | { ok: true; value: ReplyTemplateInput }
  | { ok: false; error: "invalid_title" | "invalid_text" } {
  const title = input.title.replace(/\s+/g, " ").trim()
  if (title.length < 2 || title.length > REPLY_TEMPLATE_TITLE_MAX || !/[\p{L}\p{N}]/u.test(title)) {
    return { ok: false, error: "invalid_title" }
  }
  const text = input.text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  if (text.length < 1 || text.length > REPLY_TEMPLATE_TEXT_MAX) {
    return { ok: false, error: "invalid_text" }
  }
  return { ok: true, value: { title, text } }
}

const view = {
  id: schema.replyTemplates.id,
  title: schema.replyTemplates.title,
  text: schema.replyTemplates.text,
  updatedAt: schema.replyTemplates.updatedAt,
}

/** В порядке создания: список не должен перетасовываться от правки одного шаблона. */
export async function listReplyTemplates(workspaceId: string): Promise<ReplyTemplateView[]> {
  return db
    .select(view)
    .from(schema.replyTemplates)
    .where(eq(schema.replyTemplates.workspaceId, workspaceId))
    .orderBy(asc(schema.replyTemplates.createdAt), asc(schema.replyTemplates.id))
}

export type CreateReplyTemplateResult =
  | { ok: true; template: ReplyTemplateView }
  | { ok: false; error: "template_limit"; limit: number }

export async function createReplyTemplate(
  workspaceId: string,
  input: ReplyTemplateInput,
): Promise<CreateReplyTemplateResult> {
  // Счёт и вставка — без блокировки: потолок здесь про удобство списка, а не
  // про деньги. Два одновременных запроса дадут 31 шаблон вместо 30 — это не
  // стоит advisory-блокировки на каждое сохранение.
  const [row] = await db
    .select({ n: count() })
    .from(schema.replyTemplates)
    .where(eq(schema.replyTemplates.workspaceId, workspaceId))
  if ((row?.n ?? 0) >= REPLY_TEMPLATE_LIMIT) {
    return { ok: false, error: "template_limit", limit: REPLY_TEMPLATE_LIMIT }
  }
  const [template] = await db
    .insert(schema.replyTemplates)
    .values({ workspaceId, ...input })
    .returning(view)
  return { ok: true, template }
}

/** null — такого шаблона у этого воркспейса нет (в том числе если он чужой). */
export async function updateReplyTemplate(
  workspaceId: string,
  id: string,
  input: ReplyTemplateInput,
): Promise<ReplyTemplateView | null> {
  const [template] = await db
    .update(schema.replyTemplates)
    .set({ ...input, updatedAt: new Date() })
    .where(
      and(eq(schema.replyTemplates.id, id), eq(schema.replyTemplates.workspaceId, workspaceId)),
    )
    .returning(view)
  return template ?? null
}

export async function deleteReplyTemplate(workspaceId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(schema.replyTemplates)
    .where(
      and(eq(schema.replyTemplates.id, id), eq(schema.replyTemplates.workspaceId, workspaceId)),
    )
    .returning({ id: schema.replyTemplates.id })
  return rows.length > 0
}
