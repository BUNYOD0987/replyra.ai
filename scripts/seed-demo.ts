import { eq } from "drizzle-orm"
// Относительные пути, а не "@replyra/*": scripts/ не входит ни в один
// workspace, поэтому имена рабочих пакетов отсюда не резолвятся — скрипт
// падал на «Cannot find module '@replyra/ai'» ещё до первой строки, из любой
// директории (проверено 2026-07-24). Соседние scripts/migrate-voice.ts и
// _check-channels.ts импортируют именно так; drizzle-orm ради этих скриптов
// добавлен в devDependencies корня — в корневом node_modules его не было.
import { chunkText, embedTexts } from "../packages/ai/src/index"
import { db, schema } from "../packages/db/src/index"

/**
 * Seed the public landing-demo knowledge base (Д2#5 of the beat-zowy plan).
 *
 * Creates (or reuses) a "Replyra Demo" workspace owned by an existing user,
 * wipes its knowledge sources and re-ingests the fictional «Barakat» shop
 * price list + FAQ through the same chunk→embed→pgvector path production
 * uses, so the hero demo answers through the real moat, not a mock.
 *
 * Usage:
 *   DATABASE_URL=... AI_GATEWAY_API_KEY=... bun run scripts/seed-demo.ts <owner-email>
 *
 * Prints DEMO_WORKSPACE_ID to put into the API env. Idempotent.
 */

const PRICE_DOC = `Do'kon: «Barakat» — ayollar kiyimlari, Toshkent, Chilonzor tumani, Bunyodkor ko'chasi 12.

NARXLAR (2026-yil iyul):
- Yozgi ko'ylak (paxta) — 180 000 so'mdan boshlab. Eng arzon ko'ylak — 149 000 so'm.
- Klassik ko'ylak (viskoza) — 260 000 so'm.
- Milliy ikat ko'ylak — 420 000 so'm.
- Sharf va ro'mollar — 60 000 so'mdan.
- O'lchamlar: S dan XXL gacha. XL va XXL doim mavjud.

Доставка по Ташкенту: 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — доставка бесплатная.
Доставка в регионы Узбекистана: через BTS, 3–5 дней, от 35 000 сум.`

const FAQ_DOC = `Часто задаваемые вопросы — магазин «Barakat».

Ish vaqti: dushanba–shanba 9:00 dan 18:00 gacha. Yakshanba — dam olish kuni, ishlamaymiz.
Адрес: Ташкент, Чиланзарский район, ул. Бунёдкор 12. Ориентир — метро Чиланзар.

Возврат и обмен: товар можно вернуть или обменять в течение 10 дней с чеком,
если вещь не носили и ярлыки на месте. Деньги возвращаем тем же способом, каким платили.

To'lov: naqd, Uzcard/Humo, Click va Payme qabul qilamiz.
Telefon: +998 71 200-00-00. Telegram: @barakat_shop.`

async function main() {
  const ownerEmail = process.argv[2] ?? process.env.ADMIN_EMAILS?.split(",")[0]?.trim()
  if (!ownerEmail) {
    console.error("Usage: bun run scripts/seed-demo.ts <owner-email> (or set ADMIN_EMAILS)")
    process.exit(1)
  }

  const [owner] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, ownerEmail))
  if (!owner) {
    console.error(`No user with email ${ownerEmail} — register in the app first.`)
    process.exit(1)
  }

  let [ws] = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.name, "Replyra Demo"))
  if (!ws) {
    ;[ws] = await db
      .insert(schema.workspaces)
      .values({ name: "Replyra Demo", ownerId: owner.id })
      .returning()
    console.log("Created workspace:", ws.id)
  } else {
    console.log("Reusing workspace:", ws.id)
  }

  // Re-seed from scratch: chunks cascade with their sources.
  await db.delete(schema.knowledgeSources).where(eq(schema.knowledgeSources.workspaceId, ws.id))

  const docs = [
    { name: "Narxlar — Barakat.pdf", content: PRICE_DOC },
    { name: "FAQ — Barakat.md", content: FAQ_DOC },
  ]

  for (const doc of docs) {
    const [source] = await db
      .insert(schema.knowledgeSources)
      .values({ workspaceId: ws.id, type: "text", name: doc.name, status: "ready" })
      .returning()

    const chunks = chunkText(doc.content)
    const embeddings = await embedTexts(chunks)
    await db.insert(schema.knowledgeChunks).values(
      chunks.map((content, i) => ({
        sourceId: source.id,
        workspaceId: ws.id,
        content,
        embedding: embeddings[i],
        chunkIndex: i,
      })),
    )
    console.log(`Ingested ${doc.name}: ${chunks.length} chunks`)
  }

  console.log("\nSet in the API environment:")
  console.log(`DEMO_WORKSPACE_ID=${ws.id}`)
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
