import { db, schema } from "@replyra/db"
import { closeQueues } from "@replyra/queues"
import { and, eq } from "drizzle-orm"
import { reingestSource } from "../src/services/knowledge"

/**
 * Заменить текст текстовых источников знаний и переобработать их.
 *
 * Правка meta_json руками не работает: агент отвечает не по тексту источника,
 * а по фрагментам с эмбеддингами, и старые фрагменты продолжают находиться в
 * поиске. Скрипт идёт штатным путём — тем же reingestSource, что кнопка
 * «Повторить» в кабинете: воркер стирает прежние фрагменты и режет новый текст.
 *
 * Трогает только источники типа text и только по точному имени; если в
 * воркспейсе владельца два источника с одним именем — отказывается, а не
 * гадает, какой из них правили.
 *
 * Запуск в проде (правки — JSON на stdin):
 *   docker compose --env-file .env.prod -f deploy/docker-compose.prod.yml \
 *     run -T --rm --no-deps api sh -c \
 *     "cd /app/apps/api && bun run scripts/set-knowledge-text.ts <email владельца>" \
 *     < правки.json
 *
 * Формат: [{ "name": "Оплата", "text": "…" }]
 */

const email = process.argv[2]
if (!email) {
  console.error("Укажите email владельца воркспейса первым аргументом.")
  process.exit(1)
}

const edits = JSON.parse(await Bun.stdin.text()) as Array<{ name: string; text: string }>
if (!Array.isArray(edits) || edits.some((e) => !e.name || !e.text?.trim())) {
  console.error("На stdin ждём массив [{ name, text }] с непустым текстом.")
  process.exit(1)
}

const [owner] = await db
  .select({ id: schema.user.id })
  .from(schema.user)
  .where(eq(schema.user.email, email))
  .limit(1)
if (!owner) {
  console.error(`Пользователя ${email} нет.`)
  process.exit(1)
}

const [ws] = await db
  .select({ id: schema.workspaces.id, name: schema.workspaces.name })
  .from(schema.workspaces)
  .where(eq(schema.workspaces.ownerId, owner.id))
  .limit(1)
if (!ws) {
  console.error(`У ${email} нет воркспейса.`)
  process.exit(1)
}
console.log(`Воркспейс: ${ws.name}`)

let failed = 0
for (const edit of edits) {
  const found = await db
    .select()
    .from(schema.knowledgeSources)
    .where(
      and(
        eq(schema.knowledgeSources.workspaceId, ws.id),
        eq(schema.knowledgeSources.name, edit.name),
        eq(schema.knowledgeSources.type, "text"),
      ),
    )
  if (found.length !== 1) {
    console.log(`❌ «${edit.name}»: найдено ${found.length} текстовых источников, нужен ровно один`)
    failed++
    continue
  }
  const src = found[0]
  const prev = src.metaJson ? JSON.parse(src.metaJson) : {}
  const before = String(prev.text ?? "").length
  await db
    .update(schema.knowledgeSources)
    .set({ metaJson: JSON.stringify({ ...prev, text: edit.text.trim() }) })
    .where(eq(schema.knowledgeSources.id, src.id))
  await reingestSource(ws.id, src.id)
  console.log(
    `✅ «${edit.name}»: ${before} → ${edit.text.trim().length} символов, поставлен на переобработку`,
  )
}

await closeQueues()
process.exit(failed > 0 ? 1 : 0)
