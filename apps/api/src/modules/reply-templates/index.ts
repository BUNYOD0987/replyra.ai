import { schema } from "@replyra/db"
import { Elysia, t } from "elysia"
import {
  cleanReplyTemplate,
  createReplyTemplate,
  deleteReplyTemplate,
  listReplyTemplates,
  updateReplyTemplate,
} from "../../services/reply-templates"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

// Схема режет только заведомый мусор по длине (с запасом на пробелы по краям);
// точные правила — в cleanReplyTemplate: они зависят от текста ПОСЛЕ очистки.
const templateBody = t.Object({
  title: t.String({ maxLength: schema.REPLY_TEMPLATE_TITLE_MAX * 2 }),
  text: t.String({ maxLength: schema.REPLY_TEMPLATE_TEXT_MAX * 2 }),
})

/**
 * Шаблоны ответов оператора — готовые тексты для «Диалогов». Обычный CRUD в
 * пределах воркспейса: чужой шаблон не виден, не правится и не удаляется (404).
 */
export const replyTemplatesModule = new Elysia({
  prefix: "/reply-templates",
  tags: ["reply-templates"],
})
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return { templates: await listReplyTemplates(ws.id), limit: schema.REPLY_TEMPLATE_LIMIT }
    },
    { auth: true },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const clean = cleanReplyTemplate(body)
      if (!clean.ok) {
        set.status = 400
        return { error: clean.error }
      }
      const created = await createReplyTemplate(ws.id, clean.value)
      if (!created.ok) {
        set.status = 409
        return { error: created.error, limit: created.limit }
      }
      set.status = 201
      return created.template
    },
    { auth: true, body: templateBody },
  )
  .put(
    "/:id",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const clean = cleanReplyTemplate(body)
      if (!clean.ok) {
        set.status = 400
        return { error: clean.error }
      }
      const template = await updateReplyTemplate(ws.id, params.id, clean.value)
      if (!template) {
        set.status = 404
        return { error: "template_not_found" as const }
      }
      return template
    },
    { auth: true, params: t.Object({ id: t.String() }), body: templateBody },
  )
  .delete(
    "/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      if (!(await deleteReplyTemplate(ws.id, params.id))) {
        set.status = 404
        return { error: "template_not_found" as const }
      }
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
