import { assertPublicUrl, isGoogleSheetLink } from "@replyra/shared"
import { Elysia, t } from "elysia"
import {
  MAX_UPLOAD_BYTES,
  createFileSource,
  createSheetSource,
  createSiteSource,
  createTextSource,
  createUrlSource,
  deleteSource,
  getChunks,
  hasAnyConversation,
  listKnowledgeGaps,
  listSources,
  reingestSource,
  resolveKnowledgeGap,
  sourceBelongsTo,
} from "../../services/knowledge"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

export const knowledgeModule = new Elysia({
  prefix: "/knowledge",
  tags: ["knowledge"],
})
  .use(authPlugin)
  .get(
    "/sources",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return listSources(ws.id)
    },
    { auth: true },
  )
  .post(
    "/sources/text",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // Имя обязано что-то называть. Схема пропускала любую строку, и первый
      // же живой пользователь назвал свой источник «.» — форма не спорила.
      // Такой список нельзя ни прочитать, ни выбрать нужное: через месяц
      // владелец видит три строки «.», «-», «1» и не помнит, где прайс.
      // Требуем букву или цифру, а не просто длину: «..» ничем не лучше «.».
      const name = body.name.trim()
      if (name.length < 2 || !/[\p{L}\p{N}]/u.test(name)) {
        set.status = 400
        return { error: "invalid_name" }
      }
      set.status = 201
      return createTextSource(ws.id, name, body.text, body.kind)
    },
    {
      auth: true,
      body: t.Object({
        name: t.String(),
        text: t.String({ minLength: 1 }),
        kind: t.Optional(t.Literal("about")),
      }),
    },
  )
  .post(
    "/sources/url",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // Reject SSRF-unsafe targets early (private/loopback/metadata IPs).
      try {
        await assertPublicUrl(body.url)
      } catch {
        set.status = 400
        return { error: "invalid_url" }
      }
      set.status = 201
      return createUrlSource(ws.id, body.url)
    },
    { auth: true, body: t.Object({ url: t.String() }) },
  )
  // Google Таблица по ссылке. Принимаем только настоящий адрес таблицы на
  // docs.google.com: с сервера уйдёт запрос на выгрузку, и чужой хост, лишь
  // похожий на Google, сюда попасть не должен.
  .post(
    "/sources/sheet",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const url = body.url.trim()
      if (!isGoogleSheetLink(url)) {
        set.status = 400
        return { error: "invalid_sheet_url" }
      }
      set.status = 201
      return createSheetSource(ws.id, url)
    },
    { auth: true, body: t.Object({ url: t.String({ maxLength: 2000 }) }) },
  )
  .post(
    "/sources/site",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // Rejected here as well as per-page in the crawler: a private target
      // should never even become a pending source row.
      try {
        await assertPublicUrl(body.url)
      } catch {
        set.status = 400
        return { error: "invalid_url" }
      }
      set.status = 201
      return createSiteSource(ws.id, body.url)
    },
    { auth: true, body: t.Object({ url: t.String() }) },
  )
  .post(
    "/sources/file",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const file = body.file
      const bytes = new Uint8Array(await file.arrayBuffer())
      // The cap lives here as well as in the service: refusing early means an
      // oversized upload is rejected before it is copied anywhere.
      if (bytes.byteLength > MAX_UPLOAD_BYTES) {
        set.status = 413
        return { error: "file_too_large", maxBytes: MAX_UPLOAD_BYTES }
      }
      // Пустой файл — ошибка владельца, а не сервера. Раньше он доходил до
      // вставки строки: разбор multipart отдаёт у пустой части name = null,
      // NOT NULL в knowledge_sources ронял запрос в 500, а кабинет советовал
      // «попробуйте ещё раз» — повтор ничего не менял.
      if (bytes.byteLength === 0) {
        set.status = 400
        return { error: "empty_file" }
      }
      set.status = 201
      return createFileSource(ws.id, file.name || "file", file.type, bytes)
    },
    { auth: true, body: t.Object({ file: t.File() }) },
  )
  .get(
    "/sources/:id/chunks",
    async ({ user, params }) => {
      const ws = await requireUserWorkspace(user.id)
      return getChunks(ws.id, params.id)
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  .get(
    "/gaps",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      // Отдаём вместе с признаком «диалоги вообще были»: без него кабинет не
      // отличает «на всё нашёлся ответ» от «никто ещё не писал».
      const [gaps, hasConversations] = await Promise.all([
        listKnowledgeGaps(ws.id),
        hasAnyConversation(ws.id),
      ])
      return { gaps, hasConversations }
    },
    { auth: true },
  )
  .post(
    "/gaps/:id/resolve",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await resolveKnowledgeGap(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  .delete(
    "/sources/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await deleteSource(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  /** Повторить обработку источника, упавшего с ошибкой. */
  .post(
    "/sources/:id/reingest",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const ok = await reingestSource(ws.id, params.id)
      if (!ok) {
        set.status = 404
        return { error: "source_not_found" }
      }
      return { ok: true }
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
