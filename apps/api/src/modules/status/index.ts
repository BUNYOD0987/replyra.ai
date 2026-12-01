import { db, schema } from "@replyra/db"
import { desc, gte } from "drizzle-orm"
import { Elysia, t } from "elysia"

const DAY_MS = 24 * 3600_000
/** Максимум — окно хранения журнала: старше всё равно удалено чисткой. */
const MAX_DAYS = schema.STATUS_RETENTION_DAYS

/**
 * Публичная история аптайма для страницы статуса (/status) — маршруты без
 * auth, как у /demo: данные не секретны, страницу смотрят все.
 *
 * Счётчики пишет воркер (apps/queue: services/status-monitor.ts), раз в
 * минуту. День без единого прогона вернётся нулями — страница рисует его
 * серым как «данных нет».
 */
export const statusModule = new Elysia({ prefix: "/status" }).get(
  "/uptime",
  async ({ query }) => {
    // Параметр — строка запроса: пусто/мусор → окно по умолчанию.
    const parsed = Number(query.days)
    const days = Math.min(
      Math.max(Number.isFinite(parsed) && parsed > 0 ? parsed : MAX_DAYS, 1),
      MAX_DAYS,
    )
    // Ключ дня — дата по Ташкенту (UTC+5, без перехода), как его пишет воркер.
    const from = new Date(Date.now() - (days - 1) * DAY_MS + 5 * 3600_000)
      .toISOString()
      .slice(0, 10)
    const rows = await db
      .select()
      .from(schema.statusDaily)
      .where(gte(schema.statusDaily.day, from))
      .orderBy(desc(schema.statusDaily.day))

    return {
      days,
      history: rows.map((r) => ({
        day: r.day,
        web: { ok: r.webOk, fail: r.webFail },
        api: { ok: r.apiOk, fail: r.apiFail },
        db: { ok: r.dbOk, fail: r.dbFail },
        widget: { ok: r.widgetOk, fail: r.widgetFail },
      })),
    }
  },
  {
    query: t.Object({ days: t.Optional(t.String()) }),
    detail: { summary: "Public uptime history for the status page", tags: ["system"] },
  },
)
